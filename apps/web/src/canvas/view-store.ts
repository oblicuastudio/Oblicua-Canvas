import type { RenderBackend } from '@oblik/renderer';
import { create } from 'zustand';
import type { CanvasController } from './controller';

interface ViewState {
  /** Zoom de la página actual (1 = 100 %). */
  zoom: number;
  /** Backend de render en uso, cuando el lienzo ya está listo. */
  backend: RenderBackend | undefined;
  /** Controlador del lienzo, cuando está listo (lo usan los atajos y el portapapeles). */
  controller: CanvasController | undefined;
  /** Diálogo "Atajos de teclado" abierto. */
  helpOpen: boolean;
  setZoom: (zoom: number) => void;
  setBackend: (backend: RenderBackend | undefined) => void;
  setController: (controller: CanvasController | undefined) => void;
  setHelpOpen: (open: boolean) => void;
}

/** Estado de la vista que muestra la interfaz (barra de estado). No es parte del documento. */
export const useViewStore = create<ViewState>((set) => ({
  zoom: 1,
  backend: undefined,
  controller: undefined,
  helpOpen: false,
  setZoom: (zoom) => set({ zoom }),
  setBackend: (backend) => set({ backend }),
  setController: (controller) => set({ controller }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
}));
