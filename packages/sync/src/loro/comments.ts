import { createId } from '@oblicua-canvas/core';
import { type CommentMessage, CommentThread, type Point } from '@oblicua-canvas/format';
import { type LoroDoc, LoroMap } from 'loro-crdt';

/**
 * Comentarios (H21, ADR 0038) en el mismo documento Loro, en un mapa propio (`comments`),
 * fuera del árbol de nodos y del historial de deshacer. Así viajan por el mismo camino que el
 * diseño (guardado local, pestañas, servidor) sin mezclarse con él.
 *
 * Cada hilo es un mapa con sus campos y un mapa `messages` (id → mensaje). Las respuestas de
 * dos personas a la vez no chocan: cada una es su propia clave. Se ordenan por fecha.
 */
export const COMMENTS_MAP = 'comments';
const ORIGIN = 'oblicua-canvas:comentarios';
const MESSAGES = 'messages';

export interface NewComment {
  page: string;
  /** Lugar en la página. */
  position: Point;
  /** Nodo al que se ancla, con el lugar en su espacio propio. */
  anchor?: { node: string; offset: Point };
  author: string;
  body: string;
}

export interface CommentStoreOptions {
  now?: () => Date;
  idGenerator?: () => string;
}

/** No se puede comentar (un enlace de solo lectura). */
export class CommentsReadOnlyError extends Error {
  override readonly name = 'CommentsReadOnlyError';
}

const byDate = (a: CommentMessage, b: CommentMessage) =>
  a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt);

/** Lee un hilo tal como está en Loro y lo valida (lo ajeno puede venir mal formado). */
function readThread(raw: unknown): CommentThread | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { messages, ...rest } = raw as Record<string, unknown>;
  const list =
    typeof messages === 'object' && messages !== null
      ? (Object.values(messages) as CommentMessage[])
      : [];
  const parsed = CommentThread.safeParse({ ...rest, messages: list });
  if (!parsed.success) return undefined;
  return { ...parsed.data, messages: [...parsed.data.messages].sort(byDate) };
}

/** Escribe hilos (de un archivo) en el mapa de comentarios, en el mismo cambio que lo demás. */
export function writeComments(doc: LoroDoc, threads: readonly CommentThread[]): void {
  const map = doc.getMap(COMMENTS_MAP);
  for (const thread of threads) {
    const { messages, ...fields } = thread;
    const target = map.setContainer(thread.id, new LoroMap());
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) target.set(key, value as never);
    }
    const list = target.setContainer(MESSAGES, new LoroMap());
    for (const message of messages) list.set(message.id, { ...message } as never);
  }
}

/** Los hilos del documento, ordenados por la fecha de su primer mensaje. */
export function readComments(doc: LoroDoc): CommentThread[] {
  const raw = doc.getMap(COMMENTS_MAP).toJSON() as Record<string, unknown>;
  return Object.values(raw)
    .map(readThread)
    .filter((thread): thread is CommentThread => thread !== undefined)
    .sort((a, b) => byDate(a.messages[0] as CommentMessage, b.messages[0] as CommentMessage));
}

export class CommentStore {
  private readonly doc: LoroDoc;
  private readonly map: LoroMap;
  private readonly now: () => Date;
  private readonly nextId: () => string;
  private readOnlyMode = false;
  private cache: CommentThread[] | undefined;
  private readonly stop: () => void;

  constructor(doc: LoroDoc, options: CommentStoreOptions = {}) {
    this.doc = doc;
    this.map = doc.getMap(COMMENTS_MAP);
    this.now = options.now ?? (() => new Date());
    this.nextId = options.idGenerator ?? createId;
    this.stop = this.map.subscribe(() => {
      this.cache = undefined;
    });
  }

  dispose(): void {
    this.stop();
  }

  get readOnly(): boolean {
    return this.readOnlyMode;
  }

  /** Con un enlace de solo lectura no se comenta (el servidor rechazaría el cambio). */
  setReadOnly(readOnly: boolean): void {
    this.readOnlyMode = readOnly;
  }

  /** Hilos del documento, ordenados por fecha. */
  threads(): readonly CommentThread[] {
    this.cache ??= readComments(this.doc);
    return this.cache;
  }

  thread(id: string): CommentThread | undefined {
    return this.threads().find((thread) => thread.id === id);
  }

