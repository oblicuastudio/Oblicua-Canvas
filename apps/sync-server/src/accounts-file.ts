import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type AccountFile,
  type AccountStore,
  ROOM_ID_PATTERN,
  USER_ID_PATTERN,
} from './accounts.ts';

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
}
