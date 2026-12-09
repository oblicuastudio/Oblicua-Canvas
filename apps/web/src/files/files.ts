import { msg } from '@lingui/core/macro';
import type { Session } from '@oblicua-canvas/core';
import {
  OBLICUA_MIME,
  type OblicuaFile,
  readOblicuaAny,
  serializeOblicuaJson,
  writeOblicua,
} from '@oblicua-canvas/format';
import { i18n } from '@oblicua-canvas/i18n';
import { create } from 'zustand';
import { currentDocument, openDocumentTarget } from '../document';
import {
  assetStore,
  extensionOf,
  fromBase64,
  imageKeysOfFile,
  mimeOfExtension,
  sniffImageType,
  toBase64,
} from '../images/assets';

/**
 * Archivos `.ocanvas` (ADR 0026). El documento vive en el dispositivo (IndexedDB, ADR 0019);
 * un archivo es una copia que se abre (se importa) y se guarda:
 *
 * - En Chrome y Edge, con File System Access: abrir recuerda el archivo y Guardar escribe
 *   sobre él. Guardar como elige otro.
 * - En Firefox y Safari, abrir usa un `<input type="file">` y guardar descarga el archivo.
 */

export const GENERATOR = 'Oblicua Canvas 0.2.0';
const FILE_TYPES = [
  {
    description: 'Oblicua Canvas',
    accept: {
      // `.oblik`: archivos de cuando el editor se llamaba Oblik.
      'application/vnd.oblicua.canvas+zip': ['.ocanvas', '.oblik'],
      'application/json': ['.json'],
    },
  },
];

/** Aviso de la última operación con archivos (la barra de estado lo muestra). */
interface FileNotice {
  readonly kind: 'info' | 'error';
  readonly text: string;
}

export const useFileNotice = create<{ notice: FileNotice | undefined }>(() => ({
  notice: undefined,
}));

function notify(kind: FileNotice['kind'], text: string): void {
  useFileNotice.setState({ notice: { kind, text } });
}

/** Aviso en la barra de estado (abrir, guardar, colocar imágenes). */
export const notifyFile = notify;

// ── Tipos de File System Access que TypeScript todavía no trae ─────────────────

interface PickerOptions {
  suggestedName?: string;
  types?: typeof FILE_TYPES;
  excludeAcceptAllOption?: boolean;
  multiple?: boolean;
}

interface PermissionHandle {
  queryPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
}

type Handle = FileSystemFileHandle & PermissionHandle;

interface FilePickers {
  showOpenFilePicker?(options?: PickerOptions): Promise<Handle[]>;
  showSaveFilePicker?(options?: PickerOptions): Promise<Handle>;
}

const pickers = () => globalThis as unknown as FilePickers;

// ── Archivo de cada documento (IndexedDB) ──────────────────────────────────────

// Las claves locales conservan el nombre viejo (Oblik) para no perder lo guardado en el equipo.
const HANDLES_DB = 'oblik-archivos';
const HANDLES_STORE = 'archivos';

function handlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLES_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(HANDLES_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Los de esta pestaña, también los que IndexedDB no puede guardar. */
const memory = new Map<string, Handle>();

async function rememberHandle(documentId: string, handle: Handle): Promise<void> {
  memory.set(documentId, handle);
  try {
    const db = await handlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLES_STORE, 'readwrite');
      tx.objectStore(HANDLES_STORE).put(handle, documentId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Sin el archivo recordado, Guardar pregunta dónde.
  }
}

async function handleFor(documentId: string): Promise<Handle | undefined> {
  const known = memory.get(documentId);
  if (known) return known;
  try {
    const db = await handlesDb();
    const handle = await new Promise<Handle | undefined>((resolve, reject) => {
      const request = db.transaction(HANDLES_STORE).objectStore(HANDLES_STORE).get(documentId);
      request.onsuccess = () => resolve(request.result as Handle | undefined);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return handle;
  } catch {
    return undefined;
  }
}

// ── Guardar ────────────────────────────────────────────────────────────────────

/** Bytes del documento en la variante que pide el nombre del archivo. */
export async function documentBytes(
  file: OblicuaFile,
  fileName: string,
  thumbnail?: Uint8Array,
): Promise<Uint8Array> {
  const assets: { key: string; mime: string; bytes: Uint8Array }[] = [];
  for (const key of imageKeysOfFile(file)) {
    const asset = await assetStore.get(key);
    if (asset) assets.push({ key, ...asset });
  }
  if (fileName.toLowerCase().endsWith('.json')) {
    // La variante JSON lleva las imágenes en base64, en `assets`.
    const inline = Object.fromEntries(
      assets.map((asset) => [asset.key, { mime: asset.mime, data: toBase64(asset.bytes) }]),
    );
    const withAssets = assets.length > 0 ? { ...file, assets: inline } : file;
    return new TextEncoder().encode(serializeOblicuaJson(withAssets));
  }
  return writeOblicua(file, {
    ...(thumbnail ? { thumbnail } : {}),
    assets: assets.map((asset) => ({ bytes: asset.bytes, extension: extensionOf(asset.mime) })),
  });
}

/**
 * Copia al almacén del dispositivo las imágenes que trae un archivo (en `assets/` del ZIP o
 * en `assets` del JSON) y devuelve el archivo sin ellas.
 */
export async function importAssets(
  file: OblicuaFile,
  zipped: ReadonlyMap<string, Uint8Array> | undefined,
): Promise<OblicuaFile> {
  for (const [path, bytes] of zipped ?? []) {
    const extension = path.split('.').pop() ?? '';
    await assetStore.put(bytes, sniffImageType(bytes) ?? mimeOfExtension(extension));
  }
  const { assets, ...rest } = file;
  for (const asset of Object.values(assets ?? {})) {
    const bytes = fromBase64(asset.data);
    await assetStore.put(bytes, asset.mime);
  }
  return rest;
}

/**
 * Guardar (o Guardar como). Devuelve el nombre del archivo escrito, o `undefined` si se
 * canceló.
 */
export async function saveDocument(
  session: Session,
  options: { saveAs: boolean; thumbnail?: () => Uint8Array | undefined },
): Promise<string | undefined> {
  const document = currentDocument();
  if (!document) return undefined;
  const file = session.toFile(GENERATOR);
  // Los comentarios no están en la sesión (no son parte del diseño): van aparte (H21).
  const comments = document.comments?.toFile();
  if (comments) file.comments = comments;
  const name = `${(file.document.name || i18n._(msg`Sin título`)).replace(/[\\/:*?"<>|]+/g, '-')}.ocanvas`;
  const thumbnail = options.thumbnail?.();
  try {
    let handle = options.saveAs ? undefined : await handleFor(document.id);
    if (handle && !(await writable(handle))) handle = undefined;
    const save = pickers().showSaveFilePicker;
    if (!handle && save) {
      handle = await save.call(globalThis, { suggestedName: name, types: FILE_TYPES });
      await rememberHandle(document.id, handle);
    }
    if (handle) {
      const bytes = await documentBytes(file, handle.name, thumbnail);
      const stream = await handle.createWritable();
      await stream.write(bytes as Uint8Array<ArrayBuffer>);
      await stream.close();
      notify('info', i18n._(msg`Guardado en «${handle.name}»`));
      return handle.name;
    }
    download(await documentBytes(file, name, thumbnail), name, OBLICUA_MIME);
    notify('info', i18n._(msg`Descargado «${name}»`));
    return name;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return undefined;
    console.error('Oblicua Canvas: no se pudo guardar el archivo', error);
    notify('error', i18n._(msg`No se pudo guardar el archivo`));
    return undefined;
  }
}

async function writable(handle: Handle): Promise<boolean> {
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await handle.requestPermission?.({ mode: 'readwrite' })) === 'granted';
}

/** Descarga bytes como archivo (sin File System Access, y para exportar). */
export function download(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ── Abrir ──────────────────────────────────────────────────────────────────────

/** Abrir… (Ctrl/⌘+O): el selector del sistema, o un `<input type="file">`. */
export async function pickAndOpen(): Promise<void> {
  const open = pickers().showOpenFilePicker;
  if (open) {
    try {
      const [handle] = await open.call(globalThis, { types: FILE_TYPES });
      if (handle) await openFile(await handle.getFile(), handle);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
    }
    return;
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.ocanvas,.oblik,.json,application/json';
  input.style.display = 'none';
  document.body.append(input);
  await new Promise<void>((resolve) => {
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (file) void openFile(file).finally(resolve);
      else resolve();
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve();
    });
    input.click();
  });
}

/**
 * Abre un archivo (elegido, soltado sobre el editor o recibido de otro lado). Si no es un
 * documento de Oblicua Canvas, avisa y no cambia nada.
 */
export async function openFile(file: Blob & { name?: string }, handle?: Handle): Promise<boolean> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = readOblicuaAny(bytes);
  if (!result.ok) {
    console.warn('Oblicua Canvas: el archivo no se pudo abrir', result.issues);
    notify('error', i18n._(msg`«${file.name ?? ''}» no es un documento de Oblicua Canvas válido`));
    return false;
  }
  const opened = await openDocumentTarget({
    kind: 'file',
    file: await importAssets(result.file, result.assets),
  });
  if (handle) await rememberHandle(opened.id, handle);
  notify(
    'info',
    result.migrations.length > 0
      ? i18n._(msg`Se abrió «${file.name ?? ''}» y se actualizó a la versión actual del formato`)
      : i18n._(msg`Se abrió «${file.name ?? ''}»`),
  );
  return true;
}
