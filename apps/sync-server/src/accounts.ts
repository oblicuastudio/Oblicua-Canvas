/**
 * Archivos de cada cuenta (H38, ADR 0055). Un archivo en la nube es una sala del servidor de
 * sync: acá solo se guarda qué salas tiene cada persona, con su nombre, su fecha y una
 * miniatura. El contenido sigue en la sala.
 */

export interface AccountFile {
  readonly roomId: string;
  readonly name: string;
  /** Última modificación, en milisegundos. */
  readonly updatedAt: number;
}

export interface AccountStore {
  list(userId: string): Promise<AccountFile[]>;
  get(userId: string, roomId: string): Promise<AccountFile | undefined>;
  put(userId: string, file: AccountFile): Promise<void>;
  remove(userId: string, roomId: string): Promise<boolean>;
  /** Miniatura PNG del archivo. */
  thumbnail(userId: string, roomId: string): Promise<Uint8Array | undefined>;
  setThumbnail(userId: string, roomId: string, png: Uint8Array): Promise<void>;
}

/** Tope de archivos por cuenta. */
export const MAX_ACCOUNT_FILES = 2000;
/** Tope de una miniatura (cabe en un valor de Durable Objects, de hasta 128 KiB). */
export const MAX_THUMBNAIL_BYTES = 120 * 1024;
export const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const USER_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export class MemoryAccountStore implements AccountStore {
  private readonly files = new Map<string, Map<string, AccountFile>>();
  private readonly thumbnails = new Map<string, Uint8Array>();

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
}
