import { updateNodes } from '@oblicua-canvas/core';
import type { DocumentMeta } from '@oblicua-canvas/sync';
import { create } from 'zustand';
import { useAccount } from '../account/auth';
import {
  type CloudFile,
  type CloudProject,
  cloudThumbnail,
  listCloudProjects,
  refreshCloud,
  removeCloudFile,
  saveCloudProjects,
  updateCloudFile,
  uploadLocalDocuments,
} from '../account/cloud';
import { SYNC_URL } from '../collab/collab';
import { closeCurrentDocument, currentDocument, documentRepository } from '../document';
import { deleteStoredDocument } from './actions';
import type { Entry } from './entries';
import { loadThumbnail, saveThumbnail } from './thumbnails';

export {
  buildEntries,
  type Entry,
  entriesFor,
  expiredTrash,
  type HomeView,
  TRASH_DAYS,
} from './entries';

/**
 * Organizar los archivos del Inicio, como en Figma: favoritos, papelera, proyectos, renombrar y
 * duplicar. Con la cuenta abierta todo eso viaja con el archivo en la nube (lo ven los otros
 * dispositivos); sin cuenta queda en este navegador.
 */

// ── Datos de cada archivo ─────────────────────────────────────────────────────────

async function setMeta(entry: Entry, meta: DocumentMeta): Promise<void> {
  if (entry.local) await (await documentRepository()).setMeta(entry.local.id, meta);
  if (entry.cloud) {
    await updateCloudFile(entry.cloud.roomId, {
      ...(meta.favorite !== undefined ? { favorite: meta.favorite === true } : {}),
      ...(meta.trashedAt !== undefined ? { trashedAt: meta.trashedAt } : {}),
      ...(meta.project !== undefined ? { project: meta.project } : {}),
    });
    await refreshCloud();
  }
}

export function setFavorite(entry: Entry, favorite: boolean): Promise<void> {
  return setMeta(entry, { favorite });
}

export function moveToProject(entry: Entry, project: string | null): Promise<void> {
  return setMeta(entry, { project });
}

/** A la papelera: deja de verse en el Inicio, pero sigue guardado hasta vaciarla. */
export async function moveToTrash(entry: Entry): Promise<void> {
  if (entry.local && currentDocument()?.id === entry.local.id) await closeCurrentDocument();
  await setMeta(entry, { trashedAt: Date.now() });
}

export function restoreFromTrash(entry: Entry): Promise<void> {
  return setMeta(entry, { trashedAt: null });
}

/** Borra de la cuenta y del dispositivo. */
export async function deleteForever(entry: Entry): Promise<void> {
  if (entry.cloud) await removeCloudFile(entry.cloud.roomId);
  if (entry.local) await deleteStoredDocument(entry.local.id);
  await refreshCloud();
}

// ── Renombrar y duplicar ──────────────────────────────────────────────────────────

function linkOf(file: CloudFile) {
  return { url: SYNC_URL, roomId: file.roomId, token: file.token };
}

/** Le cambia el nombre al archivo, también dentro del documento (así no vuelve el viejo). */
export async function renameEntry(entry: Entry, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean || clean === entry.name) return;
  const sync = await import('@oblicua-canvas/sync');
  const open = currentDocument();
  if (entry.local && open?.id === entry.local.id) {
    // El abierto se renombra en su sesión: así lo guarda y lo deshace como cualquier cambio.
    open.session.execute(updateNodes, { ids: [open.session.doc.rootId], props: { name: clean } });
    await open.persistence?.flush();
  } else if (entry.local) {
    await sync.renameStoredDocument(await documentRepository(), entry.local.id, clean);
  }
  if (entry.cloud) {
    await updateCloudFile(entry.cloud.roomId, { name: clean, updatedAt: Date.now() });
    await refreshCloud();
    // Solo en la nube: se entra a la sala un momento para cambiarlo adentro.
    if (!entry.local) {
      void sync.renameRoomDocument(linkOf(entry.cloud), clean).catch((error: unknown) => {
        console.error('Oblicua Canvas: no se pudo renombrar en la sala', error);
      });
    }
  }
}

