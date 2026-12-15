import type { CanvasKit, Image } from 'canvaskit-wasm';

/**
 * Imágenes decodificadas por Skia, por clave de asset (el SHA-256 de sus bytes). El editor
 * las agrega a medida que llegan (del almacén del dispositivo, de un archivo o al pegarlas);
 * quien dibuja pide la imagen por su clave y, si todavía no está, muestra un lugar vacío.
 *
 * Como `FontLibrary`, avisa cuando llegan imágenes nuevas, así la escena rehace los nodos
 * que las usan.
 */
/**
 * Lado más largo de una imagen en memoria para dibujarla (ADR 0077). Una foto de 4000 × 3000
 * ocupa 48 MB decodificada y hace lento cada cuadro; a 2048 px se ve igual en pantalla y ocupa
 * un cuarto. El archivo conserva los bytes originales (el SVG los exporta tal cual).
 */
export const MAX_IMAGE_SIDE = 2048;

export class ImageLibrary {
  private readonly ck: CanvasKit;
  private readonly images = new Map<string, Image>();
  /** Tamaño real de cada imagen (antes de achicarla para dibujar). */
  private readonly natural = new Map<string, { width: number; height: number }>();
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
    const decoded = this.ck.MakeImageFromEncoded(bytes);
    if (!decoded) {
      this.failed.add(key);
      return false;
    }
    this.failed.delete(key);
    this.natural.set(key, { width: decoded.width(), height: decoded.height() });
    this.images.set(key, this.shrink(decoded));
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

  /** El tamaño real de la imagen (no el de la copia achicada para dibujar). */
  sizeOf(key: string): { width: number; height: number } | undefined {
    return this.natural.get(key);
  }

  /**
   * Una copia de a lo sumo `MAX_IMAGE_SIDE` de lado, ya decodificada (la original se libera).
   * Las imágenes chicas quedan como están.
   */
  private shrink(image: Image): Image {
    const width = image.width();
    const height = image.height();
    const scale = MAX_IMAGE_SIDE / Math.max(width, height);
    if (scale >= 1) return image;
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const surface = this.ck.MakeSurface(w, h);
    if (!surface) return image;
    try {
      const canvas = surface.getCanvas();
      canvas.clear(this.ck.TRANSPARENT);
      const paint = new this.ck.Paint();
      canvas.drawImageRectOptions(
        image,
        this.ck.XYWHRect(0, 0, width, height),
        this.ck.XYWHRect(0, 0, w, h),
        this.ck.FilterMode.Linear,
        this.ck.MipmapMode.Linear,
        paint,
      );
      paint.delete();
      surface.flush();
      const snapshot = surface.makeImageSnapshot();
      // Con mipmaps: al ver la imagen chica (alejado) no se recalcula cuadro a cuadro.
      const small = snapshot.makeCopyWithDefaultMipmaps();
      snapshot.delete();
      image.delete();
      return small;
    } finally {
      surface.delete();
    }
  }

  /** Avisa (una vez por tanda, al terminar la tarea actual) qué imágenes llegaron. */
  onChange(listener: (keys: ReadonlySet<string>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    for (const image of this.images.values()) image.delete();
    this.images.clear();
    this.natural.clear();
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
