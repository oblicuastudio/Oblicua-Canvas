import type { DocumentStore, NodeId } from '@oblicua-canvas/core';
import type { OblicuaFile, Paint } from '@oblicua-canvas/format';

/**
 * Assets (por ahora, imágenes) por su SHA-256: en memoria y en IndexedDB, así un documento
 * guardado en el dispositivo vuelve a mostrar sus imágenes al abrirse. Los archivos `.ocanvas`
 * los llevan adentro; al abrir uno, sus assets se copian acá.
 */
export interface StoredAsset {
  readonly mime: string;
  readonly bytes: Uint8Array;
}

const DB_NAME = 'oblik-assets';
const STORE = 'assets';

/** Tipos de imagen que se pueden colocar (los que decodifica Skia). */
export const IMAGE_TYPES: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export function extensionOf(mime: string): string {
  return IMAGE_TYPES[mime] ?? 'bin';
}

export function mimeOfExtension(extension: string): string {
  const clean = extension.toLowerCase().replace(/^\./, '');
  const found = Object.entries(IMAGE_TYPES).find(([, ext]) => ext === clean);
  if (found) return found[0];
  return clean === 'jpeg' ? 'image/jpeg' : 'application/octet-stream';
}

/** Tipo de imagen por sus primeros bytes (el del archivo puede faltar o mentir). */
export function sniffImageType(bytes: Uint8Array): string | undefined {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return 'image/avif';
  }
  return undefined;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export class AssetStore {
  private readonly memory = new Map<string, StoredAsset>();
  private db: Promise<IDBDatabase> | undefined;

  /** Guarda los bytes y devuelve su clave. */
  async put(bytes: Uint8Array, mime: string): Promise<string> {
    const key = await sha256Hex(bytes);
    if (this.memory.has(key)) return key;
    const asset = { mime, bytes };
    this.memory.set(key, asset);
    try {
      const db = await this.database();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(asset, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (error) {
      // Sin IndexedDB (modo privado, cuota llena) la imagen sigue en memoria esta sesión.
      console.warn('Oblicua Canvas: no se pudo guardar la imagen en el dispositivo', error);
    }
    return key;
  }

  /** Lo que ya está en memoria. */
  peek(key: string): StoredAsset | undefined {
    return this.memory.get(key);
  }

  async get(key: string): Promise<StoredAsset | undefined> {
    const known = this.memory.get(key);
    if (known) return known;
    try {
      const db = await this.database();
      const asset = await new Promise<StoredAsset | undefined>((resolve, reject) => {
        const request = db.transaction(STORE).objectStore(STORE).get(key);
        request.onsuccess = () => resolve(request.result as StoredAsset | undefined);
        request.onerror = () => reject(request.error);
      });
      if (asset) this.memory.set(key, asset);
      return asset;
    } catch {
      return undefined;
    }
  }

  private database(): Promise<IDBDatabase> {
    this.db ??= openDb();
    return this.db;
  }
}

export const assetStore = new AssetStore();

// ── Qué imágenes usa un documento ──────────────────────────────────────────────

function addPaints(keys: Set<string>, paints: unknown): void {
  if (!Array.isArray(paints)) return;
  for (const paint of paints as Paint[]) if (paint?.type === 'image') keys.add(paint.asset);
}

/** Claves de las imágenes de unos nodos (rellenos, trazos y tramos de texto). */
export function imageKeysOf(doc: DocumentStore, ids?: Iterable<NodeId>): Set<string> {
  const keys = new Set<string>();
  const visit = (id: NodeId) => {
    const node = doc.get(id) as
      | { fills?: unknown; strokes?: unknown; styleRuns?: { style?: { fills?: unknown } }[] }
      | undefined;
    if (!node) return;
    addPaints(keys, node.fills);
    addPaints(keys, node.strokes);
    for (const run of node.styleRuns ?? []) addPaints(keys, run.style?.fills);
  };
  if (ids) {
    for (const id of ids) visit(id);
  } else {
    for (const page of doc.pages()) for (const id of doc.descendants(page)) visit(id);
  }
  return keys;
}

/** Claves de las imágenes de un archivo (para guardarlas con él). */
export function imageKeysOfFile(file: OblicuaFile): Set<string> {
  const keys = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const record = node as {
      fills?: unknown;
      strokes?: unknown;
      styleRuns?: { style?: { fills?: unknown } }[];
      children?: unknown[];
    };
    addPaints(keys, record.fills);
    addPaints(keys, record.strokes);
    for (const run of record.styleRuns ?? []) addPaints(keys, run.style?.fills);
    for (const child of record.children ?? []) visit(child);
  };
  visit(file.document);
  return keys;
}

// ── base64 (para la variante JSON y el SVG) ────────────────────────────────────

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
