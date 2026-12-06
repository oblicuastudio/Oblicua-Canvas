import type { RenderBackend } from '@oblik/renderer';
import { create } from 'zustand';

interface ViewState {
  /** Zoom de la página actual (1 = 100 %). */
  zoom: number;
  /** Backend de render en uso, cuando el lienzo ya está listo. */
  backend: RenderBackend | undefined;
  setZoom: (zoom: number) => void;
  setBackend: (backend: RenderBackend | undefined) => void;
}

/** Estado de la vista que muestra la interfaz (barra de estado). No es parte del documento. */
export const useViewStore = create<ViewState>((set) => ({
  zoom: 1,
  backend: undefined,
  setZoom: (zoom) => set({ zoom }),
  setBackend: (backend) => set({ backend }),
}));
