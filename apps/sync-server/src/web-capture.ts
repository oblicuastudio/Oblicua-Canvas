/**
 * Captura de páginas web en Node (H37, ADR 0053): el Chromium de Playwright y el DNS del
 * sistema. La lógica está en `web-capture-core.ts`, compartida con Cloudflare.
 */
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import { checkUrl as checkUrlWith, createCaptureCore, type Resolver } from './web-capture-core.ts';
import { type WebCapture, WebCaptureError } from './web-capture-types.ts';

export { isPrivateAddress, type Resolver } from './web-capture-core.ts';

const EXTRACTOR = readFileSync(join(import.meta.dirname, 'web-extract.js'), 'utf8');

const resolveHost: Resolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address);

/** Valida la dirección (ver `web-capture-core.ts`), con el DNS del sistema por defecto. */
export function checkUrl(
  raw: string,
  allowPrivate: boolean,
  resolver: Resolver = resolveHost,
): Promise<URL> {
  return checkUrlWith(raw, allowPrivate, resolver);
}

export interface WebCaptureOptions {
  /** Permitir redes privadas y la propia máquina (solo en desarrollo). */
  allowPrivate: boolean;
  /** Abre el navegador; por defecto, el Chromium de Playwright. */
  launch?: () => Promise<Browser>;
  resolver?: Resolver;
}

export async function launchChromium(): Promise<Browser> {
  let chromium: typeof import('playwright-core').chromium;
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    throw new WebCaptureError(501, 'Este servidor no tiene el navegador para importar páginas');
  }
  try {
    return await chromium.launch();
  } catch {
    throw new WebCaptureError(
      501,
      'Falta Chromium en el servidor: instalalo con «npx playwright install chromium»',
    );
  }
}

/** Crea la captura. Atiende una página por vez: cada una abre su propio navegador. */
export function createWebCapture(options: WebCaptureOptions): WebCapture {
  return createCaptureCore({
    allowPrivate: options.allowPrivate,
    launch: options.launch ?? launchChromium,
    resolver: options.resolver ?? resolveHost,
    extractor: EXTRACTOR,
  });
}
