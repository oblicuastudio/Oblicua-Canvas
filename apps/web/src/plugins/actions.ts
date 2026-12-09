import { msg } from '@lingui/core/macro';
import { i18n } from '@oblicua-canvas/i18n';
import { currentDocument } from '../document';
import { useToolStore } from '../tools';
import { pickPluginFiles } from './files';
import { pushToast, usePlugins } from './store';

/**
 * Acciones del menú Plugins y de su atajo. Son livianas: el motor (`runtime.ts`, con
 * QuickJS) se baja con `import()` recién cuando hace falta.
 */

const loadRuntime = () => import('./runtime');

async function withRuntime<T>(
  work: (runtime: Awaited<ReturnType<typeof loadRuntime>>) => Promise<T>,
) {
  try {
    return await work(await loadRuntime());
  } catch (error) {
    console.error('Oblicua Canvas: falló el motor de plugins', error);
    pushToast(i18n._(msg`No se pudo cargar el motor de plugins`), { error: true });
    return undefined;
  }
}

/** Ejecutar plugins necesita un documento abierto y editable. */
export function canRunPlugins(): boolean {
  return currentDocument() !== undefined && !useToolStore.getState().readOnly;
}

export const pluginActions = {
  /** Carga (o recarga) los plugins instalados; al abrir el menú o el diálogo. */
  async refresh(): Promise<void> {
    await withRuntime((runtime) => runtime.refreshCatalog());
  },

  async run(id: string): Promise<void> {
    const document = currentDocument();
    if (!document || !canRunPlugins()) return;
    const found = await withRuntime((runtime) => runtime.runPlugin(document.session, id));
    if (found) usePlugins.getState().setLast(id);
  },

  /** Ctrl/⌘+Alt+P: vuelve a ejecutar el último plugin. */
  async runLast(): Promise<void> {
    if (!canRunPlugins()) return;
    const last = usePlugins.getState().lastId;
    if (last === undefined) {
      pushToast(i18n._(msg`Todavía no ejecutaste ningún plugin`));
      return;
    }
    await pluginActions.run(last);
  },

  /** Elige archivos de un plugin y lo instala en este dispositivo. */
  async importFiles(): Promise<void> {
    const files = await pickPluginFiles();
    if (files.length === 0) return;
    await withRuntime((runtime) => runtime.importPluginFiles(files));
  },

  async remove(id: string): Promise<void> {
    await withRuntime((runtime) => runtime.removePlugin(id));
  },

  /** Cierra el plugin que corre. Si el motor nunca se cargó, no hay nada que cerrar. */
  stop(): void {
    if (usePlugins.getState().running) void loadRuntime().then((runtime) => runtime.stopActive());
  },
};
