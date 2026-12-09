/**
 * Exportación de código (H23, ADR 0040): representación intermedia de interfaz y generadores de
 * HTML + CSS y React. Se importa aparte (`@oblicua-canvas/export/code`) para no cargarlo con el editor.
 */
export { exportFlutter } from './flutter';
export {
  type CodeFile,
  exportHtml,
  exportReact,
  zipCode,
} from './generators';
export {
  type BuildUiOptions,
  buildUi,
  camelIdentifier,
  pascalIdentifier,
  type UiBox,
  type UiComponent,
  type UiNode,
  type UiSvgPath,
  type UiTextSpan,
  type UiTree,
} from './ir';
export { exportRoblox } from './roblox';
export { exportUnity } from './unity';
