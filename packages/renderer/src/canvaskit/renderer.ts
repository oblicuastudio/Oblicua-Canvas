import type { NodeId } from '@oblicua-canvas/core';
import type {
  CanvasKit,
  GrDirectContext,
  SkPicture,
  Surface,
  WebGLContextHandle,
} from 'canvaskit-wasm';
import { type Camera, DEFAULT_CAMERA, viewMatrix, visibleRect } from '../camera';
import {
  EMPTY_OVERLAY,
  type FrameStats,
  type Overlay,
  PIXEL_GRID_ZOOM,
  type RasterImage,
  type RasterRequest,
  type RenderBackend,
  type Renderer,
  type ViewOptions,
} from '../renderer';
import type { Scene } from '../scene/scene';
import type { RGBA, SceneChanges } from '../scene/types';
import type { TextEngine } from '../text/engine';
import { toSkColor, toSkMatrix } from './convert';
import { SceneDrawer } from './drawer';
import type { ImageLibrary } from './images';
import { rasterizeNodes, rasterizePage } from './raster';

type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

/**
 * Tiempo sin cambios del documento a partir del cual la página se graba como `Picture`
 * (docs/arquitectura.md §4.5, paso 3; ADR 0027).
 */
const PICTURE_IDLE_MS = 200;
/** Margen alrededor del contenido de la página al grabarla (trazos, textos que desbordan). */
const PICTURE_MARGIN = 64;
/**
 * Por debajo de este zoom se usa una segunda grabación, con el texto diminuto como bloques:
 * rasterizar miles de letras de 3 px en cada cuadro es lo más caro de alejarse.
 */
const DETAIL_ZOOM = 0.3;

/** Color de las líneas del modo contornos y de la grilla de píxeles. */
const OUTLINE_LIGHT: RGBA = { r: 0.92, g: 0.92, b: 0.95, a: 1 };
const OUTLINE_DARK: RGBA = { r: 0.1, g: 0.1, b: 0.12, a: 1 };
const PIXEL_GRID: RGBA = { r: 0.5, g: 0.5, b: 0.55, a: 0.35 };
/** Lado máximo de la imagen intermedia de la vista previa de píxeles. */
const PIXEL_PREVIEW_MAX = 4096;

export interface CanvasKitRendererOptions {
  /** Pide un cuadro al navegador. Por defecto, `requestAnimationFrame`. */
  requestFrame?: (callback: () => void) => unknown;
  /** Se llama después de cada cuadro dibujado (mediciones de rendimiento). */
  onFrame?: (stats: FrameStats) => void;
  /** Usar siempre la superficie por CPU (pruebas, o si WebGL funciona mal). */
  forceCpu?: boolean;
  /**
   * Grabar la página quieta como `Picture` y reproducirla al desplazar y hacer zoom (por
   * defecto, sí). Las pruebas que comparan cuadros pueden apagarlo.
   */
  pictureCache?: boolean;
  now?: () => number;
  /** Motor de texto (fuentes y párrafos). Sin él, los textos no se dibujan. */
  text?: TextEngine;
  /** Imágenes decodificadas. Sin ellas, los rellenos de imagen se ven como un lugar vacío. */
  images?: ImageLibrary;
}

/**
 * Render con CanvasKit. Dibuja sobre WebGL2 y, si no hay WebGL, con una superficie por CPU.
 * Solo dibuja cuando algo cambió (documento, cámara, selección o tamaño): el cuadro se pide
 * bajo demanda y varios cambios seguidos se juntan en uno.
 */
export class CanvasKitRenderer implements Renderer {
  private readonly ck: CanvasKit;
  private readonly scene: Scene;
  private readonly drawer: SceneDrawer;
  private readonly requestFrame: (callback: () => void) => unknown;
  private readonly onFrame: ((stats: FrameStats) => void) | undefined;
  private readonly forceCpu: boolean;
  private readonly now: () => number;

  private canvas: RenderCanvas | undefined;
  private gl: { handle: WebGLContextHandle; context: GrDirectContext } | undefined;
  private surface: Surface | undefined;
  private surfaceKind: RenderBackend | undefined;
  private contextLost = false;

