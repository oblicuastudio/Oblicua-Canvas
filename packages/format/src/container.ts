import { strFromU8, strToU8, unzipSync, type Zippable, zipSync } from 'fflate';
import { type ParseOptions, type ParseResult, parseOblicuaJson, serializeOblicuaJson } from './io';
import type { OblicuaFile } from './schema/file';

/**
 * Contenedor `.ocanvas` (docs/arquitectura.md §4.4, ADR 0006 y 0026): un ZIP con
 *
 * ```
 * mimetype              "application/vnd.oblicua.ocanvas+zip" (primera entrada, sin comprimir)
 * manifest.json         versión, generador, fechas, páginas y assets con su hash
 * document.json         el documento (lo que define el formato)
 * assets/<sha256>.<ext> imágenes y fuentes embebidas (desde la Fase 2)
 * thumbnail.png         miniatura (opcional)
 * ```
 *
 * `document.json` manda: es el mismo JSON que la variante plana `.ocanvas.json`.
 */

export const OBLICUA_MIME = 'application/vnd.oblicua.canvas+zip';

/** Tipo de los archivos escritos cuando el editor se llamaba Oblik: se siguen abriendo. */
export const LEGACY_MIMES: readonly string[] = ['application/vnd.oblicua.oblik+zip'];

export interface OblicuaManifest {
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

export interface WriteOblicuaOptions {
  /** Miniatura PNG del documento. */
  thumbnail?: Uint8Array | undefined;
  /** Archivos embebidos, por extensión: se guardan como `assets/<sha256>.<ext>`. */
  assets?: readonly { readonly bytes: Uint8Array; readonly extension: string }[];
  /** Reloj para `modified` (los tests pasan uno fijo). */
  now?: () => Date;
}

/** Escribe un `.ocanvas` (ZIP). */
export async function writeOblicua(
  file: OblicuaFile,
  options: WriteOblicuaOptions = {},
): Promise<Uint8Array> {
  const json = serializeOblicuaJson(file);
  const assets: OblicuaManifest['assets'][number][] = [];
  const assetEntries: Zippable = {};
  for (const asset of options.assets ?? []) {
    const sha256 = await sha256Hex(asset.bytes);
    const path = `assets/${sha256}.${asset.extension.replace(/^\./, '')}`;
    if (assets.some((existing) => existing.path === path)) continue;
    assets.push({ path, sha256, size: asset.bytes.byteLength });
    assetEntries[path] = [asset.bytes, { level: 0 }];
  }
  const manifest: OblicuaManifest = {
    formatVersion: (JSON.parse(json) as { formatVersion: string }).formatVersion,
    ...(file.generator ? { generator: file.generator } : {}),
    modified: (options.now?.() ?? new Date()).toISOString(),
    pages: file.document.children.map((page) => ({ id: page.id, name: page.name })),
    assets,
    ...(options.thumbnail ? { thumbnail: 'thumbnail.png' } : {}),
  };
  // El orden importa: `mimetype` primero y sin comprimir, para reconocer el archivo.
  const entries: Zippable = {
    mimetype: [strToU8(OBLICUA_MIME), { level: 0 }],
    'manifest.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
    'document.json': strToU8(json),
    ...assetEntries,
    ...(options.thumbnail ? { 'thumbnail.png': [options.thumbnail, { level: 0 }] } : {}),
  };
  return zipSync(entries, { level: 6, mtime: options.now?.() ?? new Date() });
}

/** Lo leído de un `.ocanvas`: el documento (o los problemas) y lo que acompaña. */
export type ReadOblicuaResult = ParseResult & {
  readonly manifest?: OblicuaManifest | undefined;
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

/** Lee un `.ocanvas` (ZIP). */
export function readOblicua(bytes: Uint8Array, options: ParseOptions = {}): ReadOblicuaResult {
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
  if (mimetype !== undefined && mimetype !== OBLICUA_MIME && !LEGACY_MIMES.includes(mimetype)) {
    return {
      ok: false,
      issues: [
        {
          code: 'invalid-structure',
          path: [],
          message: `El ZIP no es un documento Oblicua Canvas (tipo "${mimetype}")`,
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
  const result = parseOblicuaJson(strFromU8(document), options);
  let manifest: OblicuaManifest | undefined;
  try {
    manifest = entries['manifest.json']
      ? (JSON.parse(strFromU8(entries['manifest.json'])) as OblicuaManifest)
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

/** Lee un documento en cualquiera de las dos variantes (`.ocanvas` o `.ocanvas.json`). */
export function readOblicuaAny(bytes: Uint8Array, options: ParseOptions = {}): ReadOblicuaResult {
  if (isZip(bytes)) return readOblicua(bytes, options);
  return parseOblicuaJson(strFromU8(bytes), options);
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
