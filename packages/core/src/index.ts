/**
 * @oblicua-canvas/core
 *
 * Modelo de documento de Oblicua Canvas: nodos, parches, transacciones, comandos, historial
 * y selección. No conoce el DOM, el render ni el CRDT: la sincronización se conecta
 * con el puerto `DocBackend`.
 *
 * Arquitectura: docs/arquitectura.md §4.2 y ADR 0004 / 0017.
 */

export {
  type AlignEdge,
  type AlignNodesArgs,
  alignNodes,
  canAlign,
  canDistribute,
  type DistributeNodesArgs,
  distributeNodes,
} from './commands/align';
export {
  CLIPBOARD_KIND,
  type ClipboardPayload,
  clipboardBounds,
  copyNodes,
  type PasteNodesArgs,
  parseClipboard,
  pasteNodes,
} from './commands/clipboard';
export * from './commands/connectors';
export { documentOrder, sceneTargets, topLevel } from './commands/helpers';
export {
  imageFill,
  MAX_PLACED_IMAGE,
  type PlacedImage,
  type PlaceImagesArgs,
  placedSize,
  placeImages,
} from './commands/images';
export {
  describeLayer,
  type RenameLayersArgs,
  renameLayers,
  unnamedLayers,
} from './commands/names';
export * from './commands/nodes';
export {
  COPYABLE_PROPERTIES,
  type CopiedProperties,
  copyProperties,
  type PastePropertiesArgs,
  pasteProperties,
} from './commands/properties';
export * from './commands/sections';
export * from './commands/shapes-with-text';
export * from './commands/stamps';
export * from './commands/stickies';
export {
  type ReplaceTextArgs,
  replaceText,
  type SetParagraphListArgs,
  type SetTextRangeStyleArgs,
  type SetTextStyleArgs,
  setParagraphList,
  setTextRangeStyle,
  setTextStyle,
  TEXT_OVERRIDE_KEYS,
} from './commands/text';
export { constrainAxis, type TransformNodesArgs, transformNodes } from './commands/transform';
export {
  type CreateComponentArgs,
  type CreateInstanceArgs,
  createComponent,
  createInstance,
  detachInstance,
  type InstanceArgs,
  resetInstance,
  type SwapInstanceArgs,
  swapInstance,
} from './components/commands';
export {
  applyPropertyValues,
  instantiate,
  isInstanceCopy,
  swapKeepingOverrides,
  syncInstance,
} from './components/instances';
export {
  type ApplyStyleArgs,
  applyStyle,
  type BindVariableArgs,
  bindVariable,
  type CreateCollectionArgs,
  type CreateStyleArgs,
  type CreateVariableArgs,
  createCollection,
  createStyle,
  createVariable,
  type SetModeArgs,
  type StyleKind,
  setVariableMode,
  type UpdateCollectionArgs,
  type UpdateStyleArgs,
  type UpdateVariableArgs,
  updateCollection,
  updateStyle,
  updateVariable,
} from './components/token-commands';
export {
  applyTokens,
  collectionsOf,
  modesAt,
  resolveVariable,
  stylesOf,
  variablesOf,
} from './components/tokens';
export {
  type AddVariantArgs,
  addVariant,
  type BindPropertyArgs,
  bindComponentProperty,
  type CombineAsVariantsArgs,
  type ComponentPropertyArgs,
  combineAsVariants,
  type SetInstancePropertyArgs,
  setComponentProperty,
  setInstanceProperty,
} from './components/variant-commands';
export {
  findVariant,
  formatVariantName,
  parseVariantName,
  propertyDefinitionsOf,
  propertyOwnerOf,
  variantProperties,
  variantSetOf,
} from './components/variants';
export * from './geometry/matrix';
export * from './geometry/rect';
export { createId, sequentialIds } from './ids';
export {
  defaultGuide,
  guideBands,
  guideShapes,
  guideSnapLines,
} from './layout/guides';
export {
  applyLayout,
  boxInParent,
  isUpright,
  type LayoutBox,
  type LayoutEngine,
} from './layout/layout';
export { ModelError, type ModelErrorCode } from './model/errors';
export type { NodeId, Patch } from './model/patch';
export { type AppliedPatch, DocumentStore, transformOf } from './model/store';
export { applyTolerant } from './model/tolerant';
export { type CreatableType, type CreateInput, Transaction } from './model/transaction';
export {
  type FindMatch,
  type FindOptions,
  findInString,
  findText,
  type ReplaceMatchesArgs,
  replaceMatches,
} from './selection/find';
export { findSimilar, inverseSelection, type SimilarCriterion } from './selection/similar';
export type {
  ChangeEvent,
  ChangeListener,
  ChangeOrigin,
  DocBackend,
  RemoteChange,
  SelectionListener,
} from './session/backend';
export { type Command, type CommandContext, defineCommand } from './session/command';
export { History, type HistoryEntry } from './session/history';
export {
  type Gesture,
  type NewDocumentOptions,
  Session,
  type SessionOptions,
} from './session/session';
export { fitTexts, type TextMeasurer } from './session/text';
export * from './text/lists';
export {
  editableTexts,
  type RewriteTextsArgs,
  rewriteTexts,
  wordChanges,
} from './text/rewrite';
export {
  applyRangeStyle,
  type CharacterStyle,
  normalizeRuns,
  OVERRIDE_KEYS,
  type OverrideKey,
  overrideAt,
  resolve as resolveCharacterStyle,
  type StyledText,
  spliceText,
  styleAt,
  stylesInRange,
  withoutKeys,
} from './text/runs';