  private page: NodeId | undefined;
  private camera: Camera = DEFAULT_CAMERA;
  private overlay: Overlay = EMPTY_OVERLAY;
  private view: ViewOptions = {};
  private viewport = { width: 0, height: 0, pixelRatio: 1 };
  private dirty = true;
  private scheduled = false;
  private disposed = false;
  private readonly pictureCache: boolean;
  /** La página grabada, con cuántos nodos tiene (para las estadísticas). */
  private picture: { page: NodeId; picture: SkPicture; nodes: number } | undefined;
  /** La misma página con menos detalle, para el zoom muy alejado. */
  private farPicture: { page: NodeId; picture: SkPicture } | undefined;
  private lastChange = Number.NEGATIVE_INFINITY;
  private recordTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(ck: CanvasKit, scene: Scene, options: CanvasKitRendererOptions = {}) {
    this.ck = ck;
    this.scene = scene;
    this.drawer = new SceneDrawer(ck, scene, options.text, options.images);
    this.requestFrame =
      options.requestFrame ??
      ((callback) =>
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame(callback)
          : setTimeout(callback, 16));
    this.onFrame = options.onFrame;
    this.forceCpu = options.forceCpu ?? false;
    this.pictureCache = options.pictureCache ?? true;
    this.now = options.now ?? (() => performance.now());
  }

  get backend(): RenderBackend | undefined {
    return this.surface ? this.surfaceKind : undefined;
  }

  attach(canvas: RenderCanvas): void {
    this.detach();
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.createSurface();
    this.scheduleRecord();
    this.invalidate();
  }

  resize(width: number, height: number, pixelRatio: number): void {
    const next = { width, height, pixelRatio };
    const same =
      next.width === this.viewport.width &&
      next.height === this.viewport.height &&
      next.pixelRatio === this.viewport.pixelRatio;
    if (same && this.surface) return;
    this.viewport = next;
    if (this.canvas) {
      this.canvas.width = Math.max(1, Math.round(width * pixelRatio));
      this.canvas.height = Math.max(1, Math.round(height * pixelRatio));
      this.releaseSurface();
      this.createSurface();
    }
    this.invalidate();
  }

  setPage(page: NodeId): void {
    if (page === this.page) return;
    this.page = page;
    this.dropPicture();
    this.scheduleRecord();
    this.invalidate();
  }

  setCamera(camera: Camera): void {
    if (
      camera.x === this.camera.x &&
      camera.y === this.camera.y &&
      camera.zoom === this.camera.zoom
    ) {
      return;
    }
    this.camera = camera;
    this.invalidate();
  }

  setOverlay(overlay: Overlay): void {
    if (overlay === this.overlay) return;
    this.overlay = overlay;
    this.invalidate();
  }

  setViewOptions(options: ViewOptions): void {
    const same =
      Boolean(options.outlines) === Boolean(this.view.outlines) &&
      Boolean(options.pixelPreview) === Boolean(this.view.pixelPreview) &&
      Boolean(options.pixelGrid) === Boolean(this.view.pixelGrid) &&
      Boolean(options.dots) === Boolean(this.view.dots) &&
      JSON.stringify(options.canvasColor) === JSON.stringify(this.view.canvasColor);
    this.view = options;
    if (!same) this.invalidate();
  }

  update(changes: SceneChanges): void {
    this.drawer.invalidate(changes);
    if (changes.updated.size > 0 || changes.removed.size > 0 || changes.pages) {
      // Mientras se edita se dibuja directo; la página se vuelve a grabar cuando se calma.
      this.dropPicture();
      this.lastChange = this.now();
      this.scheduleRecord();
      this.invalidate();
    }
  }

