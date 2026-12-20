import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useAppView } from '../app-view';
import { SYNC_URL } from '../collab/collab';
import { useCommentsUi } from '../comments/comments-ui';
import { currentDocument, documentRepository, openDocumentTarget } from '../document';
import { accessToken, onAccountChange, useAccount } from './auth';
import { openCloudRoom, refreshCloud, useCloud } from './cloud';

/**
 * Avisos de comentarios (ADR 0086), como la campanita de Figma: con la cuenta abierta, quien
 * tiene un archivo se entera de los hilos nuevos, de las respuestas a sus hilos y de cuando lo
 * mencionan con @. El editor le avisa al servidor al publicar; la bandeja se consulta cada un
 * rato y al volver a la pestaña.
 */

export interface Notice {
  id: string;
  kind: 'mencion' | 'respuesta' | 'comentario';
  roomId: string;
  threadId: string;
  fileName: string;
  from: string;
  excerpt: string;
  createdAt: number;
  read?: true;
}

export interface Person {
  id: string;
  name: string;
}

interface NoticesState {
  notices: Notice[];
  unread: number;
}

export const useNotices = create<NoticesState>(() => ({ notices: [], unread: 0 }));

async function call(path: string, init: RequestInit = {}): Promise<Response | undefined> {
  const token = await accessToken();
  if (!token) return undefined;
  const { apiUrl } = await import('@oblicua-canvas/sync');
  try {
    const response = await fetch(`${apiUrl(SYNC_URL)}/api/cuenta${path}`, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
      },
    });
    return response.ok ? response : undefined;
  } catch {
    // Sin conexión los avisos esperan: no es un error que haya que mostrar.
    return undefined;
  }
}

export async function refreshNotices(): Promise<void> {
  if (useAccount.getState().status !== 'signed-in') {
    useNotices.setState({ notices: [], unread: 0 });
    return;
  }
  const response = await call('/avisos');
  if (!response) return;
  const body = (await response.json()) as { avisos: Notice[]; sinLeer: number };
  useNotices.setState({ notices: body.avisos, unread: body.sinLeer });
}

/** Marca leídos (sin ids, todos). Se ve enseguida; el servidor confirma. */
export async function markNoticesRead(ids?: readonly string[]): Promise<void> {
  const only = ids && new Set(ids);
  useNotices.setState(({ notices }) => {
    const next = notices.map((notice) =>
      notice.read || (only && !only.has(notice.id)) ? notice : { ...notice, read: true as const },
    );
    return { notices: next, unread: next.filter((notice) => !notice.read).length };
  });
  await call('/avisos/leidos', { method: 'POST', body: JSON.stringify(ids ? { ids } : {}) });
}

/** Quiénes tienen el archivo abierto en su cuenta, para sugerirlos con @. */
export function useRoomPeople(): readonly Person[] {
  const signedIn = useAccount((state) => state.status === 'signed-in');
  const files = useCloud((state) => state.files);
  const [people, setPeople] = useState<readonly Person[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `files` cambia cuando el archivo entra a la cuenta.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const roomId = signedIn ? await openCloudRoom() : undefined;
      const response = roomId
        ? await call(`/archivos/${encodeURIComponent(roomId)}/personas`)
        : undefined;
      const body = response ? ((await response.json()) as { personas: Person[] }) : undefined;
      const me = useAccount.getState().profile?.id;
      if (!cancelled) setPeople(body?.personas.filter((person) => person.id !== me) ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn, files]);
  return people;
}

/**
 * Al publicar un comentario en un archivo de la cuenta, le avisa al servidor (que decide a
 * quién). Sin cuenta, o en un archivo que solo está en este dispositivo, no hace nada.
 */
export async function notifyComment(post: {
  threadId: string;
  isNew: boolean;
  body: string;
  mentions: readonly string[];
}): Promise<void> {
  const roomId = await openCloudRoom();
  if (!roomId) return;
  await call('/avisos/comentario', {
    method: 'POST',
    body: JSON.stringify({
      roomId,
      threadId: post.threadId,
      nuevo: post.isNew,
      texto: post.body,
      menciones: post.mentions,
    }),
  });
}

/** Abre el archivo del aviso y va a su hilo, con la herramienta Comentar. */
export async function openNotice(notice: Notice): Promise<void> {
  if (!notice.read) void markNoticesRead([notice.id]);
  useCommentsUi.getState().focusThread(notice.threadId);
  const open = currentDocument();
  if (open?.remote?.roomId === notice.roomId) {
    useAppView.getState().setView('editor');
    return;
  }
  const repository = await documentRepository();
  const local = (await repository.list()).find(
    (doc) => doc.remote?.roomId === notice.roomId && doc.remote.url === SYNC_URL,
  );
  if (local) {
    await openDocumentTarget({ kind: 'stored', id: local.id });
    return;
  }
  const files = useCloud.getState().files ?? (await refreshCloud()) ?? [];
  const file = files.find((entry) => entry.roomId === notice.roomId);
  if (!file) throw new Error('Ese archivo ya no está en tu cuenta');
  await openDocumentTarget({ kind: 'room', roomId: file.roomId, token: file.token });
}

const POLL_MS = 60_000;

/** Con la cuenta abierta, la bandeja se lee al entrar, cada minuto y al volver a la pestaña. */
export function startNotices(): void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const poll = () => {
    if (document.visibilityState === 'visible') void refreshNotices();
  };
  onAccountChange((profile) => {
    clearInterval(timer);
    timer = undefined;
    document.removeEventListener('visibilitychange', poll);
    if (!profile) {
      useNotices.setState({ notices: [], unread: 0 });
      return;
    }
    void refreshNotices();
    timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', poll);
  });
}
