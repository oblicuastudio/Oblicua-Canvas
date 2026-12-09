import type { PluginBundle } from '@oblicua-canvas/plugin-api';

/**
 * Plugins importados, guardados en este dispositivo (IndexedDB). La clave es el id del
 * manifiesto: importar otra vez el mismo id lo reemplaza, como actualizar un plugin en Figma.
 */
const DB_NAME = 'oblik-plugins';
const STORE = 'plugins';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Los plugins importados, en el orden en que se instalaron. */
export async function listStoredPlugins(): Promise<PluginBundle[]> {
  const all = await transaction('readonly', (store) => store.getAll() as IDBRequest<Stored[]>);
  return all.sort((a, b) => a.installedAt - b.installedAt).map(({ bundle }) => bundle);
}

interface Stored {
  readonly bundle: PluginBundle;
  readonly installedAt: number;
}

export async function putStoredPlugin(bundle: PluginBundle): Promise<void> {
  const previous = await transaction(
    'readonly',
    (store) => store.get(bundle.manifest.id) as IDBRequest<Stored | undefined>,
  );
  // Actualizar conserva el lugar en la lista.
  const value: Stored = { bundle, installedAt: previous?.installedAt ?? Date.now() };
  await transaction('readwrite', (store) => store.put(value, bundle.manifest.id));
}

export async function deleteStoredPlugin(id: string): Promise<void> {
  await transaction('readwrite', (store) => store.delete(id));
}
