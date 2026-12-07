import type { CanvasKit, Image } from 'canvaskit-wasm';

/**
 * Imágenes decodificadas por Skia, por clave de asset (el SHA-256 de sus bytes). El editor
 * las agrega a medida que llegan (del almacén del dispositivo, de un archivo o al pegarlas);
 * quien dibuja pide la imagen por su clave y, si todavía no está, muestra un lugar vacío.
 *
 * Como `FontLibrary`, avisa cuando llegan imágenes nuevas, así la escena rehace los nodos
 * que las usan.
 */
export class ImageLibrary {
  private readonly ck: CanvasKit;
  private readonly images = new Map<string, Image>();
  private readonly failed = new Set<string>();
  private readonly listeners = new Set<(keys: ReadonlySet<string>) => void>();
  private pending = new Set<string>();
  private notifyScheduled = false;

  constructor(ck: CanvasKit) {
    this.ck = ck;
  }

  /** Decodifica y guarda la imagen. Devuelve si se pudo decodificar. */
  add(key: string, bytes: Uint8Array): boolean {
    if (this.images.has(key)) return true;
    const image = this.ck.MakeImageFromEncoded(bytes);
    if (!image) {
      this.failed.add(key);
      return false;
    }
    this.failed.delete(key);
    this.images.set(key, image);
    this.pending.add(key);
    this.scheduleNotify();
    return true;
  }

  get(key: string): Image | undefined {
    return this.images.get(key);
  }

  has(key: string): boolean {
    return this.images.has(key);
  }

  /** Se intentó decodificar y no se pudo (formato no soportado o bytes rotos). */
  hasFailed(key: string): boolean {
    return this.failed.has(key);
  }

  sizeOf(key: string): { width: number; height: number } | undefined {
    const image = this.images.get(key);
    return image ? { width: image.width(), height: image.height() } : undefined;
  }

  /** Avisa (una vez por tanda, al terminar la tarea actual) qué imágenes llegaron. */
  onChange(listener: (keys: ReadonlySet<string>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    for (const image of this.images.values()) image.delete();
    this.images.clear();
    this.listeners.clear();
  }

  private scheduleNotify(): void {
    if (this.notifyScheduled) return;
    this.notifyScheduled = true;
    queueMicrotask(() => {
      this.notifyScheduled = false;
      const keys = this.pending;
      this.pending = new Set();
      for (const listener of this.listeners) listener(keys);
    });
  }
}
