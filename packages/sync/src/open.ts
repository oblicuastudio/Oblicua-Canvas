import { createId, type Session, type SessionOptions } from '@oblik/core';
import { FORMAT_VERSION, OblikFile } from '@oblik/format';
import * as loro from 'loro-crdt';
import type { LoroBackend } from './loro/backend';
import { loroFromFile, openLoroSession } from './loro/session';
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
  file?: OblikFile;
  newDocument: NewDocumentNames;
  session?: SessionOptions;
  persistence?: Omit<PersistenceOptions, 'getName'>;
  /** Sincronizar con otras pestañas (por defecto, sí, si hay BroadcastChannel). */
  tabs?: boolean;
  onError?: (error: unknown) => void;
}

export interface OpenDocument {
  id: string;
  session: Session;
  backend: LoroBackend;
  persistence: LocalPersistence;
  tabs: TabSync | undefined;
  /** Guarda lo pendiente y desconecta todo. */
  close(): Promise<void>;
}

/** Archivo de un documento nuevo con una página vacía. */
export function newDocumentFile(names: NewDocumentNames): OblikFile {
  return OblikFile.parse({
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

  const stored =
    options.documentId && !options.file ? await repository.load(options.documentId) : undefined;
  let doc: loro.LoroDoc;
  let id: string;
  let known: OblikFile | undefined;
  if (options.file) {
    known = options.file;
    id = (await repository.has(known.document.id)) ? createId() : known.document.id;
    doc = loroFromFile(known);
    await repository.create(id, known.document.name, doc.export({ mode: 'snapshot' }));
  } else if (stored && options.documentId) {
    id = options.documentId;
    doc = new loro.LoroDoc();
    doc.importBatch([stored.snapshot, ...stored.updates]);
  } else {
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
  const opened = openLoroSession(doc, {
    ...options.session,
    ...(options.onError ? { onError: options.onError } : {}),
    ...(known ? { file: known } : {}),
  });
  session = opened.session;

  const useTabs = options.tabs ?? typeof globalThis.BroadcastChannel === 'function';
  const tabs = useTabs ? new TabSync(id, doc) : undefined;

  return {
    id,
    session,
    backend: opened.backend,
    persistence,
    tabs,
    async close() {
      tabs?.close();
      await persistence.flush();
      persistence.dispose();
      opened.backend.dispose();
      opened.session.dispose();
    },
  };
}