  frame(): FrameStats | undefined {
    if (!this.dirty || !this.surface || this.disposed) return undefined;
    const start = this.now();
    const canvas = this.surface.getCanvas();
    const page = this.page === undefined ? undefined : this.scene.page(this.page);
    const background = page ? (this.view.canvasColor ?? page.background) : undefined;
    canvas.clear(background ? toSkColor(this.ck, background) : this.ck.TRANSPARENT);
    const matrix = viewMatrix(this.camera, this.viewport.pixelRatio);
    if (page && this.view.dots) this.drawDots(canvas, matrix);
    let visible = 0;
    const picture = this.picture;
    const outline = this.view.outlines && background ? outlineColorFor(background) : undefined;
    const pixels = this.view.pixelPreview === true && this.camera.zoom > 1;
    if (page && pixels) {
      visible = this.drawPixelPreview(
        canvas,
        page.id,
        background ?? page.background,
        matrix,
        outline,
      );
    } else if (page && outline) {
      // Los contornos se dibujan directo: la grabación de la página es la versión normal.
      visible = this.drawer.drawPage(
        canvas,
        page.id,
        matrix,
        visibleRect(this.camera, this.viewport),
        { outline },
      );
    } else if (page && picture && picture.page === page.id) {
      // La página quieta: una sola llamada, Skia la reproduce (y descarta lo que no se ve).
      const far = this.camera.zoom < DETAIL_ZOOM ? this.farPicture : undefined;
      if (this.camera.zoom < DETAIL_ZOOM && !far) this.scheduleFarRecord();
      canvas.save();
      canvas.concat(toSkMatrix(matrix));
      canvas.drawPicture((far && far.page === page.id ? far : picture).picture);
      canvas.restore();
      visible = picture.nodes;
    } else if (page) {
      visible = this.drawer.drawPage(
        canvas,
        page.id,
        matrix,
        visibleRect(this.camera, this.viewport),
      );
    }
    if (this.view.pixelGrid && this.camera.zoom >= PIXEL_GRID_ZOOM)
      this.drawPixelGrid(canvas, matrix);
    this.drawer.drawOverlay(canvas, this.overlay, matrix, this.viewport.pixelRatio);
    this.surface.flush();
    this.dirty = false;
    const stats: FrameStats = { drawMs: this.now() - start, visible };
    this.onFrame?.(stats);
    return stats;
  }

  rasterize(request: RasterRequest): RasterImage {
    return rasterizePage(this.ck, this.scene, this.drawer, request);
  }

  rasterizeNodes(ids: readonly NodeId[], scale = 1): RasterImage | undefined {
    return rasterizeNodes(this.ck, this.drawer, ids, scale);
  }

