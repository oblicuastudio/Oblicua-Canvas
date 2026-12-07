/**
 * @oblik/vector
 *
 * Geometría de formas y redes vectoriales en una representación neutral (comandos de path),
 * que comparten el render y la exportación. La edición de redes, el hit-testing de curvas
 * y las booleanas (PathOps inyectado) llegan en el hito H8 (docs/arquitectura.md §4.8).
 */
export {
  distanceToPath,
  distanceToSegment,
  fitRadii,
  flattenPath,
  type Polyline,
  pointInEllipse,
  pointInPath,
  pointInRoundedRect,
} from './hit';
export { networkOutline, networkRegions } from './network';
export {
  type FillRule,
  type PathCommand,
  type PathData,
  pathBounds,
  pathToSvg,
  transformPath,
} from './path';
export {
  closedPolyline,
  ellipsePath,
  polygonPoints,
  roundedPolyline,
  roundedRectPath,
  starPoints,
} from './shapes';
