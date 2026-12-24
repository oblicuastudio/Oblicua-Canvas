import type { RenderBackend } from '@oblicua-canvas/renderer';
import type { Camera, Viewport } from '@oblicua-canvas/renderer/camera';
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
  /** Acciones rápidas abiertas (Ctrl/⌘+/ o Ctrl/⌘+P). */
  paletteOpen: boolean;
  /** Diálogo "Variables locales" abierto. */
  variablesOpen: boolean;
  /** Reglas visibles (Mayús+R). */
  rulers: boolean;
  /** Modo contornos (Ctrl/⌘+Y), H35. */
  outlines: boolean;
  /** Vista previa de píxeles: el documento a 1x, ampliado sin suavizar. */
  pixelPreview: boolean;
  /** Grilla de píxeles desde 800 % (Mayús+'). */
  pixelGrid: boolean;
  /** Guías de los marcos (Mayús+G), ADR 0092. */
  layoutGuides: boolean;
  /** Cámara y tamaño de la vista, para dibujar las reglas. */
  camera: Camera;
  viewport: Viewport;
  setView: (camera: Camera, viewport: Viewport) => void;
  setZoom: (zoom: number) => void;
  setBackend: (backend: RenderBackend | undefined) => void;
  setController: (controller: CanvasController | undefined) => void;
  setHelpOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setVariablesOpen: (open: boolean) => void;
  toggleRulers: () => void;
  toggleOutlines: () => void;
  togglePixelPreview: () => void;
  togglePixelGrid: () => void;
  toggleLayoutGuides: () => void;
}

/** Estado de la vista que muestra la interfaz (barra de estado). No es parte del documento. */
export const useViewStore = create<ViewState>((set) => ({
  zoom: 1,
  backend: undefined,
  controller: undefined,
  helpOpen: false,
  paletteOpen: false,
  variablesOpen: false,
  rulers: false,
  outlines: false,
  pixelPreview: false,
  pixelGrid: false,
  layoutGuides: true,
  camera: { x: 0, y: 0, zoom: 1 },
  viewport: { width: 0, height: 0 },
  setView: (camera, viewport) => set({ camera, viewport }),
  setZoom: (zoom) => set({ zoom }),
  setBackend: (backend) => set({ backend }),
  setController: (controller) => set({ controller }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setVariablesOpen: (variablesOpen) => set({ variablesOpen }),
  toggleRulers: () => set((state) => ({ rulers: !state.rulers })),
  toggleOutlines: () => set((state) => ({ outlines: !state.outlines })),
  togglePixelPreview: () => set((state) => ({ pixelPreview: !state.pixelPreview })),
  togglePixelGrid: () => set((state) => ({ pixelGrid: !state.pixelGrid })),
  toggleLayoutGuides: () => set((state) => ({ layoutGuides: !state.layoutGuides })),
}));
