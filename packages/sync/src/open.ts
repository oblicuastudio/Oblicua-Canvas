import { createId, type Session, type SessionOptions } from '@oblicua-canvas/core';
import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';
import * as loro from 'loro-crdt';
import type { LoroBackend } from './loro/backend';
import { CommentStore } from './loro/comments';
import { documentRoot } from './loro/document';
import { DocumentLoadError, loroFromFile, openLoroSession } from './loro/session';
import { VersionStore } from './loro/versions';
import { openRemote, type RemoteConnection, type RemoteLink, readToken } from './remote';
import { LocalPersistence, type PersistenceOptions } from './storage/persistence';
import type { DocumentRepository } from './storage/repository';
import { TabSync } from './tabs/tab-sync';

let loroReady: Promise<void> | undefined;

/**
 * Inicializa el WASM de Loro si la variante cargada lo requiere. En el navegador la app usa
 * `loro-crdt/web`, que se inicializa de forma asíncrona sin bloquear la interfaz; en Node la
 * variante se inicializa sola.
 */
export function initLoro(): Promise<void> {
  loroReady ??= (async () => {
    const init = (loro as unknown as { default?: unknown }).default;
    if (typeof init === 'function') await (init as () => Promise<unknown>)();
  })();
  return loroReady;
}

export interface NewDocumentNames {
  /** Nombre del documento nuevo (lo traduce la interfaz). */
  document: string;
  /** Nombre de su primera página. */
  page: string;
}

export interface OpenDocumentOptions {
  repository: DocumentRepository;
  /** Documento guardado a abrir. Si no existe en el dispositivo, se crea uno nuevo. */
  documentId?: string;
  /**
   * Archivo a importar (Abrir…): se guarda como un documento nuevo del dispositivo y se abre.
   * Si ya hay uno con el mismo id, la copia recibe otro.
   */
  file?: OblicuaFile;
  newDocument: NewDocumentNames;
  session?: SessionOptions;
  persistence?: Omit<PersistenceOptions, 'getName'>;
  /** Sincronizar con otras pestañas (por defecto, sí, si hay BroadcastChannel). */
  tabs?: boolean;
  /**
   * Sala compartida a abrir (un enlace, H19). Si el dispositivo ya tiene ese documento, se abre
   * y se conecta; si no, se baja del servidor y queda guardado en el dispositivo.
   */
  room?: RemoteLink;
  /** Cuánto esperar al servidor para bajar una sala que no está en el dispositivo (20 s). */
  roomTimeoutMs?: number;
  onError?: (error: unknown) => void;
}

export interface OpenDocument {
  id: string;
  session: Session;
  backend: LoroBackend;
  persistence: LocalPersistence;
  tabs: TabSync | undefined;
  /** Conexión con la sala del servidor de sync, si el documento está compartido. */
  readonly remote: RemoteConnection | undefined;
  /** Comentarios del documento (H21). */
  readonly comments: CommentStore;
  /** Historial de versiones (ADR 0059). */
  readonly versions: VersionStore;
  /**
   * Comparte el documento en una sala: la recuerda en el dispositivo y se conecta. Con un
   * enlace de solo lectura, la sesión pasa a solo lectura.
   */
  connect(link: RemoteLink): RemoteConnection;
  /** Guarda lo pendiente y desconecta todo. */
  close(): Promise<void>;
}

/** El servidor no contestó a tiempo (al bajar una sala que no está en el dispositivo). */
export class RemoteTimeoutError extends Error {
  override readonly name = 'RemoteTimeoutError';
}

/** El servidor rechazó el enlace (inválido, vencido o de otra sala). */
export class RemoteDeniedError extends Error {
  override readonly name = 'RemoteDeniedError';
}

/** De dos enlaces a la misma sala, el que da más: edición antes que lectura, y el que dura más. */
function betterLink(current: RemoteLink, candidate: RemoteLink): RemoteLink {
  const a = readToken(current.token);
  const b = readToken(candidate.token);
  if (!a || !b) return candidate;
  if (a.permission !== b.permission) return b.permission === 'write' ? candidate : current;
  if (a.expiresAt === undefined) return current;
  if (b.expiresAt === undefined) return candidate;
  return b.expiresAt > a.expiresAt ? candidate : current;
}

/** Espera a que el documento tenga una raíz (llega del servidor), o falla a los `timeoutMs`. */
function waitForContent(doc: loro.LoroDoc, timeoutMs: number): Promise<void> {
  if (documentRoot(doc)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new RemoteTimeoutError('El servidor de sync no contestó a tiempo'));
    }, timeoutMs);
    const stop = doc.subscribe(() => {
      if (!documentRoot(doc)) return;
      clearTimeout(timer);
      stop();
      resolve();
    });
  });
}

