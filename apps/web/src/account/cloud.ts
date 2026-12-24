import type { StoredDocument } from '@oblicua-canvas/sync';
import { create } from 'zustand';
import { SYNC_URL, trackRemote } from '../collab/collab';
import { currentDocument, documentRepository } from '../document';
import { accessToken, onAccountChange, signOut, useAccount } from './auth';

/**
 * Documentos en la nube (H38, ADR 0055). Cada documento de la cuenta es una sala del servidor de
 * Oblicua Canvas: el contenido viaja y se mezcla como en la colaboración, y el dispositivo
 * guarda una copia para trabajar sin conexión. La cuenta solo lleva la lista (nombre, fecha y
 * miniatura).
 */

export interface CloudFile {
  roomId: string;
  name: string;
  updatedAt: number;
  /** Token de edición de la sala, firmado por el servidor para esta cuenta. */
  token: string;
  /** Datos del Inicio, compartidos entre los dispositivos de la cuenta. */
  favorite?: boolean;
  trashedAt?: number;
  project?: string;
}

/** Un proyecto del Inicio. */
export interface CloudProject {
  id: string;
  name: string;
  createdAt: number;
  /** `false`: no se ve en el costado del Inicio. Sin el dato, está fijado. */
  pinned?: false;
}

interface CloudState {
  /** Archivos de la cuenta; `undefined` sin sesión o mientras se leen. */
  files: CloudFile[] | undefined;
  /** Subiendo los documentos de este navegador. */
  uploading: boolean;
  error: string | undefined;
}

export const useCloud = create<CloudState>(() => ({
  files: undefined,
  uploading: false,
  error: undefined,
}));

