import type { LoroDoc } from 'loro-crdt';
import type { RemoteLink } from '../remote';
import { browserRescue, clearRescue } from './rescue';

/** Documento guardado en este dispositivo, tal como aparece en la lista de recientes. */
export interface StoredDocument {
  id: string;
  name: string;
  updatedAt: number;
  /** Sala del servidor de sync con la que está compartido (H19), si lo está. */
  remote?: RemoteLink;
  /** Marcado como favorito en el Inicio. */
  favorite?: boolean;
  /** Cuándo se movió a la papelera del Inicio (sigue guardado hasta vaciarla). */
  trashedAt?: number;
  /** Proyecto del Inicio en el que está. */
  project?: string;
}

/** Lo que el Inicio puede cambiar de un documento sin abrirlo (`null` borra el dato). */
export interface DocumentMeta {
  favorite?: boolean | null;
  trashedAt?: number | null;
  project?: string | null;
}

const META_KEYS = ['favorite', 'trashedAt', 'project'] as const;

export interface StoredContent {
  snapshot: Uint8Array;
  updates: Uint8Array[];
}

interface DocumentRecord extends StoredDocument {
  snapshot: Uint8Array;
}

interface UpdateRecord {
  seq?: number;
  docId: string;
  data: Uint8Array;
}

export interface RepositoryOptions {
  /** Implementación de IndexedDB (por defecto, la del navegador). Los tests pasan una propia. */
  indexedDB?: IDBFactory;
  databaseName?: string;
  /** Reloj para `updatedAt` (por defecto, `Date.now`). */
  now?: () => number;
}

const DOCUMENTS = 'documents';
const UPDATES = 'updates';
const BY_DOC = 'docId';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('La transacción de IndexedDB se canceló'));
  });
}

/**
 * Documentos guardados en este dispositivo (IndexedDB). Cada documento es un snapshot de
 * Loro más los cambios incrementales posteriores; la compactación los vuelve a unir.
 */
export class DocumentRepository {
  private readonly db: IDBDatabase;
  private readonly now: () => number;

  private constructor(db: IDBDatabase, now: () => number) {
    this.db = db;
    this.now = now;
  }

  static async open(options: RepositoryOptions = {}): Promise<DocumentRepository> {
    const factory = options.indexedDB ?? globalThis.indexedDB;
    if (!factory) throw new Error('Este entorno no tiene IndexedDB');
    // Nombre de cuando el editor se llamaba Oblik: se conserva para no perder los documentos.
    const opening = factory.open(options.databaseName ?? 'oblik', 1);
    opening.onupgradeneeded = () => {
      const db = opening.result;
      db.createObjectStore(DOCUMENTS, { keyPath: 'id' });
      const updates = db.createObjectStore(UPDATES, { keyPath: 'seq', autoIncrement: true });
      updates.createIndex(BY_DOC, 'docId');
    };
    const db = await request(opening);
    return new DocumentRepository(db, options.now ?? Date.now);
  }