  /** Avisa con cada cambio en los comentarios, propio o ajeno. */
  subscribe(listener: () => void): () => void {
    return this.map.subscribe(() => {
      this.cache = undefined;
      listener();
    });
  }

  /** Abre un hilo. Devuelve su id. */
  create(input: NewComment): string {
    this.assertWritable();
    const id = this.nextId();
    const message = this.message(input.author, input.body);
    const thread = this.map.setContainer(id, new LoroMap());
    thread.set('id', id);
    thread.set('page', input.page);
    thread.set('position', { x: input.position.x, y: input.position.y });
    if (input.anchor) {
      thread.set('node', input.anchor.node);
      thread.set('offset', { x: input.anchor.offset.x, y: input.anchor.offset.y });
    }
    thread.setContainer(MESSAGES, new LoroMap()).set(message.id, message as never);
    this.commit();
    return id;
  }

  /** Responde en un hilo. Devuelve el id del mensaje. */
  reply(threadId: string, author: string, body: string): string {
    this.assertWritable();
    const message = this.message(author, body);
    this.messages(threadId).set(message.id, message as never);
    this.commit();
    return message.id;
  }

  edit(threadId: string, messageId: string, body: string): void {
    this.assertWritable();
    const messages = this.messages(threadId);
    const current = messages.get(messageId) as CommentMessage | undefined;
    if (!current) return;
    const text = body.trim();
    if (!text || text === current.body) return;
    messages.set(messageId, {
      ...current,
      body: text,
      editedAt: this.now().toISOString(),
    } as never);
    this.commit();
  }

  /** Borra un mensaje. Borrar el primero borra el hilo entero (como en Figma). */
  deleteMessage(threadId: string, messageId: string): void {
    this.assertWritable();
    const first = this.thread(threadId)?.messages[0];
    if (first?.id === messageId) {
      this.deleteThread(threadId);
      return;
    }
    this.messages(threadId).delete(messageId);
    this.commit();
  }

  /**
   * Mueve un hilo a otro punto de su página (arrastrar el marcador, como en Figma). Con
   * `anchor`, queda pegado a esa capa; sin él, suelto en la página.
   */
  move(
    threadId: string,
    position: { x: number; y: number },
    anchor?: { node: string; offset: { x: number; y: number } },
  ): void {
    this.assertWritable();
    const thread = this.threadMap(threadId);
    thread.set('position', { x: position.x, y: position.y });
    if (anchor) {
      thread.set('node', anchor.node);
      thread.set('offset', { x: anchor.offset.x, y: anchor.offset.y });
    } else {
      thread.delete('node');
      thread.delete('offset');
    }
    this.commit();
  }

  setResolved(threadId: string, resolved: boolean): void {
    this.assertWritable();
    const thread = this.threadMap(threadId);
    if (resolved) thread.set('resolved', true);
    else thread.delete('resolved');
    this.commit();
  }

  deleteThread(threadId: string): void {
    this.assertWritable();
    this.map.delete(threadId);
    this.commit();
  }

  /** Para el archivo: `undefined` si no hay comentarios. */
  toFile(): CommentThread[] | undefined {
    const threads = this.threads();
    return threads.length > 0 ? structuredClone([...threads]) : undefined;
  }

  private message(author: string, body: string): CommentMessage {
    const text = body.trim().slice(0, 10_000);
    if (!text) throw new Error('Un comentario no puede estar vacío');
    return {
      id: this.nextId(),
      author: author.trim().slice(0, 64),
      body: text,
      createdAt: this.now().toISOString(),
    };
  }

  private threadMap(threadId: string): LoroMap {
    const thread = this.map.get(threadId);
    if (!(thread instanceof LoroMap)) throw new Error(`No existe el hilo "${threadId}"`);
    return thread;
  }

  private messages(threadId: string): LoroMap {
    const messages = this.threadMap(threadId).get(MESSAGES);
    if (!(messages instanceof LoroMap)) throw new Error(`El hilo "${threadId}" no tiene mensajes`);
    return messages;
  }

  private assertWritable(): void {
    if (this.readOnlyMode) {
      throw new CommentsReadOnlyError('Con un enlace de solo lectura no se puede comentar');
    }
  }

  private commit(): void {
    this.cache = undefined;
    this.doc.commit({ origin: ORIGIN });
  }
}