export class CloudError extends Error {
  override readonly name = 'CloudError';
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function base(): Promise<string> {
  const { apiUrl } = await import('@oblicua-canvas/sync');
  return `${apiUrl(SYNC_URL)}/api/cuenta`;
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken();
  if (!token) throw new CloudError(401, 'Sin sesión');
  let response: Response;
  try {
    response = await fetch(`${await base()}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new CloudError(0, 'No se pudo conectar con el servidor de Oblicua Canvas');
  }
  if (!response.ok) {
    // La sesión ya no vale (venció o cambió el secreto del servidor): hay que volver a entrar.
    if (response.status === 401) void signOut();
    const body = (await response.json().catch(() => ({}))) as { error?: unknown };
    throw new CloudError(
      response.status,
      typeof body.error === 'string' ? body.error : `Error ${response.status}`,
    );
  }
  return response;
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export async function listCloudFiles(): Promise<CloudFile[]> {
  const body = (await (await call('/archivos')).json()) as { archivos: CloudFile[] };
  return body.archivos;
}

/** Suma un archivo a la cuenta: una sala nueva, o una existente con su token de edición. */
export async function addCloudFile(file: {
  name: string;
  updatedAt?: number;
  roomId?: string;
  token?: string;
}): Promise<{ roomId: string; token: string }> {
  return (await (await call('/archivos', { method: 'POST', ...json(file) })).json()) as {
    roomId: string;
    token: string;
  };
}

export async function updateCloudFile(
  roomId: string,
  changes: {
    name?: string;
    updatedAt?: number;
    favorite?: boolean;
    trashedAt?: number | null;
    project?: string | null;
  },
): Promise<void> {
  await call(`/archivos/${encodeURIComponent(roomId)}`, { method: 'PATCH', ...json(changes) });
}

export async function removeCloudFile(roomId: string): Promise<void> {
  await call(`/archivos/${encodeURIComponent(roomId)}`, { method: 'DELETE' });
}

export async function listCloudProjects(): Promise<CloudProject[]> {
  const body = (await (await call('/proyectos')).json()) as { proyectos: CloudProject[] };
  return body.proyectos;
}

/** Reemplaza la lista de proyectos de la cuenta. */
export async function saveCloudProjects(projects: readonly CloudProject[]): Promise<void> {
  await call('/proyectos', { method: 'PUT', ...json({ proyectos: projects }) });
}

/** Miniatura que se ve en el Inicio de otros dispositivos (hasta 120 KiB). */
export async function uploadCloudThumbnail(roomId: string, png: Uint8Array): Promise<void> {
  if (png.length > 120 * 1024) return;
  await call(`/archivos/${encodeURIComponent(roomId)}/miniatura`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    body: png as Uint8Array<ArrayBuffer>,
  });
}

export async function cloudThumbnail(roomId: string): Promise<Blob | undefined> {
  try {
    const response = await call(`/archivos/${encodeURIComponent(roomId)}/miniatura`);
    if (response.status === 204) return undefined;
    return await response.blob();
  } catch {
    return undefined;
  }
}

/** Vuelve a leer la lista de la cuenta. */
export async function refreshCloud(): Promise<CloudFile[] | undefined> {
  if (useAccount.getState().status !== 'signed-in') {
    useCloud.setState({ files: undefined });
    return undefined;
  }
  try {
    const files = await listCloudFiles();
    useCloud.setState({ files, error: undefined });
    return files;
  } catch (error) {
    useCloud.setState({ error: error instanceof Error ? error.message : String(error) });
    return undefined;
  }
}

/** ¿El documento del dispositivo está en una sala de este servidor con permiso de edición? */
async function editableRoom(doc: StoredDocument) {
  if (!doc.remote || doc.remote.url !== SYNC_URL) return undefined;
  const { readToken } = await import('@oblicua-canvas/sync');
  return readToken(doc.remote.token)?.permission === 'write' ? doc.remote : undefined;
}

/**
 * Sube a la nube un documento que solo está en este dispositivo: crea su sala en la cuenta,
 * manda el contenido y lo deja conectado (como Compartir). El abierto se conecta en el lugar;
 * los demás se abren en segundo plano el tiempo justo para subirlos.
 */
async function upload(doc: StoredDocument): Promise<string | undefined> {
  const { roomId, token } = await addCloudFile({ name: doc.name, updatedAt: doc.updatedAt });
  const link = { url: SYNC_URL, roomId, token };
  const open = currentDocument();
  if (open?.id === doc.id && open.connect) {
    trackRemote(open.connect(link), open.session);
    return roomId;
  }
  const { pushStoredDocument } = await import('@oblicua-canvas/sync');
  const pushed = await pushStoredDocument(await documentRepository(), doc.id, link);
  return pushed ? roomId : undefined;
}

/** Lo que el Inicio sabía del documento sin cuenta (favorito, papelera, proyecto) sube con él. */
async function carryMeta(roomId: string, doc: StoredDocument): Promise<void> {
  if (!doc.favorite && doc.trashedAt === undefined && doc.project === undefined) return;
  await updateCloudFile(roomId, {
    ...(doc.favorite ? { favorite: true } : {}),
    ...(doc.trashedAt !== undefined ? { trashedAt: doc.trashedAt } : {}),
    ...(doc.project !== undefined ? { project: doc.project } : {}),
  });
}

let uploading: Promise<void> | undefined;

/**
 * Pone en la cuenta todos los documentos de este navegador: los que ya están en una sala
 * propia se suman a la lista, y los que solo están acá se suben. Los compartidos para ver
 * (de otra persona) no se tocan.
 */
export function uploadLocalDocuments(): Promise<void> {
  uploading ??= (async () => {
    if (useAccount.getState().status !== 'signed-in') return;
    useCloud.setState({ uploading: true });
    try {
      const files = (await refreshCloud()) ?? [];
      const known = new Set(files.map((file) => file.roomId));
      const repository = await documentRepository();
      for (const doc of await repository.list()) {
        try {
          const room = await editableRoom(doc);
          if (room) {
            if (!known.has(room.roomId)) {
              await addCloudFile({
                name: doc.name,
                updatedAt: doc.updatedAt,
                roomId: room.roomId,
                token: room.token,
              });
              await carryMeta(room.roomId, doc);
            }
          } else if (!doc.remote) {
            const roomId = await upload(doc);
            if (roomId) await carryMeta(roomId, doc);
          }
        } catch (error) {
          console.error('Oblicua Canvas: no se pudo subir un documento a la cuenta', error);
        }
      }
      await refreshCloud();
    } finally {
      useCloud.setState({ uploading: false });
      uploading = undefined;
    }
  })();
  return uploading;
}

/** El documento abierto, si es de la cuenta: su sala. */
export async function openCloudRoom(): Promise<string | undefined> {
  const open = currentDocument();
  const remote = open?.remote;
  if (!remote || remote.url !== SYNC_URL || remote.permission !== 'write') return undefined;
  const files = useCloud.getState().files;
  return files?.some((file) => file.roomId === remote.roomId) ? remote.roomId : undefined;
}

/** Al entrar se suben los documentos de este navegador; al salir se olvida la lista. */
export function startCloud(): void {
  onAccountChange((profile) => {
    if (profile) void uploadLocalDocuments();
    else useCloud.setState({ files: undefined, error: undefined });
  });
}
