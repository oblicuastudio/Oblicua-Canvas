import { msg } from '@lingui/core/macro';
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
} from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import { parseSvg, pasteSvg } from '@oblicua-canvas/vector';
import { useEffect } from 'react';
import type { CanvasController } from './canvas/controller';
import { isPlaceableImage, placeImageFiles } from './images/place';
import { NODE_KINDS } from './nodes';
import { shouldIgnoreShortcut } from './shortcuts';

/** Tipo propio en el portapapeles; además va el mismo JSON como texto. */
export const CLIPBOARD_MIME = 'application/x-oblicua+json';

/**
 * Lo último copiado en esta pestaña. Respaldo para cuando el navegador no entrega los
 * eventos del portapapeles (por ejemplo, en pruebas automatizadas).
 */
let memory: string | undefined;

/** Dónde pegar: dentro del marco seleccionado, o en la página. */
export function pasteParent(session: Session): NodeId {
  const [only, ...rest] = session.selection;
  if (only !== undefined && rest.length === 0) {
    const type = session.doc.typeOf(only);
    if (type === 'frame' || type === 'component' || type === 'componentSet') return only;
  }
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

/** ¿Parece un SVG? Un documento `<svg>` o un `d` que empieza con M. */
export function looksLikeSvg(text: string): boolean {
  const trimmed = text.trim();
  return /^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(trimmed) || /^[Mm]\s*[-+.\d]/.test(trimmed);
}

function readPayload(text: string | undefined): ClipboardPayload | undefined {
  if (!text) return undefined;
  try {
    return parseClipboard(JSON.parse(text));
  } catch {
    return undefined;
  }
}

// ── Desde menús (clic derecho y acciones rápidas) ─────────────────────────────

/** Copia la selección en esta pestaña y, si el navegador deja, en el portapapeles. */
export function copySelection(session: Session): boolean {
  const payload = copyNodes(session.doc, session.selection);
  if (!payload) return false;
  memory = JSON.stringify(payload);
  void navigator.clipboard?.writeText(memory).catch(() => undefined);
  return true;
}

/** Corta la selección (la copia y la borra en un paso del historial). */
export function cutSelection(session: Session): void {
  if (copySelection(session)) session.execute(deleteNodes, undefined);
}

/** Hay capas copiadas en esta pestaña para "Pegar aquí". */
export function hasCopiedNodes(): boolean {
  return readPayload(memory) !== undefined;
}

/**
 * Pega lo copiado en esta pestaña. Con `at`, centrado en ese punto de la página (el clic
 * derecho); sin `at`, como Ctrl/⌘+V: en su lugar si se ve, si no, en el centro de la vista.
 */
export function pasteCopied(
  session: Session,
  view: { x: number; y: number; width: number; height: number } | undefined,
  at?: { x: number; y: number },
): NodeId[] {
  const payload = readPayload(memory);
  if (!payload) return [];
  const bounds = clipboardBounds(payload);
  if (!at || !bounds) return pastePayload(session, payload, view);
  const offset = {
    x: Math.round(at.x - (bounds.x + bounds.width / 2)),
    y: Math.round(at.y - (bounds.y + bounds.height / 2)),
  };
  return session.execute(pasteNodes, { payload, parent: pasteParent(session), offset });
}

/**
 * Copiar, cortar y pegar con los eventos del navegador: funcionan entre pestañas y entre
 * documentos, y no piden permisos. El contenido es un fragmento `.ocanvas` en JSON.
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
      // Imágenes copiadas de otra aplicación o del explorador de archivos.
      const images = [...(data?.files ?? [])].filter(isPlaceableImage);
      const view = controller()?.view;
      if (images.length > 0 && !data?.getData(CLIPBOARD_MIME) && view && !busy()) {
        event.preventDefault();
        pending = undefined;
        void placeImageFiles(session as Session, images, {
          x: view.x + view.width / 2,
          y: view.y + view.height / 2,
        });
        return;
      }
      const text = data?.getData(CLIPBOARD_MIME) || data?.getData('text/plain') || '';
      // Un evento sin datos (algunos navegadores automatizados) deja actuar al respaldo;
      // si trae otra cosa que no es de Oblicua Canvas, se ignora.
      if (text === '') return;
      pending = undefined;
      const payload = readPayload(text);
      if (!payload) {
        // Un SVG (de otra aplicación o un `d` suelto) se pega como vectores.
        const svg = data?.getData('image/svg+xml') || text;
        if (pasteSvgText(svg)) event.preventDefault();
        return;
      }
      event.preventDefault();
      paste(payload);
    }

    /** Pega un SVG centrado en la vista. Devuelve `false` si el texto no es un SVG. */
    function pasteSvgText(text: string): boolean {
      if (!looksLikeSvg(text) || busy() || !session) return false;
      const shapes = parseSvg(text);
      const view = controller()?.view;
      if (shapes.length === 0 || !view) return false;
      session.execute(pasteSvg, {
        shapes,
        parent: pasteParent(session),
        center: { x: view.x + view.width / 2, y: view.y + view.height / 2 },
        name: i18n._(NODE_KINDS.vector?.label ?? msg`Vector`),
        groupName: 'SVG',
      });
      return true;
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
