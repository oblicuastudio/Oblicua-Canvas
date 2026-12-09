import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryStorage } from './storage.ts';
import { FileStorage } from './storage-file.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'oblicua-canvas-sync-'));
  dirs.push(dir);
  return dir;
}

describe('MemoryStorage', () => {
  it('guarda copias y distingue sala y tipo de CRDT', async () => {
    const storage = new MemoryStorage();
    const data = new Uint8Array([1, 2, 3]);
    await storage.save('sala', '%LOR', data);
    data[0] = 9;
    expect(await storage.load('sala', '%LOR')).toEqual(new Uint8Array([1, 2, 3]));
    expect(await storage.load('sala', '%EPH')).toBeNull();
    expect(await storage.load('otra', '%LOR')).toBeNull();
  });
});

describe('FileStorage', () => {
  it('guarda y recupera, y sobrescribe', async () => {
    const storage = new FileStorage(join(await tempDir(), 'anidada', 'datos'));
    expect(await storage.load('sala', '%LOR')).toBeNull();
    await storage.save('sala', '%LOR', new Uint8Array([1, 2, 3]));
    await storage.save('sala', '%LOR', new Uint8Array([4, 5]));
    expect(await storage.load('sala', '%LOR')).toEqual(new Uint8Array([4, 5]));
  });

  it('cualquier id es seguro: el nombre del archivo es un hash', async () => {
    const dir = await tempDir();
    const storage = new FileStorage(dir);
    const nasty = '../../etc/passwd\\..:*?"<>|';
    await storage.save(nasty, '%LOR', new Uint8Array([7]));
    await storage.save('SALA', '%LOR', new Uint8Array([1]));
    await storage.save('sala', '%LOR', new Uint8Array([2]));
    expect(await storage.load(nasty, '%LOR')).toEqual(new Uint8Array([7]));
    // Mayúsculas y minúsculas son salas distintas aunque el sistema de archivos no las distinga.
    expect(await storage.load('SALA', '%LOR')).toEqual(new Uint8Array([1]));
    expect(await storage.load('sala', '%LOR')).toEqual(new Uint8Array([2]));
    const files = await readdir(dir);
    expect(files).toHaveLength(3);
    for (const file of files) expect(file).toMatch(/^[0-9a-f]{64}\.loro$/);
  });
});
