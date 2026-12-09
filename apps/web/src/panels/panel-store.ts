import type { NodeId } from '@oblicua-canvas/core';
import { create } from 'zustand';

interface PanelState {
  /** Capa o página que se está renombrando en el panel. */
  renaming: NodeId | undefined;
  setRenaming: (id: NodeId | undefined) => void;
}

/** Estado de los paneles que no es parte del documento. */
export const usePanelStore = create<PanelState>((set) => ({
  renaming: undefined,
  setRenaming: (renaming) => set({ renaming }),
}));