  dispose(): void {
    if (this.disposed) return;
    if (this.recordTimer !== undefined) clearTimeout(this.recordTimer);
    if (this.farTimer !== undefined) clearTimeout(this.farTimer);
    this.dropPicture();
    this.detach();
    this.drawer.dispose();
    this.disposed = true;
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  /**
   * Vista previa de píxeles (H35): la parte visible se dibuja a un píxel por unidad del
   * documento y se amplía sin suavizar, para ver cómo queda a 1x.
   */
  private drawPixelPreview(
    canvas: ReturnType<Surface['getCanvas']>,
    page: NodeId,
    background: RGBA,
    matrix: readonly number[],
    outline: RGBA | undefined,
  ): number {
    const ck = this.ck;
    const view = visibleRect(this.camera, this.viewport);
    const x0 = Math.floor(view.x);
    const y0 = Math.floor(view.y);
    const width = Math.min(PIXEL_PREVIEW_MAX, Math.ceil(view.x + view.width) - x0);
    const height = Math.min(PIXEL_PREVIEW_MAX, Math.ceil(view.y + view.height) - y0);
    if (width <= 0 || height <= 0 || !this.surface) return 0;
    const offscreen = this.surface.makeSurface({
      width,
      height,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Premul,
      colorSpace: ck.ColorSpace.SRGB,
    });
    if (!offscreen) return 0;
    let visible = 0;
    try {
      const target = offscreen.getCanvas();
      target.clear(toSkColor(ck, background));
      const rect = { x: x0, y: y0, width, height };
      const picture = this.picture;
      if (!outline && picture && picture.page === page) {
        target.save();
        target.translate(-x0, -y0);
        target.drawPicture(picture.picture);
        target.restore();
        visible = picture.nodes;
      } else {
        visible = this.drawer.drawPage(target, page, [1, 0, 0, 1, -x0, -y0], rect, { outline });
      }
      const image = offscreen.makeImageSnapshot();
      canvas.save();
      canvas.concat(toSkMatrix(matrix as [number, number, number, number, number, number]));
      canvas.drawImageOptions(image, x0, y0, ck.FilterMode.Nearest, ck.MipmapMode.None, null);
      canvas.restore();
      image.delete();
    } finally {
      offscreen.delete();
    }
    return visible;
  }

  /**
   * Puntos de pizarra: una grilla en la página que se agranda o se achica de a dos para que en
   * la pantalla los puntos queden entre 16 y 32 píxeles de distancia.
   */
  private drawDots(canvas: ReturnType<Surface['getCanvas']>, matrix: readonly number[]): void {
    const ck = this.ck;
    const view = visibleRect(this.camera, this.viewport);
    const scale = matrix[0] as number;
    const ratio = this.viewport.pixelRatio;
    let step = 24;
    while (step * scale < 16 * ratio) step *= 2;
    while (step * scale > 32 * ratio && step > 3) step /= 2;
    const paint = new ck.Paint();
    try {
      paint.setAntiAlias(true);
      paint.setColor(toSkColor(ck, DOT_COLOR));
      const radius = 1.1 * ratio;
      const offsetX = matrix[4] as number;
      const offsetY = matrix[5] as number;
      for (let x = Math.floor(view.x / step) * step; x <= view.x + view.width; x += step) {
        const sx = x * scale + offsetX;
        for (let y = Math.floor(view.y / step) * step; y <= view.y + view.height; y += step) {
          canvas.drawCircle(sx, y * scale + offsetY, radius, paint);
        }
      }
    } finally {
      paint.delete();
    }
  }

  /** Una línea por cada píxel del documento, nítida en la pantalla (desde 800 %). */
  private drawPixelGrid(canvas: ReturnType<Surface['getCanvas']>, matrix: readonly number[]): void {
    const ck = this.ck;
    const view = visibleRect(this.camera, this.viewport);
    const scale = matrix[0] as number;
    const offsetX = matrix[4] as number;
    const offsetY = matrix[5] as number;
    const paint = new ck.Paint();
    try {
      paint.setStyle(ck.PaintStyle.Stroke);
      paint.setStrokeWidth(1);
      paint.setAntiAlias(false);
      paint.setColor(toSkColor(ck, PIXEL_GRID));
      const width = this.viewport.width * this.viewport.pixelRatio;
      const height = this.viewport.height * this.viewport.pixelRatio;
      for (let x = Math.ceil(view.x); x <= view.x + view.width; x++) {
        const sx = Math.round(x * scale + offsetX) + 0.5;
        canvas.drawLine(sx, 0, sx, height, paint);
      }
      for (let y = Math.ceil(view.y); y <= view.y + view.height; y++) {
        const sy = Math.round(y * scale + offsetY) + 0.5;
        canvas.drawLine(0, sy, width, sy, paint);
      }
    } finally {
      paint.delete();
    }
  }

  /** Graba la página cuando el documento lleva `PICTURE_IDLE_MS` sin cambios. */
  private scheduleRecord(): void {
    if (!this.pictureCache || this.disposed || !this.canvas) return;
    if (this.recordTimer !== undefined) clearTimeout(this.recordTimer);
    this.recordTimer = setTimeout(() => {
      this.recordTimer = undefined;
      const idle = this.now() - this.lastChange;
      if (idle < PICTURE_IDLE_MS) {
        this.scheduleRecord();
        return;
      }
      this.recordPicture();
    }, PICTURE_IDLE_MS);
  }

  private recordPicture(): void {
    const page = this.page;
    if (page === undefined || this.disposed) return;
    const content = this.scene.contentBounds(page);
    if (!content) return;
    const ck = this.ck;
    const bounds = {
      x: content.x - PICTURE_MARGIN,
      y: content.y - PICTURE_MARGIN,
      width: content.width + PICTURE_MARGIN * 2,
      height: content.height + PICTURE_MARGIN * 2,
    };
    const recorder = new ck.PictureRecorder();
    try {
      const canvas = recorder.beginRecording(
        ck.XYWHRect(bounds.x, bounds.y, bounds.width, bounds.height),
      );
      const nodes = this.drawer.drawPage(canvas, page, [1, 0, 0, 1, 0, 0], bounds);
      this.dropPicture();
      this.picture = { page, picture: recorder.finishRecordingAsPicture(), nodes };
    } finally {
      recorder.delete();
    }
    this.invalidate();
  }

  private dropPicture(): void {
    this.picture?.picture.delete();
    this.picture = undefined;
    this.farPicture?.picture.delete();
    this.farPicture = undefined;
  }

  private farTimer: ReturnType<typeof setTimeout> | undefined;

  /** Graba la versión con menos detalle (la primera vez que hace falta, fuera del cuadro). */
  private scheduleFarRecord(): void {
    if (this.farTimer !== undefined) return;
    this.farTimer = setTimeout(() => {
      this.farTimer = undefined;
      const page = this.page;
      const content = page === undefined ? undefined : this.scene.contentBounds(page);
      if (page === undefined || !content || !this.picture || this.disposed) return;
      const ck = this.ck;
      const recorder = new ck.PictureRecorder();
      try {
        const bounds = {
          x: content.x - PICTURE_MARGIN,
          y: content.y - PICTURE_MARGIN,
          width: content.width + PICTURE_MARGIN * 2,
          height: content.height + PICTURE_MARGIN * 2,
        };
        const canvas = recorder.beginRecording(
          ck.XYWHRect(bounds.x, bounds.y, bounds.width, bounds.height),
        );
        this.drawer.drawPage(canvas, page, [1, 0, 0, 1, 0, 0], bounds, {
          greekScale: DETAIL_ZOOM,
        });
        this.farPicture?.picture.delete();
        this.farPicture = { page, picture: recorder.finishRecordingAsPicture() };
      } finally {
        recorder.delete();
      }
      this.invalidate();
    }, 0);
  }

  private invalidate(): void {
    this.dirty = true;
    if (this.scheduled || this.disposed || !this.surface) return;
    this.scheduled = true;
    this.requestFrame(() => {
      this.scheduled = false;
      this.frame();
    });
  }

  private createSurface(): void {
    const canvas = this.canvas;
    if (!canvas || this.contextLost || this.disposed) return;
    if (!this.forceCpu) {
      this.gl ??= this.createGlContext(canvas);
      if (this.gl) {
        const surface = this.ck.MakeOnScreenGLSurface(
          this.gl.context,
          canvas.width,
          canvas.height,
          this.ck.ColorSpace.SRGB,
        );
        if (surface) {
          this.surface = surface;
          this.surfaceKind = 'webgl';
          return;
        }
      }
    }
    // Un lienzo que ya tiene contexto WebGL no puede dar uno 2D: el respaldo por CPU
    // solo funciona si WebGL falló desde el principio.
    const surface = this.gl ? null : this.ck.MakeSWCanvasSurface(canvas);
    if (surface) {
      this.surface = surface;
      this.surfaceKind = 'cpu';
    }
  }

  private createGlContext(
    canvas: RenderCanvas,
  ): { handle: WebGLContextHandle; context: GrDirectContext } | undefined {
    const handle = this.ck.GetWebGLContext(canvas, {
      antialias: 0,
      depth: 0,
      stencil: 8,
      majorVersion: 2,
      preserveDrawingBuffer: 0,
    });
    if (!handle) return undefined;
    const context = this.ck.MakeWebGLContext(handle);
    if (!context) {
      this.ck.deleteContext(handle);
      return undefined;
    }
    return { handle, context };
  }

  private releaseSurface(): void {
    try {
      this.surface?.delete();
    } catch {
      // Con el contexto perdido, la superficie ya no es válida.
    }
    this.surface = undefined;
  }

  private releaseContext(): void {
    if (!this.gl) return;
    try {
      this.gl.context.delete();
      this.ck.deleteContext(this.gl.handle);
    } catch {
      // Idem: el contexto pudo haberse perdido.
    }
    this.gl = undefined;
  }

  private detach(): void {
    this.releaseSurface();
    this.releaseContext();
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }
    this.canvas = undefined;
  }

  private readonly handleContextLost = (event: Event): void => {
    // Sin preventDefault el navegador no intenta restaurar el contexto.
    event.preventDefault();
    this.contextLost = true;
    this.surface = undefined;
    this.gl = undefined;
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.createSurface();
    this.invalidate();
  };
}

/** Contorno claro sobre fondos oscuros y oscuro sobre fondos claros. */
/** Puntos de la pizarra: grises suaves sobre el lienzo claro. */
const DOT_COLOR: RGBA = { r: 0.36, g: 0.34, b: 0.42, a: 0.22 };

function outlineColorFor(background: RGBA): RGBA {
  const luminance = 0.2126 * background.r + 0.7152 * background.g + 0.0722 * background.b;
  return luminance < 0.5 ? OUTLINE_LIGHT : OUTLINE_DARK;
}
