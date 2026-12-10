import { create } from 'zustand';

/** Estado del panel Buscar y reemplazar (H36, ADR 0052). Por pestaña, no va al documento. */
interface FindState {
  open: boolean;
  /** Cambia en cada Ctrl/⌘+F, para volver a enfocar y seleccionar la búsqueda. */
  focusToken: number;
  query: string;
  replacement: string;
  matchCase: boolean;
  wholeWord: boolean;
  /** Buscar en todas las páginas (si no, solo en la actual). */
  allPages: boolean;
  showReplace: boolean;
  /** Coincidencia actual, dentro de la lista de resultados (-1: ninguna todavía). */
  index: number;
  show: () => void;
  close: () => void;
  set: (patch: Partial<Omit<FindState, 'show' | 'close' | 'set'>>) => void;
}

export const useFindStore = create<FindState>((set) => ({
  open: false,
  focusToken: 0,
  query: '',
  replacement: '',
  matchCase: false,
  wholeWord: false,
  allPages: false,
  showReplace: false,
  index: -1,
  show: () => set((state) => ({ open: true, focusToken: state.focusToken + 1 })),
  close: () => set({ open: false }),
  set: (patch) => set(patch),
}));
