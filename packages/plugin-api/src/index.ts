/**
 * @oblicua-canvas/plugin-api
 *
 * API de plugins v1 (fachada `oblicua.*` sobre los comandos), sandbox QuickJS-WASM e interfaz
 * en iframe aislado. Arquitectura: docs/arquitectura.md §4.10 y ADR 0043. Documentación para
 * quien escribe plugins: docs/plugins/README.md.
 */
export { BUILTIN_PLUGINS } from './builtin/index';
export { gridExample, renameExample } from './examples';
export {
  MAX_PLUGIN_DATA,
  PluginApiError,
  PluginApiHost,
  type PluginEnvironment,
  pluginTurn,
} from './host';
export {
  bundleFromFiles,
  MAX_PLUGIN_FILE,
  ManifestError,
  PLUGIN_API_VERSION,
  type PluginAccess,
  type PluginBundle,
  type PluginManifest,
  parseManifest,
} from './manifest';
export {
  loadQuickJs,
  PluginRuntimeError,
  PluginSandbox,
  type PluginStatus,
  type SandboxLimits,
} from './sandbox';
export type {
  OblicuaPluginApi,
  PluginCreatableType,
  PluginCreateOptions,
  PluginEvent,
  PluginFindQuery,
  PluginNode,
  PluginNotifyOptions,
  PluginRect,
} from './types';
export { buildPluginUiDocument, PLUGIN_IFRAME_SANDBOX, pluginUiCsp, readUiMessage } from './ui';
