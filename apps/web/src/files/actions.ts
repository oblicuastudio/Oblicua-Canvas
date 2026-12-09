import { msg } from '@lingui/core/macro';
import type { NodeId } from '@oblicua-canvas/core';
import type { ExportSetting } from '@oblicua-canvas/format';
import demoUrl from '@oblicua-canvas/format/fixtures/demo.ocanvas.json?url';
import { i18n } from '@oblicua-canvas/i18n';
import { useViewStore } from '../canvas/view-store';
import { currentDocument, openDocumentTarget } from '../document';
import { pickImages, placeImageFiles } from '../images/place';
import { download, openFile, pickAndOpen, saveDocument, useFileNotice } from './files';

/** Exportación por defecto de una capa sin configuración (como Figma): PNG a 1×. */
export const DEFAULT_EXPORT: ExportSetting = { format: 'png', scale: 1, suffix: '' };

const controller = () => useViewStore.getState().controller;

/** Acciones del menú Archivo y de sus atajos. */
export const fileActions = {
  /** Documento nuevo en el dispositivo (el actual queda en Recientes). */
  async create(): Promise<void> {
    await openDocumentTarget({ kind: 'new' });
  },

  async open(): Promise<void> {
    await pickAndOpen();
  },

  /** El archivo de demostración de Oblicua Canvas 0.1 (se abre como un documento más). */
  async openDemo(): Promise<void> {
    const response = await fetch(demoUrl);
    const blob = await response.blob();
    await openFile(Object.assign(blob, { name: 'demo.ocanvas.json' }));
  },

  /** Elige imágenes del equipo y las coloca en el centro de la vista (Ctrl/⌘+Mayús+K). */
  async placeImage(): Promise<void> {
    const document = currentDocument();
    const canvas = controller();
    if (!document || !canvas) return;
    const files = await pickImages();
    if (files.length > 0) await placeImageFiles(document.session, files, canvas.viewCenter);
  },

  async openStored(id: string): Promise<void> {
    if (currentDocument()?.id === id) return;
    await openDocumentTarget({ kind: 'stored', id });
  },

  async save(saveAs = false): Promise<void> {
    const document = currentDocument();
    if (!document) return;
    await saveDocument(document.session, {
      saveAs,
      thumbnail: () => {
        try {
          return controller()?.thumbnail();
        } catch {
          return undefined;
        }
      },
    });
  },

  /**
   * Exporta capas con cada una de sus configuraciones (o PNG a 1× si no tienen). Devuelve
   * cuántos archivos se descargaron.
   */
  async exportNodes(ids: readonly NodeId[]): Promise<number> {
    const document = currentDocument();
    const canvas = controller();
    if (!document || !canvas || ids.length === 0) return 0;
    let count = 0;
    for (const id of ids) {
      const node = document.session.doc.get(id);
      if (!node || !('exportSettings' in node)) continue;
      const settings = node.exportSettings.length > 0 ? node.exportSettings : [DEFAULT_EXPORT];
      for (const setting of settings) {
        let file: Awaited<ReturnType<typeof canvas.exportNodes>>;
        try {
          file = await canvas.exportNodes([id], setting);
        } catch (error) {
          console.error('Oblicua Canvas: no se pudo exportar', error);
          continue;
        }
        if (!file) continue;
        download(file.bytes, file.name, file.type);
        count++;
      }
    }
    useFileNotice.setState({
      notice:
        count > 0
          ? { kind: 'info', text: i18n._(msg`Exportados: ${count}`) }
          : { kind: 'error', text: i18n._(msg`No hay nada para exportar`) },
    });
    return count;
  },
};
