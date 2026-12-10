/**
 * Captura de páginas web para importarlas como capas (H37, ADR 0053): la parte común a Node
 * (`web-capture.ts`, con el Chromium de Playwright) y a Cloudflare (`web-capture-worker.ts`,
 * con el navegador de Cloudflare). Abre la página, espera a que cargue todo, corre el extractor
 * (`web-extract.js`) adentro y baja las imágenes. Sin APIs de Node.
 *
 * Seguridad: el servidor abre direcciones que manda cualquiera. Fuera de desarrollo, ni la
 * página ni sus recursos pueden apuntar a redes privadas o a la propia máquina (se revisa cada
 * pedido, también los que hace la página, y cada redirección de las imágenes), y hay topes de
 * tiempo, de alto y de bytes.
 */
import type { Browser } from 'playwright-core';
import {
  WEB_CAPTURE_WIDTH,
  type WebCapture,
  WebCaptureError,
  type WebCaptureImage,
  type WebCaptureRequest,
  type WebCaptureResult,
} from './web-capture-types.ts';

/** Recorre la página (carga lo diferido y dispara las animaciones de entrada) y frena los videos. */
const SCROLL = `(async () => {
  const height = Math.min(document.documentElement.scrollHeight, MAX_HEIGHT);
  for (let y = 0; y < height; y += 400) {
    window.scrollTo(0, y);
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
  window.scrollTo(0, 0);
  for (const video of document.querySelectorAll('video')) {
    try {
      video.pause();
      video.currentTime = Math.min(1, (video.duration || 2) / 2);
    } catch {}
  }
  await new Promise((resolve) => setTimeout(resolve, 900));
})()`;

/** Alto de la ventana: la página se recorre entera, esto es solo el primer vistazo. */
const VIEWPORT_HEIGHT = 900;
const NAVIGATION_TIMEOUT_MS = 45_000;
const TOTAL_TIMEOUT_MS = 120_000;
const MAX_PAGE_HEIGHT = 40_000;
const MAX_IMAGES = 400;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 60 * 1024 * 1024;

// ── Direcciones ─────────────────────────────────────────────────────────────────

function ipv4Private(ip: string): boolean {
  const [a = 0, b = 0] = ip.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** 4 o 6 si el texto es una dirección IP, 0 si no (como `isIP` de Node). */
export function ipVersion(text: string): 0 | 4 | 6 {
  if (/^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(text))
    return 4;
  if (text.includes(':') && /^[0-9a-f:.]+$/i.test(text)) {
    try {
      new URL(`http://[${text}]/`);
      return 6;
    } catch {
      return 0;
    }
  }
  return 0;
}

/** Loopback, redes privadas, enlace local, multicast y reservadas (IPv4 e IPv6). */
export function isPrivateAddress(ip: string): boolean {
  const version = ipVersion(ip);
  if (version === 4) return ipv4Private(ip);
  if (version !== 6) return true;
  const lower = ip.toLowerCase();
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Private(mapped[1] as string);
  return (
    lower === '::' ||
    lower === '::1' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb') ||
    lower.startsWith('ff')
  );
}

export type Resolver = (host: string) => Promise<readonly string[]>;

/** Valida la dirección: http o https, sin usuario ni clave, y (si no se permite) sin redes privadas. */
export async function checkUrl(
  raw: string,
  allowPrivate: boolean,
  resolver: Resolver,
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebCaptureError(400, 'La dirección no es válida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new WebCaptureError(400, 'Solo se pueden importar páginas http o https');
  }
  if (url.username || url.password) {
    throw new WebCaptureError(400, 'La dirección no puede llevar usuario ni contraseña');
  }
  if (allowPrivate) return url;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses: readonly string[];
  try {
    addresses = ipVersion(host) ? [host] : await resolver(host);
  } catch {
    throw new WebCaptureError(400, `No se encontró ${host}`);
  }
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new WebCaptureError(400, 'No se pueden importar páginas de redes privadas');
  }
  return url;
}

// ── Captura ─────────────────────────────────────────────────────────────────────

export interface WebCaptureCoreOptions {
  /** Permitir redes privadas y la propia máquina (solo en desarrollo). */
  allowPrivate: boolean;
  /** Abre un navegador nuevo (Chromium de Playwright o el de Cloudflare). */
  launch: () => Promise<Browser>;
  resolver: Resolver;
  /** Código del extractor (`web-extract.js`), que define `extractPage()`. */
  extractor: string;
  /** Pedidos de las imágenes (se inyecta en las pruebas). */
  fetch?: typeof fetch;
}

interface ImageRef {
  kind?: string;
  value?: string;
  index?: number;
}

/** Recorre el árbol y junta las fuentes de imagen (de capas y de fondos con `url()`). */
function imageRefs(nodes: unknown[]): ImageRef[] {
  const refs: ImageRef[] = [];
  const visit = (node: Record<string, unknown>) => {
    if (node.source && typeof node.source === 'object') refs.push(node.source as ImageRef);
    for (const fill of (node.fills as Record<string, unknown>[] | undefined) ?? []) {
      if (fill.type === 'image-url') refs.push(fill as ImageRef);
    }
    for (const child of (node.children as Record<string, unknown>[] | undefined) ?? []) {
      visit(child);
    }
  };
  for (const node of nodes) visit(node as Record<string, unknown>);
  return refs;
}

