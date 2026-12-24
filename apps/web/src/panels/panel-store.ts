import type { NodeId } from '@oblicua-canvas/core';
import { create } from 'zustand';
import type { SpacingField } from '../interaction/spacing';

interface PanelState {
  /** Capa o página que se está renombrando en el panel. */
  renaming: NodeId | undefined;
  setRenaming: (id: NodeId | undefined) => void;
  /** Espacio del auto-layout que se quiere escribir (un clic en su manija del lienzo). */
  spacing: SpacingField | undefined;
  setSpacing: (field: SpacingField | undefined) => void;
}

/** Estado de los paneles que no es parte del documento. */
export const usePanelStore = create<PanelState>((set) => ({
  renaming: undefined,
  setRenaming: (renaming) => set({ renaming }),
  spacing: undefined,
  setSpacing: (spacing) => set({ spacing }),
}));
