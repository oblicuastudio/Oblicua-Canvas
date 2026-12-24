/**
 * Archivos de cada cuenta (H38, ADR 0055 y 0057). Un archivo en la nube es una sala del servidor de
 * sync: acá solo se guarda qué salas tiene cada persona, con su nombre, su fecha y una
 * miniatura. El contenido sigue en la sala. También las cuentas (mail y contraseña, ADR 0057).
 */
import {
  changeInbox,
  changeRoom,
  EMPTY_INBOX,
  EMPTY_ROOM,
  type Inbox,
  type InboxChange,
  type RoomChange,
  type RoomPeople,
} from './notices.ts';
import type { PasswordHash } from './passwords.ts';

export interface AccountFile {
  readonly roomId: string;
  readonly name: string;
  /** Última modificación, en milisegundos. */
  readonly updatedAt: number;
  /** Marcado como favorito en el Inicio. */
  readonly favorite?: true;
  /** Cuándo se movió a la papelera del Inicio. */
  readonly trashedAt?: number;
  /** Proyecto del Inicio en el que está. */
  readonly project?: string;
}

/** Un proyecto del Inicio: una carpeta con nombre para ordenar los archivos. */
export interface AccountProject {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
  /** `false`: no se ve en el costado del Inicio. Sin el dato, está fijado. */
  readonly pinned?: false;
}

export interface AccountStore {
  list(userId: string): Promise<AccountFile[]>;
  get(userId: string, roomId: string): Promise<AccountFile | undefined>;
  put(userId: string, file: AccountFile): Promise<void>;
  remove(userId: string, roomId: string): Promise<boolean>;
  /** Miniatura PNG del archivo. */
  thumbnail(userId: string, roomId: string): Promise<Uint8Array | undefined>;
  setThumbnail(userId: string, roomId: string, png: Uint8Array): Promise<void>;
  /** Proyectos del Inicio de la cuenta. */
  projects(userId: string): Promise<AccountProject[]>;
  setProjects(userId: string, projects: AccountProject[]): Promise<void>;
  /** Quiénes tienen la sala en su cuenta y quiénes escribieron en cada hilo (ADR 0086). */
  room(roomId: string): Promise<RoomPeople>;
  changeRoom(roomId: string, change: RoomChange): Promise<RoomPeople>;
  /** Bandeja de avisos de la cuenta (ADR 0086). */
  inbox(userId: string): Promise<Inbox>;
  changeInbox(userId: string, change: InboxChange): Promise<Inbox>;
}

/** Tope de archivos por cuenta. */
export const MAX_ACCOUNT_FILES = 2000;
/** Tope de proyectos por cuenta. */
export const MAX_ACCOUNT_PROJECTS = 200;
export const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** Tope de una miniatura (cabe en un valor de Durable Objects, de hasta 128 KiB). */
export const MAX_THUMBNAIL_BYTES = 120 * 1024;
export const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const USER_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export class MemoryAccountStore implements AccountStore {
  private readonly files = new Map<string, Map<string, AccountFile>>();
  private readonly thumbnails = new Map<string, Uint8Array>();
  private readonly projectLists = new Map<string, AccountProject[]>();
  private readonly rooms = new Map<string, RoomPeople>();
  private readonly inboxes = new Map<string, Inbox>();

  private of(userId: string): Map<string, AccountFile> {
    let files = this.files.get(userId);
    if (!files) {
      files = new Map();
      this.files.set(userId, files);
    }
    return files;
  }

  async list(userId: string): Promise<AccountFile[]> {
    return [...this.of(userId).values()];
  }

  async get(userId: string, roomId: string): Promise<AccountFile | undefined> {
    return this.of(userId).get(roomId);
  }

  async put(userId: string, file: AccountFile): Promise<void> {
    this.of(userId).set(file.roomId, file);
  }

  async remove(userId: string, roomId: string): Promise<boolean> {
    this.thumbnails.delete(`${userId}/${roomId}`);
    return this.of(userId).delete(roomId);
  }

  async thumbnail(userId: string, roomId: string): Promise<Uint8Array | undefined> {
    return this.thumbnails.get(`${userId}/${roomId}`);
  }

  async setThumbnail(userId: string, roomId: string, png: Uint8Array): Promise<void> {
    this.thumbnails.set(`${userId}/${roomId}`, png);
  }

  async projects(userId: string): Promise<AccountProject[]> {
    return [...(this.projectLists.get(userId) ?? [])];
  }

  async setProjects(userId: string, projects: AccountProject[]): Promise<void> {
    this.projectLists.set(userId, [...projects]);
  }

  async room(roomId: string): Promise<RoomPeople> {
    return this.rooms.get(roomId) ?? EMPTY_ROOM;
  }

  async changeRoom(roomId: string, change: RoomChange): Promise<RoomPeople> {
    const next = changeRoom(await this.room(roomId), change);
    this.rooms.set(roomId, next);
    return next;
  }

  async inbox(userId: string): Promise<Inbox> {
    return this.inboxes.get(userId) ?? EMPTY_INBOX;
  }

  async changeInbox(userId: string, change: InboxChange): Promise<Inbox> {
    const next = changeInbox(await this.inbox(userId), change);
    this.inboxes.set(userId, next);
    return next;
  }
}

// ── Usuarios (ADR 0057) ──────────────────────────────────────────────────────────

/** Una cuenta de Oblicua Canvas: mail, nombre y la derivación de la contraseña. */
export interface StoredUser {
  readonly id: string;
  /** En minúsculas y sin espacios: es la clave para encontrarla. */
  readonly email: string;
  readonly name: string;
  readonly password: PasswordHash;
  readonly createdAt: number;
  /** Intentos fallidos seguidos y hasta cuándo queda bloqueada la entrada. */
  readonly failures?: number;
  readonly lockedUntil?: number;
}

export interface UserStore {
  find(email: string): Promise<StoredUser | undefined>;
  /** `false` si ya hay una cuenta con ese mail. */
  create(user: StoredUser): Promise<boolean>;
  update(user: StoredUser): Promise<void>;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export class MemoryUserStore implements UserStore {
  private readonly users = new Map<string, StoredUser>();

  async find(email: string): Promise<StoredUser | undefined> {
    return this.users.get(normalizeEmail(email));
  }

  async create(user: StoredUser): Promise<boolean> {
    if (this.users.has(user.email)) return false;
    this.users.set(user.email, user);
    return true;
  }

  async update(user: StoredUser): Promise<void> {
    this.users.set(user.email, user);
  }
}
