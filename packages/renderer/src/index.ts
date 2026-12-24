/**
 * @oblicua-canvas/renderer
 *
 * Render del lienzo: una escena neutral derivada del documento (sin tipos de Skia), un
 * índice espacial por página, la cámara y el backend CanvasKit (Skia) sobre WebGL2.
 *
 * Arquitectura: docs/arquitectura.md §4.5 y ADR 0007 / 0020.
 */
export * from './camera';
export { ImageLibrary } from './canvaskit/images';
export { type CanvasKit, type LoadOptions, loadCanvasKit } from './canvaskit/load';
export { canvasKitPathBoolean, fromSkPath } from './canvaskit/pathops';
export { decodeImage, encodePng, MAX_RASTER_SIZE, rasterizeNodes } from './canvaskit/raster';
export { CanvasKitRenderer, type CanvasKitRendererOptions } from './canvaskit/renderer';
export {
  EMPTY_OVERLAY,
  type FrameStats,
  HANDLE_SIZE,
  LABEL_FONT_SIZE,
  type Overlay,
  type OverlayConnectors,
  type OverlayLabel,
  type OverlayLayoutGuide,
  type OverlayMeasure,
  type OverlayVectorEdit,
  outlineOf,
  PIXEL_GRID_ZOOM,
  type RasterImage,
  type RasterRequest,
  type RenderBackend,
  type Renderer,
  type ViewOptions,
} from './renderer';
export {
  buildItem,
  effectBounds,
  effectsOf,
  imageColorMatrix,
  imageMatrix,
} from './scene/build';
export { hitsItem, hitTest, sectionsAt, sortTopmostFirst } from './scene/hit';
export { Scene, type SceneOptions } from './scene/scene';
export type * from './scene/types';
export {
  connectorGeometry,
  connectorPolyline,
  shapeOutline,
  shapeWithTextGeometry,
} from './scene/whiteboard-shapes';
export { SpatialIndex } from './spatial/index';
export { applyCase, lineHeightPx, ordinal, sceneTextOf } from './text/content';
export {
  disposeLayout,
  type LabelStyle,
  type MeasurableText,
  type TextBlock,
  TextEngine,
  type TextLayout,
  type TextLayouter,
  type TextMarker,
} from './text/engine';
export {
  FALLBACK_FAMILY,
  type FontFace,
  type FontFile,
  FontLibrary,
  familyKey,
  type ResolvedFace,
  type WeightRange,
} from './text/fonts';
export {
  type Caret,
  paragraphAt,
  TextGeometry,
  type TextLine,
  wordAt,
  wordBoundary,
} from './text/geometry';
