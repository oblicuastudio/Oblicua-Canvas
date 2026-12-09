import type { DocumentStore, NodeId } from '@oblicua-canvas/core';
import type { FontLibrary } from '@oblicua-canvas/renderer';
import { BUNDLED_FACES } from './bundled';
import { type GoogleFamily, googleFace, loadGoogleCatalog } from './google';
import { type LocalFace, type LocalFontsState, listLocalFonts, localFontsState } from './local';
import { type FaceSource, type FontPart, partsFor } from './sources';

export type FontOrigin = 'bundled' | 'google' | 'local';

/** Una familia para el selector de fuentes. */
export interface FamilyInfo {
  readonly family: string;
  readonly origin: FontOrigin;
  readonly category?: string | undefined;
  /** Estilos que ofrece: peso y si es itálica. */
  readonly styles: readonly { readonly weight: number; readonly italic: boolean }[];
}

export interface FontServiceOptions {
  /** Descarga un archivo (por defecto, `fetch` con caché del navegador para usar sin conexión). */
  fetchBytes?: (url: string) => Promise<Uint8Array>;
  fetchText?: (url: string) => Promise<string>;
  /** Catálogo de Google (por defecto, el incluido en la app). */
  googleCatalog?: () => Promise<readonly GoogleFamily[]>;
  /** Fuentes del equipo (por defecto, Local Font Access). */
  localFonts?: { state(): Promise<LocalFontsState>; list(): Promise<LocalFace[]> };
}

const CACHE_NAME = 'oblik-fuentes-v1';

/**
 * Fuentes de reemplazo para alfabetos que las fuentes incluidas no tienen (de Google Fonts):
 * se descargan solo si aparece un carácter de ese alfabeto que ninguna fuente puede dibujar.
 */
const SCRIPT_FALLBACKS: readonly {
  family: string;
  ranges: readonly (readonly [number, number])[];
}[] = [
  {
    family: 'Noto Sans Arabic',
    ranges: [
      [0x0600, 0x06ff],
      [0x0750, 0x077f],
      [0x08a0, 0x08ff],
      [0xfb50, 0xfdff],
      [0xfe70, 0xfeff],
    ],
  },
  {
    family: 'Noto Sans Hebrew',
    ranges: [
      [0x0590, 0x05ff],
      [0xfb1d, 0xfb4f],
    ],
  },
  { family: 'Noto Sans Devanagari', ranges: [[0x0900, 0x097f]] },
  { family: 'Noto Sans Bengali', ranges: [[0x0980, 0x09ff]] },
  { family: 'Noto Sans Thai', ranges: [[0x0e00, 0x0e7f]] },
  { family: 'Noto Sans Armenian', ranges: [[0x0530, 0x058f]] },
  { family: 'Noto Sans Georgian', ranges: [[0x10a0, 0x10ff]] },
  {
    family: 'Noto Sans KR',
    ranges: [
      [0x1100, 0x11ff],
      [0x3130, 0x318f],
      [0xac00, 0xd7af],
    ],
  },
  {
    family: 'Noto Sans JP',
    ranges: [
      [0x3000, 0x30ff],
      [0x3400, 0x4dbf],
      [0x4e00, 0x9fff],
      [0xff00, 0xffef],
    ],
  },
  {
    family: 'Noto Color Emoji',
    ranges: [
      [0x2600, 0x27bf],
      [0x1f000, 0x1faff],
    ],
  },
  {
    family: 'Noto Sans Symbols 2',
    ranges: [
      [0x2190, 0x21ff],
      [0x2300, 0x23ff],
      [0x25a0, 0x25ff],
      [0x2b00, 0x2bff],
    ],
  },
];

/**
 * Carga de fuentes del editor (ADR 0023). Junta tres orígenes, en este orden de prioridad:
 * las incluidas en la app, el catálogo de Google Fonts y las instaladas en el equipo. Cada
 * cara se descarga la primera vez que se usa, y solo las partes del alfabeto que hacen falta.
 * Lo descargado se registra en la `FontLibrary` del render.
 */
export class FontService {
  readonly library: FontLibrary;
  private readonly fetchBytes: (url: string) => Promise<Uint8Array>;
  private readonly fetchText: (url: string) => Promise<string>;
  private readonly googleCatalog: () => Promise<readonly GoogleFamily[]>;
  private readonly local: NonNullable<FontServiceOptions['localFonts']>;
  private google = new Map<string, GoogleFamily>();
  private localFaces: LocalFace[] = [];
  private localState: LocalFontsState = 'unsupported';
  /** Caras de Google ya leídas de su CSS, por familia, estilo y peso. */
  private readonly googleFaces = new Map<string, Promise<FaceSource | undefined>>();
  /** Archivos en descarga o descargados. */
  private readonly parts = new Map<string, Promise<Uint8Array>>();
  private readonly failed = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private revision = 0;
  private ready: Promise<void> | undefined;

  constructor(library: FontLibrary, options: FontServiceOptions = {}) {
    this.library = library;
    this.fetchBytes = options.fetchBytes ?? fetchBytesCached;
    this.fetchText = options.fetchText ?? fetchTextCached;
    this.googleCatalog = options.googleCatalog ?? loadGoogleCatalog;
    this.local = options.localFonts ?? { state: localFontsState, list: listLocalFonts };
  }

