/**
 * Notificaciones de comentarios (ADR 0086), como la campanita de Figma.
 *
 * - Cada sala recuerda quiénes la tienen en su cuenta (`members`) y quiénes escribieron en cada
 *   hilo (`threads`). No se lee el documento: el editor avisa al publicar.
 * - Cada cuenta tiene su bandeja (`Inbox`), con los últimos avisos.
 *
 * Los cambios son funciones puras: la memoria, el disco y los Durable Objects las aplican igual.
 */

export type NoticeKind = 'mencion' | 'respuesta' | 'comentario';

export interface Notice {
  readonly id: string;
  readonly kind: NoticeKind;
  readonly roomId: string;
  readonly threadId: string;
  /** Nombre del archivo al avisar. */
  readonly fileName: string;
  /** Quién escribió. */
  readonly from: string;
  /** El principio del mensaje. */
  readonly excerpt: string;
  readonly createdAt: number;
  readonly read?: true;
}

export interface RoomMember {
  readonly id: string;
  readonly name: string;
}

export interface RoomPeople {
  readonly members: readonly RoomMember[];
  /** Hilo → cuentas que escribieron en él. */
  readonly threads: Readonly<Record<string, readonly string[]>>;
}

export type RoomChange =
  | { readonly type: 'join'; readonly member: RoomMember }
  | { readonly type: 'leave'; readonly userId: string }
  | { readonly type: 'thread'; readonly threadId: string; readonly userId: string };

export interface Inbox {
  readonly notices: readonly Notice[];
  /** Ya se anotó a la cuenta en las salas de sus archivos (una vez, al estrenar los avisos). */
  readonly synced?: true;
  /** Avisos mandados en la hora en curso, para el tope. */
  readonly sent?: { readonly hour: number; readonly count: number };
}

export type InboxChange =
  | { readonly type: 'deliver'; readonly notice: Notice }
  | { readonly type: 'read'; readonly ids?: readonly string[] }
  | { readonly type: 'synced' }
  | { readonly type: 'sent'; readonly hour: number };

export const MAX_NOTICES = 200;
export const MAX_ROOM_MEMBERS = 500;
export const MAX_ROOM_THREADS = 2000;
export const MAX_THREAD_PEOPLE = 100;
/** Comentarios con aviso por cuenta y por hora. */
export const MAX_SENT_PER_HOUR = 60;
export const MAX_EXCERPT = 140;
export const THREAD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const EMPTY_ROOM: RoomPeople = { members: [], threads: {} };
export const EMPTY_INBOX: Inbox = { notices: [] };

export function changeRoom(room: RoomPeople, change: RoomChange): RoomPeople {
  switch (change.type) {
    case 'join': {
      const rest = room.members.filter((member) => member.id !== change.member.id);
      return { ...room, members: [...rest, change.member].slice(-MAX_ROOM_MEMBERS) };
    }
    case 'leave':
      return { ...room, members: room.members.filter((member) => member.id !== change.userId) };
    case 'thread': {
      const people = room.threads[change.threadId] ?? [];
      if (people.includes(change.userId)) return room;
      const threads = { ...room.threads, [change.threadId]: [...people, change.userId] };
      const ids = Object.keys(threads);
      // Los hilos más viejos se olvidan primero (las claves guardan el orden de llegada).
      for (const old of ids.slice(0, Math.max(0, ids.length - MAX_ROOM_THREADS))) {
        delete threads[old];
      }
      threads[change.threadId] = (threads[change.threadId] ?? []).slice(-MAX_THREAD_PEOPLE);
      return { ...room, threads };
    }
  }
}

export function changeInbox(inbox: Inbox, change: InboxChange): Inbox {
  switch (change.type) {
    case 'deliver':
      return {
        ...inbox,
        notices: [
          change.notice,
          ...inbox.notices.filter((notice) => notice.id !== change.notice.id),
        ].slice(0, MAX_NOTICES),
      };
    case 'read': {
      const ids = change.ids && new Set(change.ids);
      return {
        ...inbox,
        notices: inbox.notices.map((notice) =>
          notice.read || (ids && !ids.has(notice.id)) ? notice : { ...notice, read: true },
        ),
      };
    }
    case 'synced':
      return { ...inbox, synced: true };
    case 'sent': {
      const count = inbox.sent?.hour === change.hour ? inbox.sent.count + 1 : 1;
      return { ...inbox, sent: { hour: change.hour, count } };
    }
  }
}

/**
 * A quién avisar de un comentario: un hilo nuevo, a todos los que tienen el archivo; una
 * respuesta, a quienes escribieron en el hilo; una mención, a esa persona (si tiene el archivo).
 * Nunca a quien lo escribió.
 */
export function recipients(
  room: RoomPeople,
  post: {
    readonly from: string;
    readonly threadId: string;
    readonly isNew: boolean;
    readonly mentions: readonly string[];
  },
): Map<string, NoticeKind> {
  const members = new Set(room.members.map((member) => member.id));
  const to = new Map<string, NoticeKind>();
  if (post.isNew) for (const id of members) to.set(id, 'comentario');
  else for (const id of room.threads[post.threadId] ?? []) to.set(id, 'respuesta');
  for (const id of post.mentions) if (members.has(id)) to.set(id, 'mencion');
  to.delete(post.from);
  return to;
}

export const unreadCount = (inbox: Inbox) => inbox.notices.filter((notice) => !notice.read).length;
