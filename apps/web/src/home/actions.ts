import { createNode, type Session, updateNodes } from '@oblicua-canvas/core';
import { useEffect } from 'react';
import { useAccount } from '../account/auth';
import {
  openCloudRoom,
  updateCloudFile,
  uploadCloudThumbnail,
  uploadLocalDocuments,
} from '../account/cloud';
import { useAppView } from '../app-view';
import { useViewStore } from '../canvas/view-store';
import {
  closeCurrentDocument,
  currentDocument,
  documentRepository,
  openDocumentTarget,
} from '../document';
import { importAssets } from '../files/files';
import type { Template } from './templates';
import { deleteThumbnail, drawDocumentThumbnail, saveThumbnail } from './thumbnails';

/**
 * Guarda la miniatura del documento abierto (lo que se ve de su página actual). Si el lienzo
 * todavía no cargó, se dibuja aparte sin hacer esperar: la tarjeta del Inicio se actualiza sola.
 */
export async function captureThumbnail(): Promise<void> {
  const document = currentDocument();
  if (!document) return;
  const controller = useViewStore.getState().controller;
  if (!controller) {
    void drawDocumentThumbnail(document.session.doc)
      .then(async (png) => {
        if (png) await saveThumbnail(document.id, png);
        await syncCloudFile(document.session, png);
      })
      .catch(() => undefined);
    return;
  }
  const png = controller.thumbnail();
  if (png) await saveThumbnail(document.id, png);
  await syncCloudFile(document.session, png).catch(() => undefined);
}

let lastCloudThumbnail = 0;

/**
 * Si el documento abierto es de la cuenta (H38), le pone su nombre y fecha en la lista y, cada
 * tanto, la miniatura que se ve en el Inicio de otros dispositivos.
 */
async function syncCloudFile(session: Session, png: Uint8Array | undefined): Promise<void> {
  const roomId = await openCloudRoom();
  if (!roomId) return;
  const name = session.doc.require(session.doc.rootId).name;
  await updateCloudFile(roomId, { name, updatedAt: Date.now() });
  if (png && Date.now() - lastCloudThumbnail > 30_000) {
    lastCloudThumbnail = Date.now();
    await uploadCloudThumbnail(roomId, png);
  }
}

/** Vuelve al Inicio. El documento queda abierto (y guardado) hasta que se elija otro. */
export async function goHome(): Promise<void> {
  await captureThumbnail().catch(() => undefined);
  await currentDocument()
    ?.persistence?.flush()
    .catch(() => undefined);
  useAppView.getState().setView('home');
}

/** Un tamaño para empezar: el documento nuevo trae un marco así. */
export interface StartSize {
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

/** Documento nuevo, en blanco o con un marco del tamaño elegido. */
export async function newDesign(size?: StartSize, name?: string): Promise<void> {
  const document = await openDocumentTarget({ kind: 'new' });
  const { session } = document;
  // La idea escrita en el Inicio le da nombre al documento.
  if (name) session.execute(updateNodes, { ids: [session.doc.rootId], props: { name } });
  if (!size) return;
  session.execute(createNode, {
    type: 'frame',
    props: {
      name: size.name,
      transform: [1, 0, 0, 1, 0, 0],
      size: { width: size.width, height: size.height },
      fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
    },
  });
  fitWhenReady();
}

/** Encuadra el contenido apenas el lienzo esté listo (el marco nace antes que la vista). */
function fitWhenReady(): void {
  const showAll = () => useViewStore.getState().controller?.zoom('fit-all');
  if (useViewStore.getState().controller) {
    showAll();
    return;
  }
  const unsubscribe = useViewStore.subscribe((state) => {
    if (!state.controller) return;
    unsubscribe();
    // Un cuadro después, cuando el lienzo ya midió su tamaño.
    requestAnimationFrame(showAll);
  });
  setTimeout(unsubscribe, 10_000);
}

/** Abre una copia de una plantilla de la comunidad. */
export async function openTemplate(template: Template): Promise<void> {
  const file = await template.build();
  await openDocumentTarget({ kind: 'file', file: await importAssets(file, undefined) });
}

/** Borra un documento del dispositivo (y su miniatura). Si es el abierto, primero lo cierra. */
export async function deleteStoredDocument(id: string): Promise<void> {
  if (currentDocument()?.id === id) await closeCurrentDocument();
  const repository = await documentRepository();
  await repository.delete(id);
  await deleteThumbnail(id);
}

/**
 * Mientras se edita, la miniatura se actualiza sola un rato después del último cambio, y al
 * cerrar la pestaña.
 */
export function useThumbnailAutosave(session: Session | undefined): void {
  useEffect(() => {
    if (!session) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void captureThumbnail().catch(() => undefined), 2500);
    };
    const unsubscribe = session.onChange(schedule);
    const onHide = () => void captureThumbnail().catch(() => undefined);
    window.addEventListener('pagehide', onHide);
    // La primera, apenas se ve el documento (un archivo abierto que nunca se editó).
    schedule();
    // Con la cuenta abierta, un documento que solo está en este navegador sube a la nube.
    if (useAccount.getState().status === 'signed-in' && !currentDocument()?.remote) {
      void uploadLocalDocuments();
    }
    return () => {
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('pagehide', onHide);
    };
  }, [session]);
}
