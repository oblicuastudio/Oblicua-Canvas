import { type NodeId, Session } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import type {
  DocumentRepository,
  NewDocumentNames,
  OpenDocument,
  SaveStatus,
} from '@oblicua-canvas/sync';
import { type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { useAppView } from './app-view';
import { type BenchConfig, benchConfig } from './bench';
import { SYNC_URL, trackRemote } from './collab/collab';
import { clearRoomLink, type RoomLinkParams, readRoomLink } from './collab/link';

/** Documento abierto en el editor: guardado en el dispositivo o, al medir, solo en memoria. */
export type EditorDocument = Pick<OpenDocument, 'id' | 'session' | 'close'> & {
  persistence: OpenDocument['persistence'] | undefined;
  /** Conexión con la sala, si está compartido (H19). */
  readonly remote: OpenDocument['remote'];
  /** Comparte el documento en una sala; no existe en el documento sintético de medición. */
  connect: OpenDocument['connect'] | undefined;
  /** Comentarios (H21); no existen en el documento sintético de medición. */
  comments: OpenDocument['comments'] | undefined;
  /** Historial de versiones (ADR 0059); tampoco existe al medir. */
  versions: OpenDocument['versions'] | undefined;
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
  repository ??= import('@oblicua-canvas/sync').then((sync) => sync.DocumentRepository.open());
  return repository;
}

/** Qué abrir: el último usado, uno guardado, uno nuevo, un archivo importado o un enlace. */
export type OpenTarget =
  | { kind: 'last' }
  | { kind: 'stored'; id: string }
  | { kind: 'new' }
  | { kind: 'file'; file: OblicuaFile }
  | ({ kind: 'room' } & RoomLinkParams);

/**
 * Cierra el documento actual (guardando lo pendiente) y abre otro. `@oblicua-canvas/sync` y el WASM de
 * Loro se cargan en segundo plano: la interfaz ya se ve mientras tanto (ADR 0015).
 */
export function openDocumentTarget(target: OpenTarget): Promise<EditorDocument> {
  // Abrir un documento siempre lleva al editor (desde el Inicio, un enlace o un archivo).
  useAppView.getState().setView('editor');
  const run = async () => {
    const store = useDocumentStore.getState();
    const previous = store.state;
    store.set({ status: 'loading' });
    trackRemote(undefined);
    if (previous.status === 'ready') await previous.document.close().catch(() => undefined);
    try {
      const document = benchConfig
        ? await openBenchDocument(benchConfig)
        : await openStored(target);
      trackRemote(document.remote, document.session);
      useDocumentStore.getState().set({ status: 'ready', document });
      return document;
    } catch (error) {
      console.error('Oblicua Canvas: no se pudo abrir el documento', error);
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
  const { makeSyntheticFile } = await import('@oblicua-canvas/core/testing/synthetic');
  const session = Session.fromFile(makeSyntheticFile(config.nodes));
  return {
    id: 'sintetico',
    session,
    persistence: undefined,
    remote: undefined,
    connect: undefined,
    comments: undefined,
    versions: undefined,
    close: async () => session.dispose(),
  };
}

async function openStored(target: OpenTarget): Promise<OpenDocument> {
  const sync = await import('@oblicua-canvas/sync');
  const repo = await documentRepository();
  let documentId: string | undefined;
  if (target.kind === 'last') documentId = readLastDocument();
  else if (target.kind === 'stored') documentId = target.id;
  const document = await sync.openDocument({
    repository: repo,
    newDocument: useDocumentStore.getState().names,
    ...(documentId ? { documentId } : {}),
    // Un archivo se importa como documento nuevo del dispositivo (dos veces, dos copias).
    ...(target.kind === 'file' ? { file: target.file } : {}),
    // Un enlace abre la copia del dispositivo de esa sala, o la baja del servidor.
    ...(target.kind === 'room'
      ? { room: { url: SYNC_URL, roomId: target.roomId, token: target.token } }
      : {}),
  });
  writeLastDocument(document.id);
  // Al cerrar o recargar, lo pendiente se anota en el momento (ADR 0083).
  const leaving = () => document.persistence.saveBeforeLeaving();
  window.addEventListener('pagehide', leaving);
  const close = document.close.bind(document);
  document.close = () => {
    window.removeEventListener('pagehide', leaving);
    return close();
  };
  return document;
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
    // En el Inicio no se abre nada hasta que se elige un archivo.
    if (useAppView.getState().view === 'editor') void openFromLocation().catch(() => undefined);
    // Pegar otro enlace en la barra de direcciones lo abre sin recargar.
    window.addEventListener('hashchange', () => {
      if (readRoomLink(window.location)) void openFromLocation().catch(() => undefined);
    });
  }, []);
  return children;
}

export function useDocument(): DocumentState {
  return useDocumentStore((store) => store.state);
}

/**
 * Abre el enlace con el que se abrió el editor (`#sala=…&token=…`), si hay; si no, el último
 * documento. Con el documento ya en el dispositivo, el token sale de la barra de direcciones.
 */
function openFromLocation(): Promise<unknown> {
  const link = readRoomLink(window.location);
  if (!link) return openDocumentTarget({ kind: 'last' });
  return openDocumentTarget({ kind: 'room', ...link }).then(clearRoomLink);
}

/** Deja el enlace que no se pudo abrir y vuelve al último documento del dispositivo. */
export function leaveRoomLink(): Promise<unknown> {
  clearRoomLink();
  return openDocumentTarget({ kind: 'last' });
}

/**
 * Cierra el documento abierto, guardando lo pendiente (por ejemplo, antes de borrarlo desde el
 * Inicio). El editor queda esperando el próximo.
 */
export function closeCurrentDocument(): Promise<void> {
  const run = async () => {
    const store = useDocumentStore.getState();
    const previous = store.state;
    if (previous.status !== 'ready') return;
    store.set({ status: 'loading' });
    trackRemote(undefined);
    await previous.document.close().catch(() => undefined);
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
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