  /** Carga el catálogo y lo mínimo para empezar: Manrope (la fuente por defecto). */
  init(): Promise<void> {
    this.ready ??= (async () => {
      const [catalog, state] = await Promise.all([
        this.googleCatalog().catch(() => [] as GoogleFamily[]),
        this.local.state().catch(() => 'unsupported' as const),
      ]);
      this.google = new Map(catalog.map((entry) => [key(entry.family), entry]));
      this.localState = state;
      if (state === 'granted') await this.readLocalFonts();
      await this.ensure('Manrope', 400, false, '');
      this.changed();
    })();
    return this.ready;
  }

  // ── Lectura ──────────────────────────────────────────────────────────────────

  /** Crece con cada cambio de estado (para volver a pintar la interfaz). */
  get version(): number {
    return this.revision;
  }

  get localFonts(): LocalFontsState {
    return this.localState;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  originOf(family: string): FontOrigin | undefined {
    const wanted = key(family);
    if (BUNDLED_FACES.some((face) => key(face.family) === wanted)) return 'bundled';
    if (this.google.has(wanted)) return 'google';
    if (this.localFaces.some((face) => key(face.family) === wanted)) return 'local';
    return undefined;
  }

  /** La familia no se puede conseguir (no está en ningún origen, o falló su descarga). */
  isMissing(family: string): boolean {
    return this.originOf(family) === undefined || this.failed.has(key(family));
  }

  /** Todas las familias, para el selector: incluidas, de Google y del equipo. */
  families(): FamilyInfo[] {
    const seen = new Set<string>();
    const result: FamilyInfo[] = [];
    const push = (info: FamilyInfo) => {
      if (seen.has(key(info.family))) return;
      seen.add(key(info.family));
      result.push(info);
    };
    for (const face of BUNDLED_FACES) {
      push({
        family: face.family,
        origin: 'bundled',
        styles: stylesOf(BUNDLED_FACES.filter((other) => other.family === face.family)),
      });
    }
    for (const entry of this.google.values()) {
      push({
        family: entry.family,
        origin: 'google',
        category: entry.category,
        styles: [
          ...(entry.variable ? range(entry.variable) : entry.weights).map((weight) => ({
            weight,
            italic: false,
          })),
          ...(entry.variable && entry.italicWeights.length > 0
            ? range(entry.variable)
            : entry.italicWeights
          ).map((weight) => ({ weight, italic: true })),
        ],
      });
    }
    const local = new Map<string, LocalFace[]>();
    for (const face of this.localFaces) {
      local.set(face.family, [...(local.get(face.family) ?? []), face]);
    }
    for (const [family, faces] of local) {
      push({
        family,
        origin: 'local',
        styles: faces.map((face) => ({ weight: face.weight, italic: face.italic })),
      });
    }
    return result;
  }

  /** Estilos de una familia (vacío si no se conoce). */
  stylesOf(family: string): FamilyInfo['styles'] {
    const wanted = key(family);
    return this.families().find((info) => key(info.family) === wanted)?.styles ?? [];
  }

  // ── Cargar ───────────────────────────────────────────────────────────────────

  /**
   * Deja lista una cara para dibujar `text` (descarga lo que falte). Devuelve `false` si la
   * familia no está disponible: el texto se dibuja con la de reemplazo.
   */
  async ensure(family: string, weight: number, italic: boolean, text: string): Promise<boolean> {
    try {
      const face = await this.faceSource(family, weight, italic);
      if (!face) return false;
      const needed = partsFor(face, text);
      const files = await Promise.all(
        needed.map(async (part) => ({ key: part.url, bytes: await this.download(part) })),
      );
      this.library.add({ ...face, files });
      if (this.failed.delete(key(family))) this.changed();
      return true;
    } catch (error) {
      console.warn(`Oblicua Canvas: no se pudo cargar la fuente "${family}"`, error);
      if (!this.failed.has(key(family))) {
        this.failed.add(key(family));
        this.changed();
      }
      return false;
    }
  }

  /**
   * Carga las fuentes que usan los textos del documento (o solo los de `ids`). No espera:
   * cuando llegan, el render vuelve a dibujar los textos.
   */
  ensureDocument(doc: DocumentStore, ids?: Iterable<NodeId>): Promise<void> {
    const wanted = new Map<
      string,
      { family: string; weight: number; italic: boolean; text: string }
    >();
    for (const id of ids ?? doc.ids()) {
      const node = doc.get(id);
      if (node?.type !== 'text') continue;
      const { fontFamily, fontWeight, fontStyle } = node.style;
      const entryKey = `${key(fontFamily)}|${fontWeight}|${fontStyle}`;
      const entry = wanted.get(entryKey) ?? {
        family: fontFamily,
        weight: fontWeight,
        italic: fontStyle === 'italic',
        text: '',
      };
      entry.text += node.characters;
      wanted.set(entryKey, entry);
    }
    return Promise.all(
      [...wanted.values()].map((entry) =>
        this.ensure(entry.family, entry.weight, entry.italic, entry.text),
      ),
    ).then(() => undefined);
  }

  /**
   * Caracteres que ninguna fuente cargada puede dibujar: busca la fuente de reemplazo de su
   * alfabeto (Noto, de Google Fonts) y la suma a las de reemplazo.
   */
  async handleMissing(codepoints: readonly number[]): Promise<void> {
    const byFamily = new Map<string, string>();
    for (const code of codepoints) {
      const fallback = SCRIPT_FALLBACKS.find((candidate) =>
        candidate.ranges.some(([start, end]) => code >= start && code <= end),
      );
      if (!fallback) continue;
      byFamily.set(
        fallback.family,
        (byFamily.get(fallback.family) ?? '') + String.fromCodePoint(code),
      );
    }
    await Promise.all(
      [...byFamily].map(async ([family, text]) => {
        if (await this.ensure(family, 400, false, text)) this.library.addFallback(family);
      }),
    );
  }

  /** Pide permiso para las fuentes del equipo y las lista (llamar desde un clic). */
  async enableLocalFonts(): Promise<boolean> {
    try {
      await this.readLocalFonts();
      this.localState = await this.local.state();
      if (this.localFaces.length > 0) this.localState = 'granted';
    } catch {
      this.localState = 'denied';
    }
    this.changed();
    return this.localState === 'granted';
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private async readLocalFonts(): Promise<void> {
    this.localFaces = await this.local.list();
  }

  private async faceSource(
    family: string,
    weight: number,
    italic: boolean,
  ): Promise<FaceSource | undefined> {
    const wanted = key(family);
    const bundled = BUNDLED_FACES.filter((face) => key(face.family) === wanted);
    if (bundled.length > 0) {
      return bundled.find((face) => face.italic === italic) ?? bundled[0];
    }
    const google = this.google.get(wanted);
    if (google) {
      const faceKey = `${wanted}|${italic}|${google.variable ? 'v' : weight}`;
      let face = this.googleFaces.get(faceKey);
      if (!face) {
        face = googleFace(google, weight, italic, this.fetchText);
        face.catch(() => this.googleFaces.delete(faceKey));
        this.googleFaces.set(faceKey, face);
      }
      return face;
    }
    const local = this.localFaces.filter((face) => key(face.family) === wanted);
    if (local.length > 0) {
      const sameStyle = local.filter((face) => face.italic === italic);
      const pool = sameStyle.length > 0 ? sameStyle : local;
      const best = pool.reduce((a, b) =>
        Math.abs(b.weight - weight) < Math.abs(a.weight - weight) ? b : a,
      );
      return {
        family: best.family,
        italic: best.italic,
        weight: [best.weight, best.weight],
        variable: false,
        parts: [{ url: `local:${best.postscriptName}`, ranges: '' }],
      };
    }
    return undefined;
  }

  private download(part: FontPart): Promise<Uint8Array> {
    let pending = this.parts.get(part.url);
    if (!pending) {
      pending = part.url.startsWith('local:')
        ? this.loadLocal(part.url.slice('local:'.length))
        : this.fetchBytes(part.url);
      pending.catch(() => this.parts.delete(part.url));
      this.parts.set(part.url, pending);
    }
    return pending;
  }

  private loadLocal(postscriptName: string): Promise<Uint8Array> {
    const face = this.localFaces.find((candidate) => candidate.postscriptName === postscriptName);
    if (!face) return Promise.reject(new Error(`No está la fuente local ${postscriptName}`));
    return face.load();
  }

  private changed(): void {
    this.revision++;
    for (const listener of this.listeners) listener();
  }
}

function key(family: string): string {
  return family.trim().toLowerCase();
}

/** Pesos estándar (de a 100) dentro de un rango variable. */
function range([min, max]: readonly [number, number]): number[] {
  const result: number[] = [];
  for (let weight = Math.ceil(min / 100) * 100; weight <= max; weight += 100) result.push(weight);
  return result;
}

function stylesOf(faces: readonly FaceSource[]): FamilyInfo['styles'] {
  return faces.flatMap((face) =>
    (face.variable ? range(face.weight) : [face.weight[0]]).map((weight) => ({
      weight,
      italic: face.italic,
    })),
  );
}

// ── Descargas con caché (para usar sin conexión) ───────────────────────────────

async function cachedResponse(url: string): Promise<Response> {
  const cache =
    typeof caches === 'undefined'
      ? undefined
      : await caches.open(CACHE_NAME).catch(() => undefined);
  const hit = await cache?.match(url);
  if (hit) return hit;
  const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error(`${response.status} al descargar ${url}`);
  await cache?.put(url, response.clone()).catch(() => undefined);
  return response;
}

async function fetchBytesCached(url: string): Promise<Uint8Array> {
  // Las fuentes incluidas ya las sirve la app (y su caché HTTP).
  if (!/^https?:\/\//.test(url) || url.startsWith(location.origin)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} al descargar ${url}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  return new Uint8Array(await (await cachedResponse(url)).arrayBuffer());
}

async function fetchTextCached(url: string): Promise<string> {
  return (await cachedResponse(url)).text();
}
