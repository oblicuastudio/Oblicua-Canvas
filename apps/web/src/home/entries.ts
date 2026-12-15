import type { StoredDocument } from '@oblicua-canvas/sync';
import type { CloudFile } from '../account/cloud';

/**
 * La lista del Inicio, sin efectos: une los documentos del dispositivo con los de la cuenta y
 * elige los de cada vista (Inicio, favoritos, papelera, proyecto).
 */

/** Un archivo del Inicio: de este navegador, de la cuenta, o de los dos. */
export interface Entry {
  key: string;
  name: string;
  updatedAt: number;
  local?: StoredDocument;
  cloud?: CloudFile;
  favorite: boolean;
  trashedAt?: number;
  project?: string;
}

/** Qué muestra el Inicio. */
export type HomeView =
  | { kind: 'recents' }
  | { kind: 'files' }
  | { kind: 'projects' }
  | { kind: 'community' }
  | { kind: 'favorites' }
  | { kind: 'trash' }
  | { kind: 'project'; id: string };

/** Los archivos de la papelera se borran solos pasado este tiempo (como en Figma). */
export const TRASH_DAYS = 30;
const TRASH_MS = TRASH_DAYS * 86_400_000;

/** Une los documentos del dispositivo con los de la cuenta (un archivo, una tarjeta). */
export function buildEntries(
  documents: readonly StoredDocument[],
  cloudFiles: readonly CloudFile[] | undefined,
  syncUrl: string,
): Entry[] {
  const byRoom = new Map((cloudFiles ?? []).map((file) => [file.roomId, file]));
  const list: Entry[] = [];
  const meta = (cloud: CloudFile | undefined, local: StoredDocument | undefined) => {
    const trashedAt = cloud?.trashedAt ?? local?.trashedAt;
    const project = cloud?.project ?? local?.project;
    return {
      favorite: cloud?.favorite ?? local?.favorite ?? false,
      ...(trashedAt !== undefined ? { trashedAt } : {}),
      ...(project !== undefined ? { project } : {}),
    };
  };
  for (const doc of documents) {
    const room = doc.remote?.url === syncUrl ? doc.remote.roomId : undefined;
    const cloud = room ? byRoom.get(room) : undefined;
    if (room && cloud) byRoom.delete(room);
    list.push({
      key: doc.id,
      name: doc.name,
      updatedAt: Math.max(doc.updatedAt, cloud?.updatedAt ?? 0),
      local: doc,
      ...(cloud ? { cloud } : {}),
      ...meta(cloud, doc),
    });
  }
  for (const file of byRoom.values()) {
    list.push({
      key: `nube:${file.roomId}`,
      name: file.name,
      updatedAt: file.updatedAt,
      cloud: file,
      ...meta(file, undefined),
    });
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Los archivos de una vista del Inicio. */
export function entriesFor(view: HomeView, entries: readonly Entry[]): Entry[] {
  switch (view.kind) {
    case 'trash':
      return entries
        .filter((entry) => entry.trashedAt !== undefined)
        .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
    case 'favorites':
      return entries.filter((entry) => entry.favorite && entry.trashedAt === undefined);
    case 'project':
      return entries.filter((entry) => entry.project === view.id && entry.trashedAt === undefined);
    default:
      return entries.filter((entry) => entry.trashedAt === undefined);
  }
}

/** Los que llevan en la papelera más que el plazo. */
export function expiredTrash(entries: readonly Entry[], now = Date.now()): Entry[] {
  return entries.filter(
    (entry) => entry.trashedAt !== undefined && now - entry.trashedAt > TRASH_MS,
  );
}
