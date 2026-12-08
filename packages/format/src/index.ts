/**
 * @oblik/format
 *
 * Formato abierto de Oblik: esquema, tipos, validación, migraciones y lectura/escritura.
 * Es el SDK público para leer y escribir documentos desde código: no depende del editor,
 * del DOM ni de librerías de render.
 *
 * Especificación: docs/formato/README.md
 */
export * from './catalog';
export {
  isZip,
  OBLIK_MIME,
  type OblikManifest,
  type ReadOblikResult,
  readOblik,
  readOblikAny,
  type WriteOblikOptions,
  writeOblik,
} from './container';
export {
  type ParseOptions,
  type ParseResult,
  parseOblik,
  parseOblikJson,
  serializeOblikJson,
} from './io';
export * from './issues';
export {
  cloneJson,
  isPlainObject,
  type JsonObject,
  type JsonValue,
  jsonEqual,
  restoreUnknownFields,
} from './json';
export { buildJsonSchema } from './json-schema';
export * from './migrations';
export * from './schema/comments';
export * from './schema/effect';
export * from './schema/file';
export * from './schema/layout';
export * from './schema/nodes';
export * from './schema/paint';
export {
  BlendMode,
  Color,
  Id,
  identity,
  Point,
  Size,
  Transform,
} from './schema/primitives';
export * from './schema/prototype';
export * from './schema/text';
export * from './schema/variables';
export * from './schema/vector';
export { validateReferences } from './validate';
