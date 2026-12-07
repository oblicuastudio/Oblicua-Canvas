import { type NodeId, Session } from '@oblik/core';
import type { OblikFile } from '@oblik/format';
import type { DocumentRepository, NewDocumentNames, OpenDocument, SaveStatus } from '@oblik/sync';
import { type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { type BenchConfig, benchConfig } from './bench';

/** Documento abierto en el editor: guardado en el dispositivo o, al medir, solo en memoria. */
export type EditorDocument = Pick<OpenDocument, 'id' | 'session' | 'close'> & {
  persistence: OpenDocument['persistence'] | undefined;
};

export type DocumentState =
  | { status: 'loading' }
  | { status: 'ready'; document: EditorDocument }
  | { status: 'error'; error: unknown };

const LAST_DOCUMENT_KEY = 'oblik.ultimoDocumento';

interface DocumentStoreState {
  state: DocumentState;
  /** Nombres para un documento nuevo (los traduce la interfaz). */
  names: NewDocumentNames;
  set: (state: DocumentState) => void;
}

const useDocumentStore = create<DocumentStoreState>((set) => ({
  state: { status: 'loading' },
  names: { document: '', page: '' },
  set: (state) => set({ state }),
}));

let repository: Promise<DocumentRepository> | undefined;
/** Cambio de documento en curso: los pedidos se encadenan para no abrir dos a la vez. */
let queue: Promise<unknown> = Promise.resolve();

/** Los documentos guardados en este dispositivo (IndexedDB). */
export function documentRepository(): Promise<DocumentRepository> {
  repository ??= import('@oblik/sync').then((sync) => sync.DocumentRepository.open());
  return repository;
}

/** Qué abrir: el último usado, uno guardado, uno nuevo o un archivo importado. */
export type OpenTarget =
  | { kind: 'last' }
  | { kind: 'stored'; id: string }
  | { kind: 'new' }
  | { kind: 'file'; file: OblikFile };

/**
 * Cierra el documento actual (guardando lo pendiente) y abre otro. `@oblik/sync` y el WASM de
 * Loro se cargan en segundo plano: la interfaz ya se ve mientras tanto (ADR 0015).
 */
export function openDocumentTarget(target: OpenTarget): Promise<EditorDocument> {
  const run = async () => {
    const store = useDocumentStore.getState();
    const previous = store.state;
    store.set({ status: 'loading' });
    if (previous.status === 'ready') await previous.document.close().catch(() => undefined);
    try {
      const document = benchConfig
        ? await openBenchDocument(benchConfig)
        : await openStored(target);
      useDocumentStore.getState().set({ status: 'ready', document });
      return document;
    } catch (error) {
      console.error('Oblik: no se pudo abrir el documento', error);
      useDocumentStore.getState().set({ status: 'error', error });
      throw error;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

/** Documento sintético en memoria para medir el render (ver `bench.ts`). */
async function openBenchDocument(config: BenchConfig): Promise<EditorDocument> {
  const { makeSyntheticFile } = await import('@oblik/core/testing/synthetic');
  const session = Session.fromFile(makeSyntheticFile(config.nodes));
  return {
    id: 'sintetico',
    session,
    persistence: undefined,
    close: async () => session.dispose(),
  };
}

async function openStored(target: OpenTarget): Promise<OpenDocument> {
  const sync = await import('@oblik/sync');
  const repo = await documentRepository();
  let documentId: string | undefined;
  if (target.kind === 'last') documentId = readLastDocument();
  else if (target.kind === 'stored') documentId = target.id;
  else if (target.kind === 'file') documentId = await importFile(repo, target.file);
  const document = await sync.openDocument({
    repository: repo,
    newDocument: useDocumentStore.getState().names,
    ...(documentId ? { documentId } : {}),
  });
  writeLastDocument(document.id);
  window.addEventListener('pagehide', () => {
    void document.persistence.flush();
  });
  return document;
}

/**
 * Guarda un archivo abierto como documento del dispositivo. Abrir dos veces el mismo
 * archivo hace dos copias, como importar en Figma.
 */
async function importFile(repo: DocumentRepository, file: OblikFile): Promise<string> {
  const sync = await import('@oblik/sync');
  const { createId } = await import('@oblik/core');
  await sync.initLoro();
  const id = (await repo.has(file.document.id)) ? createId() : file.document.id;
  const doc = sync.loroFromFile(file);
  await repo.create(id, file.document.name, doc.export({ mode: 'snapshot' }));
  return id;
}

function readLastDocument(): string | undefined {
  try {
    return localStorage.getItem(LAST_DOCUMENT_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function writeLastDocument(id: string): void {
  try {
    localStorage.setItem(LAST_DOCUMENT_KEY, id);
  } catch {
    // Sin almacenamiento: la próxima vez se crea un documento nuevo.
  }
}

let started = false;

export function DocumentProvider({
  names,
  children,
}: {
  names: NewDocumentNames;
  children: ReactNode;
}) {
  // Los nombres se leen al crear cada documento nuevo, así siguen al idioma.
  useEffect(() => {
    useDocumentStore.setState({ names: { document: names.document, page: names.page } });
  }, [names.document, names.page]);
  useEffect(() => {
    if (started) return;
    started = true;
    void openDocumentTarget({ kind: 'last' }).catch(() => undefined);
  }, []);
  return children;
}

export function useDocument(): DocumentState {
  return useDocumentStore((store) => store.state);
}

/** El documento abierto (fuera de React: atajos, menús). */
export function currentDocument(): EditorDocument | undefined {
  const state = useDocumentStore.getState().state;
  return state.status === 'ready' ? state.document : undefined;
}

/** La sesión abierta, o `undefined` mientras carga. */
export function useSession(): Session | undefined {
  const state = useDocument();
  return state.status === 'ready' ? state.document.session : undefined;
}

const noop = () => () => {};

/** Versión del documento: vuelve a pintar el componente con cada cambio. */
export function useDocumentVersion(session: Session | undefined): number {
  return useSyncExternalStore(
    session
      ? (notify) => {
          const stop = session.onChange(notify);
          return () => {
            stop();
          };
        }
      : noop,
    () => session?.doc.version ?? -1,
  );
}

const EMPTY: readonly NodeId[] = [];

export function useSelection(session: Session | undefined): readonly NodeId[] {
  return useSyncExternalStore(
    session
      ? (notify) => {
          const stop = session.onSelectionChange(notify);
          return () => {
            stop();
          };
        }
      : noop,
    () => session?.selection ?? EMPTY,
  );
}

export function useSaveStatus(): SaveStatus | undefined {
  const state = useDocument();
  const persistence = state.status === 'ready' ? state.document.persistence : undefined;
  return useSyncExternalStore(
    persistence
      ? (notify) => {
          const stop = persistence.onStatusChange(notify);
          return () => {
            stop();
          };
        }
      : noop,
    () => persistence?.status,
  );
}
