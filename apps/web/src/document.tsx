import { type NodeId, Session } from '@oblik/core';
import type { NewDocumentNames, OpenDocument, SaveStatus } from '@oblik/sync';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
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

let opening: Promise<EditorDocument> | undefined;

/**
 * Abre el último documento de este dispositivo (o crea uno nuevo) una sola vez por carga de
 * página. `@oblik/sync` y el WASM de Loro se cargan en segundo plano: la interfaz ya se ve
 * mientras tanto (ADR 0015).
 */
function openCurrentDocument(names: NewDocumentNames): Promise<EditorDocument> {
  opening ??= benchConfig ? openBenchDocument(benchConfig) : openStoredDocument(names);
  return opening;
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

function openStoredDocument(names: NewDocumentNames): Promise<OpenDocument> {
  return (async () => {
    const sync = await import('@oblik/sync');
    const repository = await sync.DocumentRepository.open();
    const documentId = readLastDocument();
    const document = await sync.openDocument({
      repository,
      newDocument: names,
      ...(documentId ? { documentId } : {}),
    });
    writeLastDocument(document.id);
    window.addEventListener('pagehide', () => {
      void document.persistence.flush();
    });
    return document;
  })();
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

const DocumentContext = createContext<DocumentState>({ status: 'loading' });

export function DocumentProvider({
  names,
  children,
}: {
  names: NewDocumentNames;
  children: ReactNode;
}) {
  const [state, setState] = useState<DocumentState>({ status: 'loading' });

  // biome-ignore lint/correctness/useExhaustiveDependencies: los nombres solo sirven al crear el primer documento.
  useEffect(() => {
    let active = true;
    openCurrentDocument(names).then(
      (document) => {
        if (active) setState({ status: 'ready', document });
      },
      (error: unknown) => {
        console.error('Oblik: no se pudo abrir el documento', error);
        if (active) setState({ status: 'error', error });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return <DocumentContext.Provider value={state}>{children}</DocumentContext.Provider>;
}

export function useDocument(): DocumentState {
  return useContext(DocumentContext);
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
