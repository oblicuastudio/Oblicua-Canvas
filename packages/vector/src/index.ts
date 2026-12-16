/**
 * @oblicua-canvas/vector
 *
 * Geometría de formas y redes vectoriales en una representación neutral (comandos de path),
 * que comparten el render y la exportación. La edición de redes, el hit-testing de curvas
 * Desde H8 también edita redes (pluma, puntos), aplana formas y lee SVG; las booleanas
 * (PathOps) llegan en la Fase 2 (docs/arquitectura.md §4.8, ADR 0025).
 */

export {
  type Cubic,
  cubicBounds,
  cubicPoint,
  exactPathBounds,
  lineAsCubic,
  nearestOnCubic,
  splitCubic,
} from './bezier';
export { booleanResult, nodeAreas, type PathBoolean } from './boolean';
export {
  type FlattenNodesArgs,
  flattenNodes,
  type PasteSvgArgs,
  pasteSvg,
  type SetVectorNetworkArgs,
  setVectorNetwork,
  shapeOutline,
} from './commands';
export {
  addRegion,
  addSegment,
  addVertex,
  deleteVertices,
  emptyNetwork,
  insertVertex,
  moveVertices,
  nearestSegment,
  nearestVertex,
  networkBounds,
  normalizeNetwork,
  pathToNetwork,
  segmentCurve,
  segmentsAt,
  setTangent,
  tangentAt,
  toggleVertexCurve,
} from './edit';
export { faceAt, type NetworkFace, networkFaces, toggleFaceFill } from './faces';
export {
  type CreateFreehandArgs,
  createFreehand,
  type FreehandKind,
  freehandKind,
  simplifyStroke,
  smoothNetwork,
  WHITEBOARD_DATA,
} from './freehand';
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
export { type CreateStampArgs, createStamp, stampIconNetwork } from './stamps';
export {
  arcToCubics,
  parseSvg,
  parseSvgColor,
  parseSvgPath,
  type SvgShape,
  scaleSvgShapes,
} from './svg';
