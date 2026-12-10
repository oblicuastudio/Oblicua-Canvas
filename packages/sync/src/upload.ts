import { LoroDoc } from 'loro-crdt';
import { initLoro } from './open';
import { connectRemote, type RemoteLink } from './remote';
import type { DocumentRepository } from './storage/repository';

/**
 * Sube a una sala un documento guardado que no está abierto (H38): lo abre en memoria, se
 * conecta el tiempo justo para mandar su contenido y recuerda la sala en el dispositivo, así la
 * próxima vez que se abra ya entra conectado. Devuelve `false` si el documento no existe.
 */
export async function pushStoredDocument(
  repository: DocumentRepository,
  id: string,
  link: RemoteLink,
  settleMs = 800,
): Promise<boolean> {
  await initLoro();
  const content = await repository.load(id);
  if (!content) return false;
  const doc = new LoroDoc();
  doc.import(content.snapshot);
  if (content.updates.length > 0) doc.importBatch(content.updates);
  const remote = await connectRemote(doc, link);
  try {
    await remote.synced();
    // El cliente manda lo propio al entrar: un momento para que termine de salir.
    await new Promise((resolve) => setTimeout(resolve, settleMs));
  } finally {
    await remote.close();
  }
  await repository.setRemote(id, link);
  return true;
}
