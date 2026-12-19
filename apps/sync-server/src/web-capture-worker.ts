/**
 * Captura de páginas web en Cloudflare (ADR 0053 y 0056): el navegador de Cloudflare (Browser
 * Run, con `@cloudflare/playwright`) y DNS sobre HTTPS para revisar a dónde apunta cada
 * dirección. La lógica está en `web-capture-core.ts`, compartida con Node.
 */
import { launch } from '@cloudflare/playwright';
import type { Browser } from 'playwright-core';
import { createCaptureCore, type Resolver } from './web-capture-core.ts';
import { type WebCapture, WebCaptureError } from './web-capture-types.ts';
import EXTRACTOR from './web-extract.js';

const DOH_URL = 'https://cloudflare-dns.com/dns-query';

/** Direcciones de un nombre (A y AAAA) por DNS sobre HTTPS, siguiendo los CNAME. */
const resolveWithDoh: Resolver = async (host) => {
  const addresses: string[] = [];
  for (const type of ['A', 'AAAA']) {
    const response = await fetch(`${DOH_URL}?name=${encodeURIComponent(host)}&type=${type}`, {
      headers: { Accept: 'application/dns-json' },
    });
    if (!response.ok) throw new Error(`DNS ${response.status}`);
    const body = (await response.json()) as { Answer?: { type: number; data: string }[] };
    for (const answer of body.Answer ?? []) {
      if (answer.type === 1 || answer.type === 28) addresses.push(answer.data);
    }
  }
  return addresses;
};

/** Mientras dura la captura, cada nombre se resuelve una sola vez. */
function cachedResolver(): Resolver {
  const cache = new Map<string, Promise<readonly string[]>>();
  return (host) => {
    let found = cache.get(host);
    if (!found) {
      found = resolveWithDoh(host);
      cache.set(host, found);
    }
    return found;
  };
}

/** Abre el navegador de Cloudflare. */
export async function launchWorkerBrowser(binding: unknown): Promise<Browser> {
  return (await launch(binding as Parameters<typeof launch>[0])) as unknown as Browser;
}

/** Captura con el navegador de Cloudflare (`browser = { binding = "BROWSER" }`). */
export function createWorkerCapture(binding: unknown): WebCapture {
  return createCaptureCore({
    allowPrivate: false,
    resolver: cachedResolver(),
    extractor: EXTRACTOR,
    launch: async () => {
      try {
        return await launchWorkerBrowser(binding);
      } catch {
        throw new WebCaptureError(
          503,
          'El navegador para importar está ocupado o se terminó el cupo de hoy. Inténtalo más tarde.',
        );
      }
    },
  });
}
