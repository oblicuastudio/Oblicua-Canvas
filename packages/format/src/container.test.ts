import { strFromU8, strToU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import ejemplo from '../fixtures/ejemplo.ocanvas.json';
import { isZip, OBLICUA_MIME, readOblicua, readOblicuaAny, writeOblicua } from './container';
import { parseOblicua, serializeOblicuaJson } from './io';
import { jsonEqual } from './json';

const file = (() => {
  const result = parseOblicua(ejemplo);
  if (!result.ok) throw new Error('El ejemplo no es válido');
  return result.file;
})();
const now = () => new Date('2026-12-07T12:00:00Z');

describe('contenedor .ocanvas', () => {
  it('ida y vuelta: el documento queda igual', async () => {
    const bytes = await writeOblicua(file, { now });
    expect(isZip(bytes)).toBe(true);
    const read = readOblicua(bytes);
    expect(read.ok).toBe(true);
    if (read.ok) expect(jsonEqual(read.file, file)).toBe(true);
    expect(read.manifest?.pages.map((page) => page.id)).toEqual(
      file.document.children.map((p) => p.id),
    );
    expect(read.manifest?.modified).toBe('2026-12-07T12:00:00.000Z');
  });

  it('mimetype va primero y sin comprimir; document.json es el JSON plano', async () => {
    const bytes = await writeOblicua(file, { now });
    // Encabezado local del primer archivo: nombre en el byte 30, método en el 8 (0 = sin comprimir).
    expect(strFromU8(bytes.subarray(30, 38))).toBe('mimetype');
    expect(bytes[8]).toBe(0);
    const entries = unzipSync(bytes);
    expect(strFromU8(entries.mimetype as Uint8Array)).toBe(OBLICUA_MIME);
    expect(strFromU8(entries['document.json'] as Uint8Array)).toBe(serializeOblicuaJson(file));
  });

  it('guarda miniatura y assets por hash, sin repetir', async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const bytes = await writeOblicua(file, {
      now,
      thumbnail: png,
      assets: [
        { bytes: new Uint8Array([1, 2, 3]), extension: 'png' },
        { bytes: new Uint8Array([1, 2, 3]), extension: 'png' },
      ],
    });
    const read = readOblicua(bytes);
    expect(read.thumbnail).toEqual(png);
    expect(read.manifest?.assets).toHaveLength(1);
    expect(read.manifest?.assets[0]?.path).toBe(
      'assets/039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81.png',
    );
    expect(read.assets?.size).toBe(1);
  });

  it('lee también la variante plana y rechaza lo que no es Oblicua Canvas', () => {
    const plain = readOblicuaAny(strToU8(serializeOblicuaJson(file)));
    expect(plain.ok).toBe(true);
    expect(readOblicuaAny(strToU8('hola')).ok).toBe(false);
    expect(readOblicua(new Uint8Array([80, 75, 3, 4, 0, 0])).ok).toBe(false);
  });

  it('un ZIP con otro tipo o sin document.json no se abre', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const other = zipSync({ mimetype: strToU8('application/zip') });
    const read = readOblicua(other);
    expect(read.ok).toBe(false);
    const empty = zipSync({ mimetype: strToU8(OBLICUA_MIME) });
    expect(readOblicua(empty).ok).toBe(false);
  });
});
