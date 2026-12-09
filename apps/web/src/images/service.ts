import type { DocumentStore, NodeId, PlacedImage } from '@oblicua-canvas/core';
import type { ImageLibrary } from '@oblicua-canvas/renderer';
import { type AssetStore, assetStore, imageKeysOf, sniffImageType } from './assets';

/**
 * Une el almacén de assets con las imágenes decodificadas del render: carga las que usa un
 * documento y agrega las nuevas (pegadas, soltadas o elegidas).
 */
export class ImageService {
  readonly library: ImageLibrary;
  private readonly store: AssetStore;
  private readonly loading = new Map<string, Promise<void>>();

  constructor(library: ImageLibrary, store: AssetStore = assetStore) {
    this.library = library;
    this.store = store;
  }

  /** Carga en segundo plano las imágenes de los nodos (o de todo el documento) que faltan. */
  ensureDocument(doc: DocumentStore, ids?: Iterable<NodeId>): Promise<void> {
    const missing = [...imageKeysOf(doc, ids)].filter(
      (key) => !this.library.has(key) && !this.library.hasFailed(key),
    );
    return Promise.all(missing.map((key) => this.load(key))).then(() => undefined);
  }

  /**
   * Guarda una imagen (de un archivo, del portapapeles o soltada) y la decodifica. Devuelve
   * lo necesario para colocarla, o `undefined` si no es una imagen que se pueda mostrar.
   */
  async importImage(blob: Blob & { name?: string }): Promise<PlacedImage | undefined> {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const mime = sniffImageType(bytes) ?? blob.type;
    if (!mime.startsWith('image/')) return undefined;
    const asset = await this.store.put(bytes, mime);
    if (!this.library.add(asset, bytes)) return undefined;
    const size = this.library.sizeOf(asset);
    if (!size) return undefined;
    const name = (blob.name ?? '').replace(/\.[^.]+$/, '');
    return { asset, width: size.width, height: size.height, name };
  }

  /** Agrega bytes que ya tienen clave (los de un archivo abierto). */
  async addAsset(key: string, bytes: Uint8Array, mime: string): Promise<void> {
    await this.store.put(bytes, mime);
    this.library.add(key, bytes);
  }

  private load(key: string): Promise<void> {
    let pending = this.loading.get(key);
    if (!pending) {
      pending = this.store.get(key).then((asset) => {
        if (asset) this.library.add(key, asset.bytes);
        this.loading.delete(key);
      });
      this.loading.set(key, pending);
    }
    return pending;
  }
}
