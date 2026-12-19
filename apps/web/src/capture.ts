import type { NodeId } from '@oblicua-canvas/core';
import { useViewStore } from './canvas/view-store';
import { currentDocument } from './document';

/**
 * Capturas para los agentes (MCP M4, ADR 0085). El servidor abre el editor en un navegador con
 * `?captura` y un enlace de solo ver, y pide la imagen de una capa o de una página. Es el mismo
 * motor del lienzo, así la captura sale igual que lo que se ve.
 */
export const capturing =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('captura');

export interface CaptureAnswer {
  /** PNG en base64. */
  readonly data?: string;
  readonly error?: 'no-existe' | 'vacia' | 'no-abre';
}

/** Lado máximo de la imagen: de ahí en más, el agente no ve más detalle. */
const MAX_SIDE = 1568;
const MAX_SCALE = 2;
/** Las imágenes y las fuentes llegan después: se espera a que dos capturas seguidas sean iguales. */
const STEP_MS = 500;
const MAX_STEPS = 16;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function capture(id: NodeId): Promise<CaptureAnswer> {
  for (let i = 0; i < 60 && !(currentDocument() && useViewStore.getState().controller); i++) {
    await wait(250);
  }
  const session = currentDocument()?.session;
  if (!session || !useViewStore.getState().controller) return { error: 'no-abre' };
  if (!session.doc.has(id)) return { error: 'no-existe' };
  const page = session.doc.pageOf(id) ?? id;
  if (session.currentPage !== page) session.setCurrentPage(page);

  let previous: string | undefined;
  for (let step = 0; step < MAX_STEPS; step++) {
    await wait(STEP_MS);
    const png = useViewStore.getState().controller?.capture(id, MAX_SIDE, MAX_SCALE);
    if (!png) return { error: 'vacia' };
    const data = toBase64(png);
    if (step > 1 && data === previous) return { data };
    previous = data;
  }
  return previous ? { data: previous } : { error: 'vacia' };
}

/** Deja la función a mano del navegador del servidor (solo con `?captura`). */
export function exposeCapture(): void {
  if (!capturing) return;
  (window as { oblicuaCapture?: typeof capture }).oblicuaCapture = capture;
}
