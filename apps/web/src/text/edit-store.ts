import type { NodeId } from '@oblicua-canvas/core';
import type { TextStyleOverride } from '@oblicua-canvas/format';
import { create } from 'zustand';

/** Texto que se está editando en el lienzo y su selección (estado de la interfaz). */
export interface TextEditing {
  readonly id: NodeId;
  readonly start: number;
  readonly end: number;
  /** Estilo elegido con el cursor quieto: lo toma lo que se escriba a continuación. */
  readonly typingStyle: TextStyleOverride;
}

interface TextEditState {
  editing: TextEditing | undefined;
  /** Aplica un estilo a lo seleccionado (o al cursor). Lo conecta el editor activo. */
  applyStyle: ((patch: TextStyleOverride) => Promise<void>) | undefined;
  set: (editing: TextEditing | undefined) => void;
  setApply: (apply: ((patch: TextStyleOverride) => Promise<void>) | undefined) => void;
}

export const useTextEditStore = create<TextEditState>((set) => ({
  editing: undefined,
  applyStyle: undefined,
  set: (editing) => set({ editing }),
  setApply: (applyStyle) => set({ applyStyle }),
}));
