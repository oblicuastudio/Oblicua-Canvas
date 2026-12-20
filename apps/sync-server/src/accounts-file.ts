import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type AccountFile,
  type AccountProject,
  type AccountStore,
  normalizeEmail,
  ROOM_ID_PATTERN,
  type StoredUser,
  USER_ID_PATTERN,
  type UserStore,
} from './accounts.ts';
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

/**
 * En disco, para Node y Docker: una carpeta por cuenta con `archivos.json` y las miniaturas.
 * Cada escritura va a un archivo temporal y se renombra, así un corte no deja un JSON a medias.
 */
export class FileAccountStore implements AccountStore {
  private readonly dir: string;
  /** Escrituras de una misma cuenta, de a una. */
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(dir: string) {
    this.dir = dir;
  }

  private folder(userId: string): string {
    if (!USER_ID_PATTERN.test(userId)) throw new Error('Id de cuenta inválido');
    return join(this.dir, userId);
  }

  private async read(userId: string): Promise<AccountFile[]> {
    try {
      const text = await readFile(join(this.folder(userId), 'archivos.json'), 'utf8');
      const value: unknown = JSON.parse(text);
      return Array.isArray(value) ? (value as AccountFile[]) : [];
    } catch {
      return [];
    }
  }

  private async write(userId: string, files: AccountFile[]): Promise<void> {
    const folder = this.folder(userId);
    await mkdir(folder, { recursive: true });
    const target = join(folder, 'archivos.json');
    const temp = `${target}.${crypto.randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(files));
    await rename(temp, target);
  }

  private serial<T>(userId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(userId) ?? Promise.resolve();
    const next = previous.then(work, work);
    this.queues.set(
      userId,
      next.catch(() => undefined),
    );
    return next;
  }

  list(userId: string): Promise<AccountFile[]> {
    return this.read(userId);
  }

  async get(userId: string, roomId: string): Promise<AccountFile | undefined> {
    return (await this.read(userId)).find((file) => file.roomId === roomId);
  }

  put(userId: string, file: AccountFile): Promise<void> {
    return this.serial(userId, async () => {
      const files = (await this.read(userId)).filter((entry) => entry.roomId !== file.roomId);
      files.push(file);
      await this.write(userId, files);
    });
  }

  remove(userId: string, roomId: string): Promise<boolean> {
    if (!ROOM_ID_PATTERN.test(roomId)) return Promise.resolve(false);
    return this.serial(userId, async () => {
      const files = await this.read(userId);
      const rest = files.filter((file) => file.roomId !== roomId);
      if (rest.length === files.length) return false;
      await this.write(userId, rest);
      await rm(join(this.folder(userId), `${roomId}.png`), { force: true });
      return true;
    });
  }

  async thumbnail(userId: string, roomId: string): Promise<Uint8Array | undefined> {
    if (!ROOM_ID_PATTERN.test(roomId)) return undefined;
    try {
      return new Uint8Array(await readFile(join(this.folder(userId), `${roomId}.png`)));
    } catch {
      return undefined;
    }
  }

  async setThumbnail(userId: string, roomId: string, png: Uint8Array): Promise<void> {
    if (!ROOM_ID_PATTERN.test(roomId)) return;
    const folder = this.folder(userId);
    await mkdir(folder, { recursive: true });
    const target = join(folder, `${roomId}.png`);
    const temp = `${target}.${crypto.randomUUID()}.tmp`;
    await writeFile(temp, png);
    await rename(temp, target);
  }

  async projects(userId: string): Promise<AccountProject[]> {
    try {
      const text = await readFile(join(this.folder(userId), 'proyectos.json'), 'utf8');
      const value: unknown = JSON.parse(text);
      return Array.isArray(value) ? (value as AccountProject[]) : [];
    } catch {
      return [];
    }
  }

  setProjects(userId: string, projects: AccountProject[]): Promise<void> {
    return this.serial(userId, async () => {
      const folder = this.folder(userId);
      await mkdir(folder, { recursive: true });
      const target = join(folder, 'proyectos.json');
      const temp = `${target}.${crypto.randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(projects));
      await rename(temp, target);
    });
  }

  private async readJson<T>(path: string, fallback: T): Promise<T> {
    try {
      return JSON.parse(await readFile(path, 'utf8')) as T;
    } catch {
      return fallback;
    }
  }

  private async writeJson(path: string, value: unknown): Promise<void> {
    await mkdir(join(path, '..'), { recursive: true });
    const temp = `${path}.${crypto.randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(value));
    await rename(temp, path);
  }

  private roomPath(roomId: string): string {
    if (!ROOM_ID_PATTERN.test(roomId)) throw new Error('Id de sala inválido');
    return join(this.dir, '_salas', `${roomId}.json`);
  }

  room(roomId: string): Promise<RoomPeople> {
    return this.readJson(this.roomPath(roomId), EMPTY_ROOM);
  }

  changeRoom(roomId: string, change: RoomChange): Promise<RoomPeople> {
    return this.serial(`sala:${roomId}`, async () => {
      const next = changeRoom(await this.room(roomId), change);
      await this.writeJson(this.roomPath(roomId), next);
      return next;
    });
  }

  inbox(userId: string): Promise<Inbox> {
    return this.readJson(join(this.folder(userId), 'avisos.json'), EMPTY_INBOX);
  }

  changeInbox(userId: string, change: InboxChange): Promise<Inbox> {
    return this.serial(userId, async () => {
      const next = changeInbox(await this.inbox(userId), change);
      await this.writeJson(join(this.folder(userId), 'avisos.json'), next);
      return next;
    });
  }
}

/** Cuentas en disco: un JSON por cuenta, con el nombre del archivo derivado del mail. */
export class FileUserStore implements UserStore {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private path(email: string): string {
    const name = createHash('sha256').update(normalizeEmail(email)).digest('hex');
    return join(this.dir, `${name}.json`);
  }

  async find(email: string): Promise<StoredUser | undefined> {
    try {
      return JSON.parse(await readFile(this.path(email), 'utf8')) as StoredUser;
    } catch {
      return undefined;
    }
  }

  async create(user: StoredUser): Promise<boolean> {
    await mkdir(this.dir, { recursive: true });
    try {
      // `wx`: falla si ya existe, así dos registros a la vez no se pisan.
      await writeFile(this.path(user.email), JSON.stringify(user), { flag: 'wx' });
      return true;
    } catch {
      return false;
    }
  }

  async update(user: StoredUser): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const target = this.path(user.email);
    const temp = `${target}.${crypto.randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(user));
    await rename(temp, target);
  }
}
