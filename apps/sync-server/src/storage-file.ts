import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Storage } from './storage.ts';

/**
 * Guarda cada sala en un archivo dentro de `dir`. El nombre es el SHA-256 de la sala y el tipo
 * de CRDT, así que cualquier id (con barras, puntos o mayúsculas) es seguro como nombre de
 * archivo. Escribe a un temporal y lo renombra, para que un corte no deje un archivo a medias.
 */
export class FileStorage implements Storage {
  private readonly dir: string;
  private nextTemp = 0;

  constructor(dir: string) {
    this.dir = dir;
  }

  /** Ruta del archivo de una sala. */
  pathFor(roomId: string, crdtType: string): string {
    const name = createHash('sha256').update(`${crdtType}\n${roomId}`).digest('hex');
    return join(this.dir, `${name}.loro`);
  }

  async load(roomId: string, crdtType: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(this.pathFor(roomId, crdtType)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async save(roomId: string, crdtType: string, data: Uint8Array): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const target = this.pathFor(roomId, crdtType);
    const temp = `${target}.${process.pid}.${this.nextTemp++}.tmp`;
    try {
      await writeFile(temp, data);
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }
}