/** Copia el archivo como uno nuevo (con la cuenta, sube solo). Devuelve el id de la copia. */
export async function duplicateEntry(entry: Entry, name: string): Promise<string | undefined> {
  const sync = await import('@oblicua-canvas/sync');
  const repository = await documentRepository();
  let id: string | undefined;
  let thumbnail: Blob | undefined;
  if (entry.local) {
    const open = currentDocument();
    if (open?.id === entry.local.id) await open.persistence?.flush();
    id = await sync.duplicateStoredDocument(repository, entry.local.id, name);
    thumbnail = await loadThumbnail(entry.local.id);
  } else if (entry.cloud) {
    id = await sync.copyRoomToDevice(repository, linkOf(entry.cloud), name);
    thumbnail = await cloudThumbnail(entry.cloud.roomId);
  }
  if (!id) return undefined;
  if (thumbnail) await saveThumbnail(id, new Uint8Array(await thumbnail.arrayBuffer()));
  if (entry.project) await repository.setMeta(id, { project: entry.project });
  if (useAccount.getState().status === 'signed-in') void uploadLocalDocuments();
  return id;
}

// ── Proyectos ────────────────────────────────────────────────────────────────────

export type Project = CloudProject;

/** Sin cuenta, los proyectos quedan en este navegador (clave con el nombre viejo, `oblik`). */
const LOCAL_PROJECTS_KEY = 'oblik.proyectos';

function readLocalProjects(): Project[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LOCAL_PROJECTS_KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter(
          (item): item is Project =>
            typeof item === 'object' &&
            item !== null &&
            typeof (item as Project).id === 'string' &&
            typeof (item as Project).name === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

function writeLocalProjects(projects: readonly Project[]): void {
  if (projects.length === 0) localStorage.removeItem(LOCAL_PROJECTS_KEY);
  else localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
}

interface ProjectsState {
  projects: Project[];
}

export const useProjects = create<ProjectsState>(() => ({ projects: readLocalProjects() }));

const signedIn = () => useAccount.getState().status === 'signed-in';

/**
 * Vuelve a leer los proyectos. Al entrar a la cuenta, los que se crearon sin cuenta en este
 * navegador se suman a los de la cuenta (una vez) y dejan de guardarse acá.
 */
export async function loadProjects(): Promise<void> {
  if (!signedIn()) {
    useProjects.setState({ projects: readLocalProjects() });
    return;
  }
  const remote = await listCloudProjects();
  const local = readLocalProjects();
  const known = new Set(remote.map((project) => project.id));
  const missing = local.filter((project) => !known.has(project.id));
  const merged = [...remote, ...missing];
  if (missing.length > 0) await saveCloudProjects(merged);
  if (local.length > 0) writeLocalProjects([]);
  useProjects.setState({ projects: merged });
}

async function saveProjects(projects: Project[]): Promise<void> {
  const previous = useProjects.getState().projects;
  useProjects.setState({ projects });
  try {
    if (signedIn()) await saveCloudProjects(projects);
    else writeLocalProjects(projects);
  } catch (error) {
    useProjects.setState({ projects: previous });
    throw error;
  }
}

export async function createProject(name: string): Promise<Project | undefined> {
  const clean = name.trim();
  if (!clean) return undefined;
  const project = { id: crypto.randomUUID(), name: clean, createdAt: Date.now() };
  await saveProjects([...useProjects.getState().projects, project]);
  return project;
}

export async function renameProject(id: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  await saveProjects(
    useProjects
      .getState()
      .projects.map((project) => (project.id === id ? { ...project, name: clean } : project)),
  );
}

/** Fija el proyecto en el costado del Inicio, o lo saca (sigue en Proyectos). */
export async function pinProject(id: string, pinned: boolean): Promise<void> {
  await saveProjects(
    useProjects.getState().projects.map((project) => {
      if (project.id !== id) return project;
      const { pinned: _pinned, ...rest } = project;
      return pinned ? rest : { ...rest, pinned: false };
    }),
  );
}

/** Borra el proyecto; sus archivos quedan en Tus archivos, sin proyecto. */
export async function deleteProject(id: string, entries: readonly Entry[]): Promise<void> {
  await saveProjects(useProjects.getState().projects.filter((project) => project.id !== id));
  for (const entry of entries) {
    if (entry.project === id) await moveToProject(entry, null).catch(() => undefined);
  }
}
