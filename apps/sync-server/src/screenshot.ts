/**
 * Capturas para los agentes (MCP M4, ADR 0085): abre el editor publicado en un navegador, con un
 * enlace de solo ver que dura minutos, y le pide la imagen de una capa. La comparten Node (el
 * Chromium de Playwright) y Cloudflare (Browser Run).
 */
import { McpToolError, type Screenshot } from '@oblicua-canvas/mcp';
import type { Browser } from 'playwright-core';
import { type AiQuota, quotaDay } from './ai-quota.ts';
import { createToken } from './tokens.ts';

export interface ScreenshotOptions {
  readonly launch: () => Promise<Browser>;
  /** Dirección del editor. */
  readonly editorUrl: string;
  readonly secret: string;
  /** Topes por día: el navegador de Cloudflare tiene un cupo, compartido con importar páginas. */
  readonly quota?: AiQuota;
  readonly now?: () => number;
}

const TOKEN_MS = 3 * 60 * 1000;
const TIMEOUT_MS = 45_000;

const ERRORS: Readonly<Record<string, string>> = {
  'no-existe': 'No hay ninguna capa ni página con ese id.',
  vacia: 'No hay nada para ver: la capa o la página está vacía u oculta.',
  'no-abre': 'El editor no pudo abrir el archivo. Probá de nuevo en un momento.',
};

export type TakeScreenshot = (roomId: string, nodeId: string) => Promise<Screenshot>;

export function createScreenshot(options: ScreenshotOptions): TakeScreenshot {
  const now = options.now ?? Date.now;

  async function capture(browser: Browser, roomId: string, nodeId: string): Promise<Screenshot> {
    const token = await createToken(options.secret, {
      roomId,
      permission: 'read',
      expiresAt: now() + TOKEN_MS,
    });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    const page = await context.newPage();
    const url = new URL(options.editorUrl);
    url.search = '?captura';
    url.hash = new URLSearchParams({ sala: roomId, token }).toString();
    await page.goto(url.href, { waitUntil: 'load', timeout: TIMEOUT_MS });
    const call = `typeof window.oblicuaCapture === 'function'
      ? window.oblicuaCapture(${JSON.stringify(nodeId)})
      : { error: 'no-abre' }`;
    const answer = (await page.evaluate(call)) as { data?: string; error?: string };
    if (!answer.data) throw new McpToolError(ERRORS[answer.error ?? ''] ?? 'La captura falló.');
    return { data: answer.data, mimeType: 'image/png' };
  }

  return async (roomId, nodeId) => {
    const { day } = quotaDay(now());
    const slot = { day, user: `sala-${roomId}`, kind: 'captura' } as const;
    const full = await options.quota?.reserve({ ...slot, neurons: 1 });
    if (full) {
      throw new McpToolError(
        full === 'persona'
          ? 'Este archivo ya usó sus capturas de hoy. Seguí con get_tree y get_nodes.'
          : 'Se terminaron las capturas de hoy. Seguí con get_tree y get_nodes.',
      );
    }
    const giveBack = () =>
      options.quota?.settle({ ...slot, reserved: 1, used: 0, refund: true }) ?? Promise.resolve();

    let browser: Browser;
    try {
      browser = await options.launch();
    } catch {
      await giveBack();
      throw new McpToolError('El navegador para capturar está ocupado. Probá en un momento.');
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        capture(browser, roomId, nodeId),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new McpToolError('La captura tardó demasiado. Probá con un marco solo.')),
            TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error) {
      if (error instanceof McpToolError) throw error;
      throw new McpToolError('No se pudo abrir el editor para capturar.');
    } finally {
      clearTimeout(timer);
      await browser.close().catch(() => undefined);
    }
  };
}
