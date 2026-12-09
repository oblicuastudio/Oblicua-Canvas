/**
 * @oblicua-canvas/format
 *
 * Formato abierto de Oblicua Canvas: esquema, tipos, validación, migraciones y lectura/escritura.
 * Es el SDK público para leer y escribir documentos desde código: no depende del editor,
 * del DOM ni de librerías de render.
 *
 * Especificación: docs/formato/README.md
 */
export * from './catalog';
export {
  isZip,
  LEGACY_MIMES,
  OBLICUA_MIME,
  type OblicuaManifest,
  type ReadOblicuaResult,
  readOblicua,
  readOblicuaAny,
  type WriteOblicuaOptions,
  writeOblicua,
} from './container';
export {
  type ParseOptions,
  type ParseResult,
  parseOblicua,
  parseOblicuaJson,
  serializeOblicuaJson,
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
