/**
 * Motor de plugins del editor. Este módulo se carga con `import()` la primera vez que se abre
 * el menú de plugins o se ejecuta uno: junto con él baja `@oblicua-canvas/plugin-api` y QuickJS (WASM),
 * así que no pesan en la carga inicial (ADR 0015).
 *
 * Un solo plugin corre a la vez; ejecutar otro cierra el actual (como Figma).
 */
import wasmLocation from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
import { msg } from '@lingui/core/macro';
import type { Session } from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import {
  BUILTIN_PLUGINS,
  buildPluginUiDocument,
  bundleFromFiles,
  ManifestError,
  PLUGIN_IFRAME_SANDBOX,
  type PluginBundle,
  PluginSandbox,
  readUiMessage,
} from '@oblicua-canvas/plugin-api';
import { useViewStore } from '../canvas/view-store';
import { currentDocument } from '../document';
import { UiBridge } from './bridge';
import { readPluginFiles } from './files';
import { deleteStoredPlugin, listStoredPlugins, putStoredPlugin } from './storage';
import { type CatalogEntry, DEFAULT_UI_SIZE, pushToast, usePlugins } from './store';

/** `console.log` y compañía del plugin van a la consola del navegador, con su id. */
function logFromPlugin(
  id: string,
  level: 'log' | 'info' | 'warn' | 'error',
  args: readonly string[],
): void {
  // biome-ignore lint/suspicious/noConsole: es justo lo que pidió el plugin con su propio console.
  console[level](`[plugin ${id}]`, ...args);
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

// ── Catálogo ────────────────────────────────────────────────────────────────────

const builtinIds = new Set(BUILTIN_PLUGINS.map((bundle) => bundle.manifest.id));

async function storedPlugins(): Promise<PluginBundle[]> {
  try {
    return (await listStoredPlugins()).filter((bundle) => !builtinIds.has(bundle.manifest.id));
  } catch (error) {
    // Sin IndexedDB (modo privado, por ejemplo) quedan solo los incluidos.
    console.warn('Oblicua Canvas: no se pudieron leer los plugins del dispositivo', error);
    return [];
  }
}

/** Vuelve a leer los plugins instalados (los incluidos y los importados). */
export async function refreshCatalog(): Promise<void> {
  const stored = await storedPlugins();
  const entries: CatalogEntry[] = [
    ...BUILTIN_PLUGINS.map((bundle) => ({ manifest: bundle.manifest, builtin: true })),
    ...stored.map((bundle) => ({ manifest: bundle.manifest, builtin: false })),
  ];
  usePlugins.getState().setCatalog(entries);
}

async function findBundle(id: string): Promise<PluginBundle | undefined> {
  return (
    BUILTIN_PLUGINS.find((bundle) => bundle.manifest.id === id) ??
    (await storedPlugins()).find((bundle) => bundle.manifest.id === id)
  );
}

/** Lo que se ve de la página, sin lo que tapan los paneles. */
function freeView() {
  const { controller, camera } = useViewStore.getState();
  if (!controller) return undefined;
  const { view } = controller;
  const { left, right, top, bottom } = controller.safeInsets();
  return {
    x: view.x + left / camera.zoom,
    y: view.y + top / camera.zoom,
    width: Math.max(0, view.width - (left + right) / camera.zoom),
    height: Math.max(0, view.height - (top + bottom) / camera.zoom),
  };
}

// ── Ejecución ───────────────────────────────────────────────────────────────────

interface Active {
  readonly token: number;
  readonly bundle: PluginBundle;
  readonly bridge: UiBridge;
  sandbox: PluginSandbox | undefined;
  closed: boolean;
  width: number;
  height: number;
  visible: boolean;
}

let active: Active | undefined;
let tokens = 0;

/** Marca el plugin como terminado y saca su panel; `message` sale como aviso. */
function finish(entry: Active, message?: string): void {
  if (entry.closed) return;
  entry.closed = true;
  if (active === entry) active = undefined;
  const state = usePlugins.getState();
  if (state.running?.token === entry.token) state.setRunning(undefined);
  if (message) pushToast(message);
}

/** Cierra el plugin que corre, si lo hay. */
export function stopActive(): void {
  const entry = active;
  if (!entry) return;
  finish(entry);
  entry.sandbox?.close();
}

/**
 * Ejecuta el plugin `id` sobre la sesión. Devuelve `false` si no existe. Los errores del plugin
 * salen como un aviso rojo, no como excepción.
 */
export async function runPlugin(session: Session, id: string): Promise<boolean> {
  const bundle = await findBundle(id);
  if (!bundle) {
    pushToast(i18n._(msg`No se encontró el plugin`), { error: true });
    return false;
  }
  stopActive();
  const { manifest } = bundle;
  const entry: Active = {
    token: ++tokens,
    bundle,
    bridge: new UiBridge(),
    sandbox: undefined,
    closed: false,
    width: DEFAULT_UI_SIZE.width,
    height: DEFAULT_UI_SIZE.height,
    visible: true,
  };
  active = entry;
  const patch = (change: { width?: number; height?: number; visible?: boolean }) => {
    Object.assign(entry, change);
    usePlugins.getState().patchRunning(entry.token, change);
  };

  let sandbox: PluginSandbox;
  try {
    sandbox = await PluginSandbox.start(
      session,
      bundle,
      {
        notify: (message, options) => pushToast(message, options),
        postToUi: (message) => entry.bridge.post(message),
        resizeUi: (width, height) => patch({ width, height }),
        setUiVisible: (visible) => patch({ visible }),
        viewport: freeView,
        // La selección y las capas nuevas quedan aplicadas cuando termina el turno. Lo chico no
        // se agranda: como mucho al 100 %, o al zoom que ya había.
        zoomToSelection: () =>
          setTimeout(() => {
            const { controller, camera } = useViewStore.getState();
            controller?.zoom('fit-selection', Math.max(1, camera.zoom));
          }),
        close: (message) => finish(entry, message),
        log: (level, args) => logFromPlugin(manifest.id, level, args),
      },
      { wasmLocation },
    );
  } catch (error) {
    finish(entry);
    const name = manifest.name;
    const reason = errorText(error);
    pushToast(i18n._(msg`El plugin «${name}» falló: ${reason}`), { error: true, timeout: 6000 });
    return true;
  }
  // El plugin se cerró solo durante su código principal, se ejecutó otro mientras cargaba, o se
  // cambió de documento.
  if (entry.closed || currentDocument()?.session !== session) {
    finish(entry);
    sandbox.close();
    return true;
  }
  entry.sandbox = sandbox;
  const ui =
    bundle.ui === undefined
      ? undefined
      : {
          srcDoc: buildPluginUiDocument(manifest, bundle.ui),
          sandbox: PLUGIN_IFRAME_SANDBOX,
          bridge: entry.bridge,
          receive: (data: unknown) => {
            const parsed = readUiMessage(data);
            if (parsed) entry.sandbox?.receiveUiMessage(parsed.message);
          },
        };
  // El panel aparece recién ahora: el código principal pudo cerrar el plugin enseguida.
  usePlugins.getState().setRunning({
    token: entry.token,
    manifest,
    ...(ui ? { ui } : {}),
    width: entry.width,
    height: entry.height,
    visible: entry.visible,
    close: stopActive,
  });
  return true;
}

// ── Importar y quitar ───────────────────────────────────────────────────────────

/** Instala un plugin desde sus archivos. Devuelve `true` si quedó instalado. */
export async function importPluginFiles(files: readonly File[]): Promise<boolean> {
  try {
    const bundle = bundleFromFiles(await readPluginFiles(files));
    const { id, name } = bundle.manifest;
    if (builtinIds.has(id)) {
      throw new ManifestError(
        i18n._(msg`El id «${id}» es de un plugin incluido y no se puede reemplazar`),
      );
    }
    const updating = usePlugins.getState().catalog.some((entry) => entry.manifest.id === id);
    if (active?.bundle.manifest.id === id) stopActive();
    await putStoredPlugin(bundle);
    await refreshCatalog();
    pushToast(
      updating
        ? i18n._(msg`Plugin «${name}» actualizado`)
        : i18n._(msg`Plugin «${name}» instalado`),
    );
    return true;
  } catch (error) {
    const reason = errorText(error);
    pushToast(i18n._(msg`No se pudo importar el plugin: ${reason}`), {
      error: true,
      timeout: 6000,
    });
    return false;
  }
}

/** Quita un plugin importado de este dispositivo. */
export async function removePlugin(id: string): Promise<void> {
  if (builtinIds.has(id)) return;
  if (active?.bundle.manifest.id === id) stopActive();
  try {
    await deleteStoredPlugin(id);
  } catch (error) {
    const reason = errorText(error);
    pushToast(i18n._(msg`No se pudo quitar el plugin: ${reason}`), { error: true });
  }
  await refreshCatalog();
}
