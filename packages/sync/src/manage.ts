import { createId } from '@oblicua-canvas/core';
import { LoroDoc } from 'loro-crdt';
import { documentRoot } from './loro/document';
import { initLoro } from './open';
import { connectRemote, type RemoteLink } from './remote';
import type { DocumentRepository } from './storage/repository';

/**
 * Renombrar y duplicar documentos desde el Inicio, sin abrirlos en el editor. El nombre se
 * cambia como un cambio más del documento (Loro), así llega a la sala si está compartido y no
 * lo pisa el próximo guardado.
 */

/** Le pone `name` a la raíz del documento. Devuelve `false` si no tiene raíz. */
function setRootName(doc: LoroDoc, name: string): boolean {
  const root = documentRoot(doc);
  if (!root) return false;
  root.data.set('name', name);
  doc.commit();
  return true;
}

async function loadStored(repository: DocumentRepository, id: string) {
  await initLoro();
  const content = await repository.load(id);
  if (!content) return undefined;
  const doc = new LoroDoc();
  doc.importBatch([content.snapshot, ...content.updates]);
  return doc;
}

/** Renombra un documento guardado en el dispositivo. `false` si no existe. */
export async function renameStoredDocument(
  repository: DocumentRepository,
  id: string,
  name: string,
): Promise<boolean> {
  const doc = await loadStored(repository, id);
  if (!doc) return false;
  const before = doc.oplogVersion();
  if (!setRootName(doc, name)) return false;
  await repository.appendUpdate(id, doc.export({ mode: 'update', from: before }), name);
  return true;
}

/**
 * Copia un documento guardado como uno nuevo del dispositivo, con otro nombre y sin sala
 * (la copia es de quien la hace). Devuelve el id de la copia, o `undefined` si no existe.
 */
export async function duplicateStoredDocument(
  repository: DocumentRepository,
  id: string,
  name: string,
): Promise<string | undefined> {
  const doc = await loadStored(repository, id);
  if (!doc || !setRootName(doc, name)) return undefined;
  const copy = createId();
  await repository.create(copy, name, doc.export({ mode: 'snapshot' }));
  return copy;
}

/** Espera a que llegue la raíz del documento de la sala. */
function waitForRoot(doc: LoroDoc, timeoutMs: number): Promise<void> {
  if (documentRoot(doc)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error('La sala no mandó el documento a tiempo'));
    }, timeoutMs);
    const stop = doc.subscribe(() => {
      if (!documentRoot(doc)) return;
      clearTimeout(timer);
      stop();
      resolve();
    });
  });
}

/** Entra a una sala el tiempo justo para hacer algo con su documento. */
async function withRoom<T>(
  link: RemoteLink,
  timeoutMs: number,
  work: (doc: LoroDoc) => T,
  settleMs: number,
): Promise<T> {
  await initLoro();
  const doc = new LoroDoc();
  const remote = await connectRemote(doc, link);
  try {
    await remote.synced();
    await waitForRoot(doc, timeoutMs);
    const result = work(doc);
    // Lo propio sale al confirmarse: un momento para que termine de salir.
    if (settleMs > 0) await new Promise((resolve) => setTimeout(resolve, settleMs));
    return result;
  } finally {
    await remote.close();
  }
}

/** Renombra el documento de una sala que no está en el dispositivo (de la nube). */
export async function renameRoomDocument(
  link: RemoteLink,
  name: string,
  { timeoutMs = 20_000, settleMs = 800 } = {},
): Promise<boolean> {
  return withRoom(link, timeoutMs, (doc) => setRootName(doc, name), settleMs);
}

/**
 * Baja el documento de una sala y lo guarda en el dispositivo como uno nuevo, con otro nombre
 * y sin sala. Devuelve el id de la copia.
 */
export async function copyRoomToDevice(
  repository: DocumentRepository,
  link: RemoteLink,
  name: string,
  { timeoutMs = 20_000 } = {},
): Promise<string> {
  const snapshot = await withRoom(
    link,
    timeoutMs,
    (doc) => {
      // La copia lleva el nombre nuevo, pero la sala no se toca: se cambia en una copia aparte.
      const copy = LoroDoc.fromSnapshot(doc.export({ mode: 'snapshot' }));
      setRootName(copy, name);
      return copy.export({ mode: 'snapshot' });
    },
    0,
  );
  const id = createId();
  await repository.create(id, name, snapshot);
  return id;
}
