import type { NodeId } from '@oblik/core';
import type { CanvasKit, GrDirectContext, Surface, WebGLContextHandle } from 'canvaskit-wasm';
import { type Camera, DEFAULT_CAMERA, viewMatrix, visibleRect } from '../camera';
import {
  EMPTY_OVERLAY,
  type FrameStats,
  type Overlay,
  type RasterImage,
  type RasterRequest,
  type RenderBackend,
  type Renderer,
} from '../renderer';
import type { Scene } from '../scene/scene';
import type { SceneChanges } from '../scene/types';
import type { TextEngine } from '../text/engine';
import { toSkColor } from './convert';
import { SceneDrawer } from './drawer';
import { rasterizeNodes, rasterizePage } from './raster';

type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface CanvasKitRendererOptions {
  /** Pide un cuadro al navegador. Por defecto, `requestAnimationFrame`. */
  requestFrame?: (callback: () => void) => unknown;
  /** Se llama después de cada cuadro dibujado (mediciones de rendimiento). */
  onFrame?: (stats: FrameStats) => void;
  /** Usar siempre la superficie por CPU (pruebas, o si WebGL funciona mal). */
  forceCpu?: boolean;
  now?: () => number;
  /** Motor de texto (fuentes y párrafos). Sin él, los textos no se dibujan. */
  text?: TextEngine;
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
  private viewport = { width: 0, height: 0, pixelRatio: 1 };
  private dirty = true;
  private scheduled = false;
  private disposed = false;

  constructor(ck: CanvasKit, scene: Scene, options: CanvasKitRendererOptions = {}) {
    this.ck = ck;
    this.scene = scene;
    this.drawer = new SceneDrawer(ck, scene, options.text);
    this.requestFrame =
      options.requestFrame ??
      ((callback) =>
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame(callback)
          : setTimeout(callback, 16));
    this.onFrame = options.onFrame;
    this.forceCpu = options.forceCpu ?? false;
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

  update(changes: SceneChanges): void {
    this.drawer.invalidate(changes);
    if (changes.updated.size > 0 || changes.removed.size > 0 || changes.pages) this.invalidate();
  }

  frame(): FrameStats | undefined {
    if (!this.dirty || !this.surface || this.disposed) return undefined;
    const start = this.now();
    const canvas = this.surface.getCanvas();
    const page = this.page === undefined ? undefined : this.scene.page(this.page);
    canvas.clear(page ? toSkColor(this.ck, page.background) : this.ck.TRANSPARENT);
    const matrix = viewMatrix(this.camera, this.viewport.pixelRatio);
    const visible = page
      ? this.drawer.drawPage(canvas, page.id, matrix, visibleRect(this.camera, this.viewport))
      : 0;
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
    this.detach();
    this.drawer.dispose();
    this.disposed = true;
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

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
