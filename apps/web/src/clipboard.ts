import {
  type ClipboardPayload,
  clipboardBounds,
  copyNodes,
  deleteNodes,
  type NodeId,
  parseClipboard,
  pasteNodes,
  rectsIntersect,
  type Session,
} from '@oblik/core';
import { useEffect } from 'react';
import type { CanvasController } from './canvas/controller';
import { shouldIgnoreShortcut } from './shortcuts';

/** Tipo propio en el portapapeles; además va el mismo JSON como texto. */
export const CLIPBOARD_MIME = 'application/x-oblik+json';

/**
 * Lo último copiado en esta pestaña. Respaldo para cuando el navegador no entrega los
 * eventos del portapapeles (por ejemplo, en pruebas automatizadas).
 */
let memory: string | undefined;

/** Dónde pegar: dentro del marco seleccionado, o en la página. */
export function pasteParent(session: Session): NodeId {
  const [only, ...rest] = session.selection;
  if (only !== undefined && rest.length === 0 && session.doc.typeOf(only) === 'frame') return only;
  return session.currentPage;
}

/**
 * Pega en el mismo lugar si ese lugar se ve; si no, centrado en la vista.
 */
export function pastePayload(
  session: Session,
  payload: ClipboardPayload,
  view: { x: number; y: number; width: number; height: number } | undefined,
): NodeId[] {
  const bounds = clipboardBounds(payload);
  let offset = { x: 0, y: 0 };
  if (bounds && view && !rectsIntersect(bounds, view)) {
    offset = {
      x: Math.round(view.x + view.width / 2 - (bounds.x + bounds.width / 2)),
      y: Math.round(view.y + view.height / 2 - (bounds.y + bounds.height / 2)),
    };
  }
  return session.execute(pasteNodes, { payload, parent: pasteParent(session), offset });
}

function readPayload(text: string | undefined): ClipboardPayload | undefined {
  if (!text) return undefined;
  try {
    return parseClipboard(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/**
 * Copiar, cortar y pegar con los eventos del navegador: funcionan entre pestañas y entre
 * documentos, y no piden permisos. El contenido es un fragmento `.oblik` en JSON.
 */
export function useClipboard(
  session: Session | undefined,
  controller: () => CanvasController | undefined,
): void {
  useEffect(() => {
    if (!session) return;
    let pending: 'paste' | 'cut' | undefined;

    /** Si hay texto seleccionado o un campo enfocado, el portapapeles es de ellos. */
    const textContext = () =>
      shouldIgnoreShortcut(document.activeElement) ||
      (window.getSelection()?.toString() ?? '') !== '';
    const busy = () => session.gestureActive || controller()?.interaction.busy === true;

    const copySelection = (): string | undefined => {
      const payload = copyNodes(session.doc, session.selection);
      if (!payload) return undefined;
      memory = JSON.stringify(payload);
      return memory;
    };
    const paste = (payload: ClipboardPayload) => {
      if (!busy()) pastePayload(session, payload, controller()?.view);
    };
    const cut = () => {
      if (copySelection() && !busy()) session.execute(deleteNodes, undefined);
    };

    function write(event: ClipboardEvent): boolean {
      if (textContext()) return false;
      const json = copySelection();
      if (!json || !event.clipboardData) return false;
      event.clipboardData.setData('text/plain', json);
      try {
        event.clipboardData.setData(CLIPBOARD_MIME, json);
      } catch {
        // Algunos navegadores solo aceptan tipos conocidos: alcanza con el texto.
      }
      event.preventDefault();
      return true;
    }

    function onCopy(event: ClipboardEvent) {
      write(event);
    }

    function onCut(event: ClipboardEvent) {
      pending = undefined;
      if (write(event) && !busy()) session?.execute(deleteNodes, undefined);
    }

    function onPaste(event: ClipboardEvent) {
      if (textContext()) {
        pending = undefined;
        return;
      }
      const data = event.clipboardData;
      const text = data?.getData(CLIPBOARD_MIME) || data?.getData('text/plain') || '';
      // Un evento sin datos (algunos navegadores automatizados) deja actuar al respaldo;
      // si trae otra cosa que no es de Oblik, se ignora.
      if (text === '') return;
      pending = undefined;
      const payload = readPayload(text);
      if (!payload) return;
      event.preventDefault();
      paste(payload);
    }

    /**
     * Respaldo: si después de Ctrl/⌘+V o +X el navegador no mandó el evento, se usa lo
     * copiado en esta pestaña.
     */
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || textContext()) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'c') copySelection();
      if (key !== 'v' && key !== 'x') return;
      pending = key === 'v' ? 'paste' : 'cut';
      setTimeout(() => {
        const action = pending;
        pending = undefined;
        if (action === 'paste') {
          const payload = readPayload(memory);
          if (payload) paste(payload);
        } else if (action === 'cut') {
          cut();
        }
      }, 0);
    }

    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [session, controller]);
}
