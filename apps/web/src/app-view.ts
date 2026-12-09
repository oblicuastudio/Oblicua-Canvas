import { create } from 'zustand';
import { benchConfig } from './bench';
import { readRoomLink } from './collab/link';

/**
 * Qué pantalla se ve: el Inicio (archivos recientes, crear y comunidad) o el editor, como en
 * Figma. Se arranca en el editor si se abrió un enlace compartido, al medir el rendimiento, o
 * con `?editor` en la dirección (lo usan las pruebas).
 */
export type AppView = 'home' | 'editor';

function initialView(): AppView {
  if (typeof window === 'undefined') return 'editor';
  if (benchConfig || readRoomLink(window.location)) return 'editor';
  return new URLSearchParams(window.location.search).has('editor') ? 'editor' : 'home';
}

/**
 * Refleja la pantalla en la dirección (`?editor`), así recargar deja donde se estaba: en el
 * documento o en el Inicio. No toca el `#` (los enlaces compartidos viven ahí).
 */
function syncLocation(view: AppView): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const inEditor = url.searchParams.has('editor');
  if ((view === 'editor') === inEditor) return;
  if (view === 'editor') url.searchParams.set('editor', '');
  else url.searchParams.delete('editor');
  const search = url.searchParams.toString().replace(/=(?=&|$)/g, '');
  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${search ? `?${search}` : ''}${url.hash}`,
  );
}

export const useAppView = create<{ view: AppView; setView: (view: AppView) => void }>((set) => ({
  view: initialView(),
  setView: (view) => {
    syncLocation(view);
    set({ view });
  },
}));
