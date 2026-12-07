/**
 * @oblik/renderer
 *
 * Render del lienzo: una escena neutral derivada del documento (sin tipos de Skia), un
 * índice espacial por página, la cámara y el backend CanvasKit (Skia) sobre WebGL2.
 *
 * Arquitectura: docs/arquitectura.md §4.5 y ADR 0007 / 0020.
 */
export * from './camera';
export { type CanvasKit, type LoadOptions, loadCanvasKit } from './canvaskit/load';
export { decodeImage, encodePng, MAX_RASTER_SIZE } from './canvaskit/raster';
export { CanvasKitRenderer, type CanvasKitRendererOptions } from './canvaskit/renderer';
export {
  EMPTY_OVERLAY,
  type FrameStats,
  HANDLE_SIZE,
  type Overlay,
  outlineOf,
  type RasterImage,
  type RasterRequest,
  type RenderBackend,
  type Renderer,
} from './renderer';
export { buildItem, TEXT_PLACEHOLDER_OPACITY } from './scene/build';
export { hitsItem, hitTest, sortTopmostFirst } from './scene/hit';
export { Scene } from './scene/scene';
export type * from './scene/types';
export { SpatialIndex } from './spatial/index';
