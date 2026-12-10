import { msg } from '@lingui/core/macro';
import { type NodeId, pasteNodes, type Session } from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import { captureToPayload, type ResolvedImage, type WebCapture } from '@oblicua-canvas/import-web';
import { create } from 'zustand';
import { accessToken, useAccount } from '../account/auth';
import { SYNC_URL } from '../collab/collab';
import { assetStore, fromBase64 } from '../images/assets';

/**
 * Importar una página web (H37, ADR 0053): el servidor de Oblicua Canvas la abre en Chromium y
 * devuelve su estructura; acá se guardan las imágenes y se pega como un marco nuevo.
 */

/** Anchos de la ventana con la que se abre la página, como los de Figma. */
export const IMPORT_WIDTHS = { desktop: 1440, tablet: 768, mobile: 390 } as const;
export type ImportWidth = keyof typeof IMPORT_WIDTHS;

interface WebImportState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useWebImport = create<WebImportState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export class WebImportError extends Error {
  override readonly name = 'WebImportError';
}

/** Dirección del servidor para capturar, a partir de la del servidor de sync. */
export function captureUrl(sync = SYNC_URL): string {
  const url = new URL(sync);
  if (url.protocol === 'ws:') url.protocol = 'http:';
  else if (url.protocol === 'wss:') url.protocol = 'https:';
  url.search = '';
  url.hash = '';
  return `${url.toString().replace(/\/$/, '')}/api/web/capturar`;
}

/**
 * Completa la dirección como la escribe la gente: "oblicua.ai" → "https://oblicua.ai", y la
 * propia máquina por http ("localhost:5173" → "http://localhost:5173").
 */
export function normalizeAddress(raw: string): string {
  const text = raw.trim();
  if (text === '' || /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text;
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i.test(text);
  return `${local ? 'http' : 'https'}://${text}`;
}

async function imageDimensions(bytes: Uint8Array, mime: string) {
  const bitmap = await createImageBitmap(
    new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }),
  );
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

/** Guarda las imágenes de la captura como assets; las que no se pueden leer, se omiten. */
async function storeImages(capture: WebCapture): Promise<Map<number, ResolvedImage>> {
  const resolved = new Map<number, ResolvedImage>();
  await Promise.all(
    capture.images.map(async (image, index) => {
      try {
        const bytes = fromBase64(image.data);
        const size = await imageDimensions(bytes, image.mime);
        if (size.width <= 0 || size.height <= 0) return;
        const key = await assetStore.put(bytes, image.mime);
        resolved.set(index, { key, ...size });
      } catch {
        // Un formato que este navegador no sabe leer: la capa queda sin esa imagen.
      }
    }),
  );
  return resolved;
}

/** Dónde poner lo importado: a la derecha de lo que ya hay en la página, alineado arriba. */
function placement(session: Session): { x: number; y: number } {
  let right: number | undefined;
  let top: number | undefined;
  for (const id of session.doc.childrenOf(session.currentPage)) {
    const box = session.doc.worldBounds(id);
    if (!box) continue;
    right = Math.max(right ?? Number.NEGATIVE_INFINITY, box.x + box.width);
    top = Math.min(top ?? Number.POSITIVE_INFINITY, box.y);
  }
  return right === undefined ? { x: 0, y: 0 } : { x: Math.round(right + 200), y: top ?? 0 };
}

/** Captura la página y la pega como un marco (un paso del historial). Devuelve el marco. */
export async function importWebPage(
  session: Session,
  address: string,
  width: number,
  signal?: AbortSignal,
): Promise<NodeId | undefined> {
  const url = normalizeAddress(address);
  // En lo publicado, importar pide la cuenta (el navegador de Cloudflare tiene un cupo diario).
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(captureUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ url, width }),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new WebImportError(i18n._(msg`No se pudo conectar con el servidor de Oblicua Canvas`));
  }
  if (!response.ok) {
    if (response.status === 401) useAccount.getState().setDialogOpen(true);
    const body = (await response.json().catch(() => ({}))) as { error?: unknown };
    throw new WebImportError(
      typeof body.error === 'string' ? body.error : i18n._(msg`No se pudo importar la página`),
    );
  }
  const capture = (await response.json()) as WebCapture;
  const images = await storeImages(capture);
  if (signal?.aborted) return undefined;
  const payload = captureToPayload(capture, images);
  const [frame] = session.execute(pasteNodes, { payload, offset: placement(session) });
  return frame;
}