  /** Documentos guardados, del más reciente al más viejo. */
  async list(): Promise<StoredDocument[]> {
    const tx = this.db.transaction(DOCUMENTS, 'readonly');
    const records = (await request(tx.objectStore(DOCUMENTS).getAll())) as DocumentRecord[];
    return records
      .map(({ id, name, updatedAt, remote, favorite, trashedAt, project }) => ({
        id,
        name,
        updatedAt,
        ...(remote ? { remote } : {}),
        ...(favorite ? { favorite } : {}),
        ...(trashedAt !== undefined ? { trashedAt } : {}),
        ...(project !== undefined ? { project } : {}),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async has(id: string): Promise<boolean> {
    const tx = this.db.transaction(DOCUMENTS, 'readonly');
    return (await request(tx.objectStore(DOCUMENTS).getKey(id))) !== undefined;
  }

  async load(id: string): Promise<StoredContent | undefined> {
    const tx = this.db.transaction([DOCUMENTS, UPDATES], 'readonly');
    const record = (await request(tx.objectStore(DOCUMENTS).get(id))) as DocumentRecord | undefined;
    if (!record) return undefined;
    const updates = (await request(
      tx.objectStore(UPDATES).index(BY_DOC).getAll(IDBKeyRange.only(id)),
    )) as UpdateRecord[];
    return { snapshot: record.snapshot, updates: updates.map((update) => update.data) };
  }

  async create(id: string, name: string, snapshot: Uint8Array, remote?: RemoteLink): Promise<void> {
    const tx = this.db.transaction(DOCUMENTS, 'readwrite');
    tx.objectStore(DOCUMENTS).put({
      id,
      name,
      updatedAt: this.now(),
      snapshot,
      ...(remote ? { remote: { ...remote } } : {}),
    } satisfies DocumentRecord);
    await done(tx);
  }

  /** Sala con la que está compartido el documento, si lo está. */
  async remoteOf(id: string): Promise<RemoteLink | undefined> {
    const tx = this.db.transaction(DOCUMENTS, 'readonly');
    const record = (await request(tx.objectStore(DOCUMENTS).get(id))) as DocumentRecord | undefined;
    return record?.remote;
  }

  /** Recuerda (o, con `undefined`, olvida) la sala con la que está compartido el documento. */
  async setRemote(id: string, remote: RemoteLink | undefined): Promise<void> {
    const tx = this.db.transaction(DOCUMENTS, 'readwrite');
    const documents = tx.objectStore(DOCUMENTS);
    const record = (await request(documents.get(id))) as DocumentRecord | undefined;
    if (record) {
      const { remote: _previous, ...rest } = record;
      documents.put(remote ? { ...rest, remote: { ...remote } } : rest);
    }
    await done(tx);
  }

  /**
   * Cambia los datos del Inicio (favorito, papelera, proyecto) sin tocar el contenido ni la
   * fecha de edición. `null` o `false` los borra.
   */
  async setMeta(id: string, meta: DocumentMeta): Promise<void> {
    const tx = this.db.transaction(DOCUMENTS, 'readwrite');
    const documents = tx.objectStore(DOCUMENTS);
    const record = (await request(documents.get(id))) as DocumentRecord | undefined;
    if (record) {
      const next: Record<string, unknown> = { ...record };
      for (const key of META_KEYS) {
        if (!(key in meta)) continue;
        const value = meta[key];
        if (value === null || value === undefined || value === false) delete next[key];
        else next[key] = value;
      }
      documents.put(next);
    }
    await done(tx);
  }

  /** El documento del dispositivo que está en esa sala, si hay uno. */
  async findByRoom(url: string, roomId: string): Promise<StoredDocument | undefined> {
    const documents = await this.list();
    return documents.find(
      (document) => document.remote?.roomId === roomId && document.remote.url === url,
    );
  }

  /** Agrega un cambio incremental. Devuelve cuántos cambios sin compactar tiene el documento. */
  async appendUpdate(id: string, data: Uint8Array, name: string): Promise<number> {
    const tx = this.db.transaction([DOCUMENTS, UPDATES], 'readwrite');
    tx.objectStore(UPDATES).add({ docId: id, data } satisfies UpdateRecord);
    const documents = tx.objectStore(DOCUMENTS);
    const record = (await request(documents.get(id))) as DocumentRecord | undefined;
    if (record) documents.put({ ...record, name, updatedAt: this.now() });
    const count = await request(tx.objectStore(UPDATES).index(BY_DOC).count(IDBKeyRange.only(id)));
    await done(tx);
    return count;
  }

  /**
   * Une snapshot y cambios en un snapshot nuevo, en una sola transacción: primero importa en
   * `doc` los cambios guardados (pueden ser de otra pestaña), después escribe el snapshot y
   * borra exactamente esos cambios. Lo que otra pestaña agregue mientras tanto no se toca.
   */
  async compact(id: string, doc: LoroDoc, name: string): Promise<void> {
    const tx = this.db.transaction([DOCUMENTS, UPDATES], 'readwrite');
    const updates = tx.objectStore(UPDATES);
    const records = (await request(
      updates.index(BY_DOC).getAll(IDBKeyRange.only(id)),
    )) as UpdateRecord[];
    if (records.length > 0) doc.importBatch(records.map((record) => record.data));
    const snapshot = doc.export({ mode: 'snapshot' });
    const documents = tx.objectStore(DOCUMENTS);
    const previous = (await request(documents.get(id))) as DocumentRecord | undefined;
    documents.put({
      ...previous,
      id,
      name,
      updatedAt: this.now(),
      snapshot,
    } satisfies DocumentRecord);
    for (const record of records) if (record.seq !== undefined) updates.delete(record.seq);
    await done(tx);
  }

  async delete(id: string): Promise<void> {
    const rescue = browserRescue();
    if (rescue) clearRescue(rescue, id);
    const tx = this.db.transaction([DOCUMENTS, UPDATES], 'readwrite');
    tx.objectStore(DOCUMENTS).delete(id);
    const updates = tx.objectStore(UPDATES);
    const keys = await request(updates.index(BY_DOC).getAllKeys(IDBKeyRange.only(id)));
    for (const key of keys) updates.delete(key);
    await done(tx);
  }

  close(): void {
    this.db.close();
  }
}
