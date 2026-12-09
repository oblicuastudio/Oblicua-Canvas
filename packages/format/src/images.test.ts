import { describe, expect, it } from 'vitest';
import minimo from '../fixtures/minimo.ocanvas.json';
import { parseOblicua } from './io';
import type { JsonObject } from './json';

const KEY = 'f'.repeat(64);

/** El archivo mínimo con un rectángulo con los rellenos y efectos dados. */
function withRectangle(props: JsonObject, extra: JsonObject = {}): JsonObject {
  const rect = { id: 'rect', type: 'rectangle', size: { width: 10, height: 10 }, ...props };
  const page = { ...minimo.document.children[0], children: [rect] };
  return { ...minimo, document: { ...minimo.document, children: [page] }, ...extra };
}

describe('formato 1.1: imágenes y efectos', () => {
  it('un relleno de imagen completa sus valores por defecto', () => {
    const result = parseOblicua(
      withRectangle({ fills: [{ type: 'image', asset: KEY, imageSize: { width: 4, height: 2 } }] }),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const rect = result.file.document.children[0]?.children.at(-1);
    expect(rect).toMatchObject({
      fills: [
        {
          type: 'image',
          scaleMode: 'fill',
          transform: [1, 0, 0, 1, 0, 0],
          scale: 1,
          filters: { exposure: 0, contrast: 0, saturation: 0 },
          opacity: 1,
        },
      ],
      effects: [],
    });
  });

  it('rechaza una clave que no es un SHA-256 y ajustes fuera de rango', () => {
    const bad = (paint: JsonObject) => parseOblicua(withRectangle({ fills: [paint] })).ok;
    const size = { width: 1, height: 1 };
    expect(bad({ type: 'image', asset: 'foto.png', imageSize: size })).toBe(false);
    expect(bad({ type: 'image', asset: KEY, imageSize: size, filters: { exposure: 2 } })).toBe(
      false,
    );
    expect(bad({ type: 'image', asset: KEY, imageSize: size, scaleMode: 'stretch' })).toBe(false);
  });

  it('los efectos completan sus valores como Figma (sombra negra al 25 %, 4 px abajo)', () => {
    const result = parseOblicua(
      withRectangle({ effects: [{ type: 'drop-shadow' }, { type: 'background-blur' }] }),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const rect = result.file.document.children[0]?.children.at(-1);
    expect(rect).toMatchObject({
      effects: [
        {
          type: 'drop-shadow',
          color: { r: 0, g: 0, b: 0, a: 0.25 },
          offset: { x: 0, y: 4 },
          radius: 4,
          spread: 0,
          visible: true,
        },
        { type: 'background-blur', radius: 4, visible: true },
      ],
    });
    expect(parseOblicua(withRectangle({ effects: [{ type: 'glow' }] })).ok).toBe(false);
  });

  it('la variante JSON puede llevar los assets en base64', () => {
    const result = parseOblicua(
      withRectangle({}, { assets: { [KEY]: { mime: 'image/png', data: 'AAAA' } } }),
    );
    expect(result.ok && result.file.assets?.[KEY]?.mime).toBe('image/png');
  });
});
