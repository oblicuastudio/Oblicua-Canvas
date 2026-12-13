/**
 * Miniaturas de la pantalla de Inicio.
 *
 * - Las de los documentos del dispositivo se guardan en IndexedDB (un PNG por documento) cada
 *   vez que se sale del documento o se deja de editar un rato.
 * - Las de las plantillas se dibujan al vuelo con el mismo motor del lienzo y se guardan en
 *   memoria mientras dura la sesión.
 */
import { Session } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { loadRenderEngine } from '../canvas/engine';

const DB_NAME = 'oblicua-canvas-miniaturas';
const STORE = 'miniaturas';

let database: Promise<IDBDatabase> | undefined;

function db(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  return db().then(
    (handle) =>
      new Promise<T>((resolve, reject) => {
        const request = action(handle.transaction(STORE, mode).objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

/** Guarda la miniatura de un documento. Un error no molesta: es solo una vista previa. */
export async function saveThumbnail(documentId: string, png: Uint8Array): Promise<void> {
  await run('readwrite', (store) =>
    store.put(new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }), documentId),
  ).catch(() => undefined);
}

export async function loadThumbnail(documentId: string): Promise<Blob | undefined> {
  return run<Blob | undefined>('readonly', (store) => store.get(documentId)).catch(() => undefined);
}

export async function deleteThumbnail(documentId: string): Promise<void> {
  await run('readwrite', (store) => store.delete(documentId)).catch(() => undefined);
}

const templateCache = new Map<string, Promise<string | undefined>>();
/** Las miniaturas se dibujan de a una, para no trabar la pantalla ni abrir un archivo tarde. */
let queue: Promise<unknown> = Promise.resolve();
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * URL de una miniatura de la primera página de un archivo (para las plantillas). Se dibuja una
 * sola vez por sesión, en fila con las demás. Si cuando le toca ya nadie la quiere (`wanted`
 * da falso: la tarjeta se fue), se saltea y se vuelve a pedir la próxima vez.
 */
export function renderFileThumbnail(
  key: string,
  build: () => OblicuaFile | Promise<OblicuaFile>,
  wanted: () => boolean = () => true,
): Promise<string | undefined> {
  let cached = templateCache.get(key);
  if (!cached) {
    const run = async (): Promise<string | undefined> => {
      if (!wanted()) {
        templateCache.delete(key);
        return undefined;
      }
      await nextFrame();
      const [engine, file] = await Promise.all([loadRenderEngine(), build()]);
      const session = Session.fromFile(file);
      const page = session.doc.pages()[0];
      if (page === undefined) return undefined;
      const { module, ck, text, images, pathOps } = engine;
      const scene = module.Scene.fromDocument(session.doc, { text, pathOps });
      const renderer = new module.CanvasKitRenderer(ck, scene, {
        text,
        images: images.library,
        forceCpu: true,
        pictureCache: false,
      });
      try {
        const content = scene.contentBounds(page);
        if (!content || content.width <= 0 || content.height <= 0) return undefined;
        const margin = Math.max(content.width, content.height) * 0.04;
        const rect = {
          x: content.x - margin,
          y: content.y - margin,
          width: content.width + margin * 2,
          height: content.height + margin * 2,
        };
        const scale = Math.min(1, 640 / Math.max(rect.width, rect.height));
        const image = renderer.rasterize({ page, rect, scale });
        const png = module.encodePng(ck, image);
        return URL.createObjectURL(
          new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
        );
      } finally {
        renderer.dispose();
        session.dispose();
      }
    };
    cached = queue.then(run).catch((error: unknown) => {
      console.warn('Oblicua Canvas: no se pudo dibujar la miniatura', error);
      templateCache.delete(key);
      return undefined;
    });
    templateCache.set(key, cached);
    queue = cached;
  }
  return cached;
}