async function collectImages(
  nodes: unknown[],
  pageUrl: string,
  options: WebCaptureCoreOptions,
): Promise<WebCaptureImage[]> {
  const images: WebCaptureImage[] = [];
  const byKey = new Map<string, number | undefined>();
  let total = 0;
  for (const ref of imageRefs(nodes)) {
    const raw = ref.kind === 'data' ? ref.value : ((ref as { url?: string }).url ?? ref.value);
    delete ref.kind;
    delete ref.value;
    delete (ref as { url?: string }).url;
    if (!raw) continue;
    let index = byKey.get(raw);
    if (!byKey.has(raw)) {
      index = undefined;
      if (images.length < MAX_IMAGES) {
        const image = await fetchImage(raw, pageUrl, options);
        if (image && total + image.data.length <= MAX_TOTAL_IMAGE_BYTES * 1.37) {
          total += image.data.length;
          images.push(image);
          index = images.length - 1;
        }
      }
      byKey.set(raw, index);
    }
    if (index !== undefined) ref.index = index;
  }
  return images;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function fetchImage(
  raw: string,
  pageUrl: string,
  options: WebCaptureCoreOptions,
): Promise<WebCaptureImage | undefined> {
  const data = raw.match(/^data:([^;,]+)(;base64)?,(.*)$/s);
  if (data) {
    const mime = data[1] as string;
    if (!mime.startsWith('image/')) return undefined;
    try {
      const payload = data[2]
        ? (data[3] as string).replace(/\s/g, '')
        : bytesToBase64(new TextEncoder().encode(decodeURIComponent(data[3] as string)));
      if (payload.length * 0.75 > MAX_IMAGE_BYTES) return undefined;
      return { mime, data: payload };
    } catch {
      return undefined;
    }
  }
  const fetchImpl = options.fetch ?? fetch;
  try {
    let target = new URL(raw, pageUrl).href;
    // Las redirecciones se siguen a mano, revisando cada destino.
    for (let hop = 0; hop < 4; hop++) {
      const url = await checkUrl(target, options.allowPrivate, options.resolver);
      const response = await fetchImpl(url.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        target = new URL(location, url).href;
        continue;
      }
      if (!response.ok) return undefined;
      const mime = (response.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '';
      if (!mime.startsWith('image/') || mime === 'image/svg+xml') return undefined;
      const length = Number(response.headers.get('content-length') ?? 0);
      if (length > MAX_IMAGE_BYTES) return undefined;
      const body = new Uint8Array(await response.arrayBuffer());
      if (body.length === 0 || body.length > MAX_IMAGE_BYTES) return undefined;
      return { mime, data: bytesToBase64(body) };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** Crea la captura. Atiende una página por vez: cada una abre su propio navegador. */
export function createCaptureCore(options: WebCaptureCoreOptions): WebCapture {
  const { launch, resolver } = options;
  let queue: Promise<unknown> = Promise.resolve();

  async function capture(request: WebCaptureRequest): Promise<WebCaptureResult> {
    const width = Math.round(request.width);
    if (!(width >= WEB_CAPTURE_WIDTH.min && width <= WEB_CAPTURE_WIDTH.max)) {
      throw new WebCaptureError(400, 'Ancho fuera de rango');
    }
    const url = await checkUrl(request.url, options.allowPrivate, resolver);
    const browser = await launch();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const work = run(browser, url, width);
      const limit = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new WebCaptureError(504, 'La página tardó demasiado en cargar')),
          TOTAL_TIMEOUT_MS,
        );
      });
      return await Promise.race([work, limit]);
    } finally {
      if (timer) clearTimeout(timer);
      await browser.close().catch(() => undefined);
    }
  }

  async function run(browser: Browser, url: URL, width: number): Promise<WebCaptureResult> {
    const context = await browser.newContext({
      viewport: { width, height: VIEWPORT_HEIGHT },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    if (!options.allowPrivate) {
      // También los pedidos de la página: ninguno puede ir a una red privada.
      await context.route('**/*', async (route) => {
        const target = route.request().url();
        if (target.startsWith('data:') || target.startsWith('blob:')) return route.continue();
        try {
          await checkUrl(target, false, resolver);
          return route.continue();
        } catch {
          return route.abort('blockedbyclient');
        }
      });
    }
    const page = await context.newPage();
    try {
      await page.goto(url.href, { waitUntil: 'load', timeout: NAVIGATION_TIMEOUT_MS });
    } catch {
      throw new WebCaptureError(502, 'No se pudo abrir la página');
    }
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
    // Recorrer la página: carga las imágenes diferidas y dispara las animaciones de entrada.
    await page.evaluate(SCROLL.replace('MAX_HEIGHT', String(MAX_PAGE_HEIGHT)));
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
    const extracted = (await page.evaluate(
      `(async () => { ${options.extractor}\n; return extractPage(); })()`,
    )) as Omit<WebCaptureResult, 'images' | 'title'> & { nodes: unknown[] };
    const title = await page.title();
    const images = await collectImages(extracted.nodes, page.url(), options);
    return {
      url: page.url(),
      title,
      width,
      height: Math.min(extracted.height, MAX_PAGE_HEIGHT),
      background: extracted.background,
      nodes: extracted.nodes,
      images,
    };
  }

  return (request) => {
    const result = queue.then(() => capture(request));
    queue = result.catch(() => undefined);
    return result;
  };
}
