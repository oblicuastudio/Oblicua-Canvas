import type { PluginManifest } from '@oblicua-canvas/plugin-api';
import { create } from 'zustand';
import type { UiBridge } from './bridge';

/**
 * Estado de la interfaz de plugins. Importa `@oblicua-canvas/plugin-api` solo por tipos: el motor
 * (QuickJS) y el resto del paquete se cargan en diferido desde `runtime.ts`.
 */

/** Un plugin instalado, tal como lo muestran el menú y el diálogo. */
export interface CatalogEntry {
  readonly manifest: PluginManifest;
  /** Viene con el editor (no se puede quitar). */
  readonly builtin: boolean;
}

/** El plugin que está corriendo y, si tiene interfaz, cómo mostrarla. */
export interface RunningPlugin {
  readonly token: number;
  readonly manifest: PluginManifest;
  /** `undefined`: el plugin no tiene interfaz. */
  readonly ui?: {
    readonly srcDoc: string;
    readonly sandbox: string;
    readonly bridge: UiBridge;
    /** Mensaje que manda la interfaz (`event.data`) hacia el código del plugin. */
    readonly receive: (data: unknown) => void;
  };
  readonly width: number;
  readonly height: number;
  readonly visible: boolean;
  /** Cierra el plugin (el botón × y Esc). */
  readonly close: () => void;
}

export interface Toast {
  readonly id: number;
  readonly text: string;
  readonly error: boolean;
}

export const DEFAULT_TOAST_MS = 3000;
export const MAX_TOASTS = 4;
export const DEFAULT_UI_SIZE = { width: 300, height: 400 } as const;

const LAST_KEY = 'oblik.plugins.last';

function readLast(): string | undefined {
  try {
    return localStorage.getItem(LAST_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

interface PluginsState {
  catalog: readonly CatalogEntry[];
  /** El catálogo ya se cargó (se hace al abrir el menú o el diálogo). */
  catalogLoaded: boolean;
  manageOpen: boolean;
  running: RunningPlugin | undefined;
  /** Id del último plugin que se ejecutó en este dispositivo. */
  lastId: string | undefined;
  toasts: readonly Toast[];
  setCatalog: (catalog: readonly CatalogEntry[]) => void;
  setManageOpen: (open: boolean) => void;
  setRunning: (running: RunningPlugin | undefined) => void;
  patchRunning: (
    token: number,
    patch: Partial<Pick<RunningPlugin, 'width' | 'height' | 'visible'>>,
  ) => void;
  setLast: (id: string) => void;
}

export const usePlugins = create<PluginsState>((set) => ({
  catalog: [],
  catalogLoaded: false,
  manageOpen: false,
  running: undefined,
  lastId: readLast(),
  toasts: [],
  setCatalog: (catalog) => set({ catalog, catalogLoaded: true }),
  setManageOpen: (manageOpen) => set({ manageOpen }),
  setRunning: (running) => set({ running }),
  patchRunning: (token, patch) =>
    set((state) =>
      state.running?.token === token ? { running: { ...state.running, ...patch } } : state,
    ),
  setLast: (id) => {
    try {
      localStorage.setItem(LAST_KEY, id);
    } catch {
      // Sin almacenamiento local, "Ejecutar el último" vale solo hasta que se recargue.
    }
    set({ lastId: id });
  },
}));

// ── Avisos (toasts) ─────────────────────────────────────────────────────────────

let nextToast = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function dismissToast(id: number): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
  usePlugins.setState((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
}

/** Muestra un aviso abajo en el centro del lienzo; se va solo a los `timeout` ms (3 s). */
export function pushToast(
  text: string,
  options: { error?: boolean; timeout?: number } = {},
): number {
  const id = nextToast++;
  const timeout =
    typeof options.timeout === 'number' && Number.isFinite(options.timeout) && options.timeout > 0
      ? options.timeout
      : DEFAULT_TOAST_MS;
  usePlugins.setState((state) => {
    const toasts = [...state.toasts, { id, text, error: options.error === true }];
    // Si se acumulan, se descartan los más viejos.
    for (const old of toasts.splice(0, Math.max(0, toasts.length - MAX_TOASTS))) {
      clearTimeout(timers.get(old.id));
      timers.delete(old.id);
    }
    return { toasts };
  });
  timers.set(
    id,
    setTimeout(() => dismissToast(id), timeout),
  );
  return id;
}