/** Baja una sala que no está en el dispositivo: espera su contenido y la guarda. */
async function downloadRoom(
  repository: DocumentRepository,
  room: RemoteLink,
  timeoutMs: number,
): Promise<{ id: string; doc: loro.LoroDoc; remote: RemoteConnection }> {
  const doc = new loro.LoroDoc();
  const remote = openRemote(doc, room);
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new RemoteTimeoutError('El servidor de sync no contestó a tiempo')),
        timeoutMs,
      );
    });
    const started = Date.now();
    await Promise.race([remote.synced(), timeout]).finally(() => clearTimeout(timer));
    await waitForContent(doc, Math.max(1, timeoutMs - (Date.now() - started)));
  } catch (error) {
    const denied = remote.status() === 'denied';
    await remote.close();
    if (denied) throw new RemoteDeniedError('El enlace no es válido o ya venció', { cause: error });
    throw error;
  }
  const root = documentRoot(doc);
  const rootId = root?.data.get('id');
  const name = root?.data.get('name');
  if (typeof rootId !== 'string') {
    await remote.close();
    throw new DocumentLoadError([
      { code: 'invalid-structure', path: [], message: 'La sala no tiene un documento' },
    ]);
  }
  const id = (await repository.has(rootId)) ? createId() : rootId;
  await repository.create(
    id,
    typeof name === 'string' ? name : '',
    doc.export({ mode: 'snapshot' }),
    room,
  );
  return { id, doc, remote };
}

/** Archivo de un documento nuevo con una página vacía. */
export function newDocumentFile(names: NewDocumentNames): OblicuaFile {
  return OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    document: {
      id: createId(),
      type: 'document',
      name: names.document,
      children: [{ id: createId(), type: 'page', name: names.page }],
    },
  });
}

/**
 * Abre un documento guardado en el dispositivo (o crea uno nuevo), con autoguardado y
 * sincronización entre pestañas.
 */
export async function openDocument(options: OpenDocumentOptions): Promise<OpenDocument> {
  await initLoro();
  const { repository } = options;

  let documentId = options.documentId;
  let remote: RemoteConnection | undefined;
  let downloaded: { id: string; doc: loro.LoroDoc } | undefined;
  let link: RemoteLink | undefined;
  if (options.room && !options.file) {
    const local = await repository.findByRoom(options.room.url, options.room.roomId);
    if (local?.remote) {
      documentId = local.id;
      link = betterLink(local.remote, options.room);
      if (link !== local.remote) await repository.setRemote(local.id, link);
    } else {
      const result = await downloadRoom(repository, options.room, options.roomTimeoutMs ?? 20_000);
      downloaded = result;
      remote = result.remote;
      link = options.room;
    }
  } else if (documentId && !options.file) {
    link = await repository.remoteOf(documentId);
  }

  const stored =
    documentId && !options.file && !downloaded ? await repository.load(documentId) : undefined;
  let doc: loro.LoroDoc;
  let id: string;
  let known: OblicuaFile | undefined;
  if (downloaded) {
    id = downloaded.id;
    doc = downloaded.doc;
  } else if (options.file) {
    known = options.file;
    id = (await repository.has(known.document.id)) ? createId() : known.document.id;
    doc = loroFromFile(known);
    await repository.create(id, known.document.name, doc.export({ mode: 'snapshot' }));
  } else if (stored && documentId) {
    id = documentId;
    doc = new loro.LoroDoc();
    doc.importBatch([stored.snapshot, ...stored.updates]);
  } else {
    link = undefined;
    const file = newDocumentFile(options.newDocument);
    id = file.document.id;
    doc = loroFromFile(file);
    await repository.create(id, file.document.name, doc.export({ mode: 'snapshot' }));
  }

  // El autoguardado empieza antes de abrir la sesión, así queda guardada cualquier reparación.
  let session: Session | undefined;
  const persistence = new LocalPersistence(repository, id, doc, {
    ...options.persistence,
    getName: () => (session ? session.doc.require(session.doc.rootId).name : ''),
  });
  let opened: ReturnType<typeof openLoroSession>;
  try {
    await persistence.recover();
    opened = openLoroSession(doc, {
      ...options.session,
      ...(options.onError ? { onError: options.onError } : {}),
      ...(known ? { file: known } : {}),
    });
  } catch (error) {
    await remote?.close();
    persistence.dispose();
    throw error;
  }
  session = opened.session;
  const openedSession = opened.session;

  const useTabs = options.tabs ?? typeof globalThis.BroadcastChannel === 'function';
  const tabs = useTabs ? new TabSync(id, doc) : undefined;

  const comments = new CommentStore(doc);
  const versions = new VersionStore(doc, { reconcile: () => opened.backend.reconcileFromLoro() });
  const applyPermission = (connection: RemoteConnection) => {
    openedSession.setReadOnly(connection.permission === 'read');
    comments.setReadOnly(connection.permission === 'read');
    versions.setReadOnly(connection.permission === 'read');
  };
  // Un documento compartido se conecta solo, sin esperar: se edita igual sin conexión.
  if (!remote && link) remote = openRemote(doc, link);
  if (remote) applyPermission(remote);

  return {
    id,
    session,
    backend: opened.backend,
    persistence,
    tabs,
    get remote() {
      return remote;
    },
    comments,
    versions,
    connect(next: RemoteLink) {
      const previous = remote;
      remote = openRemote(doc, next);
      applyPermission(remote);
      void previous?.close();
      void repository.setRemote(id, next).catch((error: unknown) => options.onError?.(error));
      return remote;
    },
    async close() {
      await remote?.close();
      comments.dispose();
      versions.dispose();
      tabs?.close();
      await persistence.flush();
      persistence.dispose();
      opened.backend.dispose();
      opened.session.dispose();
    },
  };
}
