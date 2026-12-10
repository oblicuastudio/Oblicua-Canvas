import type { NodeId } from '@oblicua-canvas/core';
import { create } from 'zustand';

/** Dónde se abrió el menú contextual y qué había debajo (H34, ADR 0050). */
export interface ContextMenuRequest {
  /** Posición en la ventana, para ubicar el menú. */
  clientX: number;
  clientY: number;
  /** Punto de la página: "Pegar aquí" pega ahí. `undefined` desde el panel de capas. */
  point: { x: number; y: number } | undefined;
  /** Capas bajo el puntero, de arriba hacia abajo (submenú "Seleccionar capa"). */
  hits: readonly NodeId[];
}

interface ContextMenuState {
  request: ContextMenuRequest | undefined;
  show: (request: ContextMenuRequest) => void;
  close: () => void;
}

export const useContextMenu = create<ContextMenuState>((set) => ({
  request: undefined,
  show: (request) => set({ request }),
  close: () => set({ request: undefined }),
}));
