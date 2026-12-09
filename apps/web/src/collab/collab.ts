import type { Session } from '@oblicua-canvas/core';
import type { RemoteConnection, RemoteStatus } from '@oblicua-canvas/sync';
import { create } from 'zustand';
import { useDevMode } from '../devmode/devmode';
import { useToolStore } from '../tools';
import { startPresence } from './presence';

/**
 * URL del servidor de sync (H19). Se fija al compilar con `VITE_OBLICUA_SYNC_URL`; sin ella, el
 * servidor de desarrollo local (`pnpm --filter @oblicua-canvas/sync-server start`).
 */
export const SYNC_URL: string = import.meta.env.VITE_OBLICUA_SYNC_URL || 'ws://localhost:8787';

interface CollabState {
  /** Conexión del documento abierto con su sala, si está compartido. */
  remote: RemoteConnection | undefined;
  status: RemoteStatus | undefined;
  /** El documento se abrió con un enlace de solo lectura. */
  readOnly: boolean;
  shareOpen: boolean;
  setShareOpen: (open: boolean) => void;
}

export const useCollabStore = create<CollabState>((set) => ({
  remote: undefined,
  status: undefined,
  readOnly: false,
  shareOpen: false,
  setShareOpen: (open) => set({ shareOpen: open }),
}));

let stopStatus: (() => void) | undefined;
let trackedSession: Session | undefined;

/**
 * Solo lectura del editor: con un enlace para ver (permiso de la sala) o en el modo
 * desarrollador (H22). La sesión no aplica cambios y quedan solo Mover, Mano y Comentar.
 */
function applyReadOnly(): void {
  const readOnly = useCollabStore.getState().readOnly || useDevMode.getState().active;
  useToolStore.getState().setReadOnly(readOnly);
  trackedSession?.setReadOnly(readOnly);
}

useDevMode.subscribe(applyReadOnly);

/** Sigue la conexión del documento abierto (o ninguna, al cerrarlo), con su presencia. */
export function trackRemote(remote: RemoteConnection | undefined, session?: Session): void {
  void startPresence(remote, session).catch((error: unknown) => {
    console.error('Oblicua Canvas: no se pudo empezar la presencia', error);
  });
  stopStatus?.();
  stopStatus = undefined;
  trackedSession = session;
  const readOnly = remote?.permission === 'read';
  useCollabStore.setState({ remote, status: remote?.status(), readOnly });
  applyReadOnly();
  if (!remote) return;
  stopStatus = remote.onStatus((status) => {
    if (useCollabStore.getState().remote === remote) useCollabStore.setState({ status });
  });
}
