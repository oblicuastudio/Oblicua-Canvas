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
import { type TextEditing, useTextEditStore } from './text/edit-store';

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

/**
 * Un dato chico del documento (un texto, un número): el componente se vuelve a pintar solo cuando
 * ese dato cambia, no con cada cambio del documento.
 */
export function useDocumentValue<T extends string | number | boolean | undefined>(
  session: Session | undefined,
  read: () => T,
): T {
  return useSyncExternalStore(
    session
      ? (notify) => {
          const stop = session.onChange(notify);
          return () => {
            stop();
          };
        }
      : noop,
    read,
  );
}

/** Dos cambios más juntos que esto (sin contar lo que tardó en pintar) son una ráfaga. */
const BURST_MS = 300;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** ¿El teclado está en el lienzo? (la edición de textos también vive ahí) */
const canvasHasKeyboard = () => document.activeElement?.closest('main') instanceof Element;

const bursts = new WeakMap<Session, (notify: () => void) => () => void>();

/**
 * Avisos para los paneles (ADR 0089). El primer cambio avisa enseguida; si siguen otros pegados
 * (escribir un texto, mover con las flechas), se juntan: pintar los paneles cuesta mucho más que
 * el cambio, y con cada letra trababa las computadoras lentas. La pausa sale de lo que tarda en
 * pintar esta computadora: en una rápida casi no se nota. Con el foco en un panel no se junta
 * nada: un campo o un deslizador tiene que mostrar al instante lo que cambia.
 */
function panelChanges(session: Session): (notify: () => void) => () => void {
  const known = bursts.get(session);
  if (known) return known;
  const listeners = new Set<() => void>();
  let stop: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince: number | undefined;
  /** Lo que tardó en pintar la última vez; mientras se mide, `painting`. */
  let cost = 40;
  let painting = false;
  let quietSince = Number.NEGATIVE_INFINITY;
  const reset = () => {
    clearTimeout(timer);
    timer = undefined;
    waitingSince = undefined;
  };
  const flush = () => {
    reset();
    const start = performance.now();
    for (const listener of [...listeners]) listener();
    if (painting) return;
    painting = true;
    // React pinta antes de la próxima tarea.
    setTimeout(() => {
      quietSince = performance.now();
      cost = quietSince - start;
      painting = false;
    });
  };
  const onChange = () => {
    const now = performance.now();
    const inBurst = painting || now - quietSince < BURST_MS;
    quietSince = now;
    if (!inBurst || !canvasHasKeyboard()) {
      flush();
      return;
    }
    waitingSince ??= now;
    clearTimeout(timer);
    const pause = clamp(cost * 1.5, 50, 250);
    const longest = waitingSince + clamp(cost * 8, 250, 1000);
    timer = setTimeout(flush, Math.max(0, Math.min(pause, longest - now)));
  };
  /** Antes de un clic o de cambiar el foco se ve lo pendiente: un botón no actúa sobre algo viejo. */
  const settle = () => {
    if (timer !== undefined) flush();
  };
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    if (!stop) {
      const stopDocument = session.onChange(onChange);
      const stopEditing = useTextEditStore.subscribe((state, previous) => {
        if (state.editing === previous.editing) return;
        // Empezar o terminar de editar se ve enseguida; mover el cursor es parte de la ráfaga.
        if (state.editing?.id !== previous.editing?.id) flush();
        else onChange();
      });
      window.addEventListener('pointerdown', settle, true);
      window.addEventListener('focusin', settle, true);
      stop = () => {
        window.removeEventListener('pointerdown', settle, true);
        window.removeEventListener('focusin', settle, true);
        stopDocument();
        stopEditing();
      };
    }
    return () => {
      listeners.delete(notify);
      if (listeners.size > 0) return;
      stop?.();
      stop = undefined;
      reset();
    };
  };
  bursts.set(session, subscribe);
  return subscribe;
}

/** Como `useDocumentVersion`, pero en una ráfaga de cambios desde el lienzo pinta cada tanto. */
export function usePanelVersion(session: Session | undefined): number {
  return useSyncExternalStore(
    session ? panelChanges(session) : noop,
    () => session?.doc.version ?? -1,
  );
}

/** El texto que se está editando, para los paneles: al ritmo de `usePanelVersion`. */
export function usePanelTextEditing(session: Session): TextEditing | undefined {
  return useSyncExternalStore(panelChanges(session), () => useTextEditStore.getState().editing);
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
