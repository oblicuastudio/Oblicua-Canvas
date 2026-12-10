import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpHandler } from './http.ts';
import { checkUrl, createWebCapture, isPrivateAddress } from './web-capture.ts';
import { WebCaptureError, type WebCaptureResult } from './web-capture-types.ts';

describe('direcciones', () => {
  it('reconoce las redes privadas, la propia máquina y las reservadas', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.0.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:10.0.0.1',
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '76.76.21.21', '2606:4700::1111', '::ffff:1.1.1.1']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it('solo acepta http y https públicos, sin usuario', async () => {
    const resolver = async (host: string) => (host === 'interna.test' ? ['10.0.0.5'] : ['8.8.8.8']);
    await expect(checkUrl('https://ejemplo.test/a', false, resolver)).resolves.toBeInstanceOf(URL);
    await expect(checkUrl('ftp://ejemplo.test', false, resolver)).rejects.toThrow(WebCaptureError);
    await expect(checkUrl('https://ana:clave@ejemplo.test', false, resolver)).rejects.toThrow(
      'usuario',
    );
    await expect(checkUrl('https://interna.test', false, resolver)).rejects.toThrow(
      'redes privadas',
    );
    await expect(checkUrl('http://127.0.0.1:5173', false, resolver)).rejects.toThrow(
      'redes privadas',
    );
    await expect(checkUrl('http://[::1]/', false, resolver)).rejects.toThrow('redes privadas');
    // En desarrollo se permite la propia máquina.
    await expect(checkUrl('http://localhost:5173/', true, resolver)).resolves.toBeInstanceOf(URL);
    await expect(checkUrl('no es una url', true, resolver)).rejects.toThrow('no es válida');
  });
});

describe('POST /api/web/capturar', () => {
  const post = (handler: ReturnType<typeof createHttpHandler>, body: unknown) =>
    handler(
      new Request('http://servidor.test/api/web/capturar', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
      }),
    );

  it('responde 501 si el servidor no captura (Cloudflare) y 400 si faltan datos', async () => {
    const plain = createHttpHandler({ secret: 'x'.repeat(32) });
    expect((await post(plain, { url: 'https://a.test', width: 1440 }))?.status).toBe(501);
    const capturing = createHttpHandler({
      secret: 'x'.repeat(32),
      webCapture: async () => {
        throw new WebCaptureError(400, 'La dirección no es válida');
      },
    });
    expect((await post(capturing, { url: 'https://a.test' }))?.status).toBe(400);
    const response = await post(capturing, { url: 'x', width: 1440 });
    expect(response?.status).toBe(400);
    expect(await response?.json()).toEqual({ error: 'La dirección no es válida' });
  });

  it('devuelve lo capturado', async () => {
    const result: WebCaptureResult = {
      url: 'https://a.test/',
      title: 'A',
      width: 1440,
      height: 900,
      background: { r: 1, g: 1, b: 1, a: 1 },
      nodes: [],
      images: [],
    };
    const handler = createHttpHandler({ secret: 'x'.repeat(32), webCapture: async () => result });
    const response = await post(handler, { url: 'https://a.test', width: 1440 });
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual(result);
  });
});

/** Integración con Chromium de verdad (el de Playwright, que ya usan los tests E2E). */
describe('captura con Chromium', () => {
  let site: Server;
  let base = '';
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYAAAsAgFzF0w2SAAAAABJRU5ErkJggg==',
    'base64',
  );

  beforeAll(async () => {
    site = createServer((req, res) => {
      if (req.url === '/punto.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' }).end(PNG);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html><body style="margin:0;background:#101014;font-family:sans-serif">
  <section style="padding:40px">
    <h1 style="color:#fff;font-size:48px;margin:0">Hola mundo</h1>
    <a href="#" style="display:inline-block;margin-top:24px;padding:12px 20px;border-radius:999px;
      background:linear-gradient(90deg,#f0e1ff,#c084fc);color:#170d24">Empezar</a>
    <img src="/punto.png" alt="Punto" style="display:block;width:40px;height:40px;margin-top:20px">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2">
      <path d="M5 12h14M12 5l7 7-7 7"/>
    </svg>
  </section>
</body></html>`);
    });
    await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => site.close(() => resolve())));

  it('extrae textos, cajas con degradado, imágenes y vectores', async () => {
    const capture = createWebCapture({ allowPrivate: true });
    let result: WebCaptureResult;
    try {
      result = await capture({ url: `${base}/`, width: 800 });
    } catch (error) {
      // Sin Chromium instalado (por ejemplo, una máquina sin los navegadores de Playwright).
      if (error instanceof WebCaptureError && error.status === 501) return;
      throw error;
    }
    const all: Record<string, unknown>[] = [];
    const visit = (node: Record<string, unknown>) => {
      all.push(node);
      for (const child of (node.children as Record<string, unknown>[] | undefined) ?? []) {
        visit(child);
      }
    };
    for (const node of result.nodes as Record<string, unknown>[]) visit(node);
    const texts = all.filter((node) => node.k === 'text').map((node) => node.lines);
    expect(texts).toContainEqual(['Hola mundo']);
    expect(texts).toContainEqual(['Empezar']);
    const link = all.find((node) => node.k === 'box' && node.name === 'Enlace Empezar');
    expect(((link?.fills ?? []) as { type: string }[])[0]?.type).toBe('linear-gradient');
    const image = all.find((node) => node.k === 'image');
    expect(image?.source).toEqual({ index: 0 });
    expect(result.images[0]?.mime).toBe('image/png');
    expect(all.some((node) => node.k === 'vector')).toBe(true);
    expect(result.width).toBe(800);
  }, 120_000);

  it('fuera de desarrollo no abre la propia máquina', async () => {
    const capture = createWebCapture({ allowPrivate: false });
    await expect(capture({ url: `${base}/`, width: 800 })).rejects.toThrow('redes privadas');
  });
});
