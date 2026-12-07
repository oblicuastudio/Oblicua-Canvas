import { strFromU8, strToU8, unzipSync, type Zippable, zipSync } from 'fflate';
import { type ParseOptions, type ParseResult, parseOblikJson, serializeOblikJson } from './io';
import type { OblikFile } from './schema/file';

/**
 * Contenedor `.oblik` (docs/arquitectura.md §4.4, ADR 0006 y 0026): un ZIP con
 *
 * ```
 * mimetype              "application/vnd.oblicua.oblik+zip" (primera entrada, sin comprimir)
 * manifest.json         versión, generador, fechas, páginas y assets con su hash
 * document.json         el documento (lo que define el formato)
 * assets/<sha256>.<ext> imágenes y fuentes embebidas (desde la Fase 2)
 * thumbnail.png         miniatura (opcional)
 * ```
 *
 * `document.json` manda: es el mismo JSON que la variante plana `.oblik.json`.
 */

export const OBLIK_MIME = 'application/vnd.oblicua.oblik+zip';

export interface OblikManifest {
  readonly formatVersion: string;
  readonly generator?: string | undefined;
  /** Fecha de escritura (ISO 8601). */
  readonly modified: string;
  readonly pages: readonly { readonly id: string; readonly name: string }[];
  readonly assets: readonly {
    readonly path: string;
    readonly sha256: string;
    readonly size: number;
  }[];
  readonly thumbnail?: string | undefined;
}

export interface WriteOblikOptions {
  /** Miniatura PNG del documento. */
  thumbnail?: Uint8Array | undefined;
  /** Archivos embebidos, por extensión: se guardan como `assets/<sha256>.<ext>`. */
  assets?: readonly { readonly bytes: Uint8Array; readonly extension: string }[];
  /** Reloj para `modified` (los tests pasan uno fijo). */
  now?: () => Date;
}

/** Escribe un `.oblik` (ZIP). */
export async function writeOblik(
  file: OblikFile,
  options: WriteOblikOptions = {},
): Promise<Uint8Array> {
  const json = serializeOblikJson(file);
  const assets: OblikManifest['assets'][number][] = [];
  const assetEntries: Zippable = {};
  for (const asset of options.assets ?? []) {
    const sha256 = await sha256Hex(asset.bytes);
    const path = `assets/${sha256}.${asset.extension.replace(/^\./, '')}`;
    if (assets.some((existing) => existing.path === path)) continue;
    assets.push({ path, sha256, size: asset.bytes.byteLength });
    assetEntries[path] = [asset.bytes, { level: 0 }];
  }
  const manifest: OblikManifest = {
    formatVersion: (JSON.parse(json) as { formatVersion: string }).formatVersion,
    ...(file.generator ? { generator: file.generator } : {}),
    modified: (options.now?.() ?? new Date()).toISOString(),
    pages: file.document.children.map((page) => ({ id: page.id, name: page.name })),
    assets,
    ...(options.thumbnail ? { thumbnail: 'thumbnail.png' } : {}),
  };
  // El orden importa: `mimetype` primero y sin comprimir, para reconocer el archivo.
  const entries: Zippable = {
    mimetype: [strToU8(OBLIK_MIME), { level: 0 }],
    'manifest.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
    'document.json': strToU8(json),
    ...assetEntries,
    ...(options.thumbnail ? { 'thumbnail.png': [options.thumbnail, { level: 0 }] } : {}),
  };
  return zipSync(entries, { level: 6, mtime: options.now?.() ?? new Date() });
}

/** Lo leído de un `.oblik`: el documento (o los problemas) y lo que acompaña. */
export type ReadOblikResult = ParseResult & {
  readonly manifest?: OblikManifest | undefined;
  readonly thumbnail?: Uint8Array | undefined;
  /** Archivos de `assets/`, por ruta. */
  readonly assets?: ReadonlyMap<string, Uint8Array>;
};

/** ¿Los bytes son un ZIP? (Empiezan con "PK".) */
export function isZip(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

/** Lee un `.oblik` (ZIP). */
export function readOblik(bytes: Uint8Array, options: ParseOptions = {}): ReadOblikResult {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      issues: [
        {
          code: 'invalid-structure',
          path: [],
          message: `El archivo no es un ZIP válido: ${detail}`,
        },
      ],
    };
  }
  const mimetype = entries.mimetype ? strFromU8(entries.mimetype).trim() : undefined;
  if (mimetype !== undefined && mimetype !== OBLIK_MIME) {
    return {
      ok: false,
      issues: [
        {
          code: 'invalid-structure',
          path: [],
          message: `El ZIP no es un documento Oblik (tipo "${mimetype}")`,
        },
      ],
    };
  }
  const document = entries['document.json'];
  if (!document) {
    return {
      ok: false,
      issues: [
        { code: 'invalid-structure', path: [], message: 'Al archivo le falta document.json' },
      ],
    };
  }
  const result = parseOblikJson(strFromU8(document), options);
  let manifest: OblikManifest | undefined;
  try {
    manifest = entries['manifest.json']
      ? (JSON.parse(strFromU8(entries['manifest.json'])) as OblikManifest)
      : undefined;
  } catch {
    // Un manifiesto roto no impide abrir: `document.json` manda.
    manifest = undefined;
  }
  const assets = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(entries)) {
    if (path.startsWith('assets/')) assets.set(path, data);
  }
  return { ...result, manifest, thumbnail: entries['thumbnail.png'], assets };
}

/** Lee un documento en cualquiera de las dos variantes (`.oblik` o `.oblik.json`). */
export function readOblikAny(bytes: Uint8Array, options: ParseOptions = {}): ReadOblikResult {
  if (isZip(bytes)) return readOblik(bytes, options);
  return parseOblikJson(strFromU8(bytes), options);
}

/** Web Crypto (está en los navegadores, Node, Deno y Bun; el paquete no carga los tipos del DOM). */
interface SubtleDigest {
  crypto: { subtle: { digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer> } };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await (globalThis as unknown as SubtleDigest).crypto.subtle.digest(
    'SHA-256',
    bytes,
  );
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
