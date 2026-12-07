import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import { placedSize, placeImages } from './images';

const KEY = 'a'.repeat(64);

function example() {
  return Session.fromFile(exampleFile(), { idGenerator: sequentialIds('t') });
}

describe('placeImages', () => {
  it('coloca cada imagen a su tamaño, en fila y centrada, y las selecciona', () => {
    const session = example();
    const ids = session.execute(placeImages, {
      images: [
        { asset: KEY, width: 100, height: 50, name: 'foto' },
        { asset: KEY, width: 40, height: 80, name: 'otra' },
      ],
      center: { x: 0, y: 0 },
    });
    expect(ids).toHaveLength(2);
    expect(session.selection).toEqual(ids);
    const [first, second] = ids.map((id) => session.doc.require(id));
    // Ancho total 100 + 20 + 40 = 160; alto máximo 80.
    expect(first).toMatchObject({
      type: 'rectangle',
      name: 'foto',
      size: { width: 100, height: 50 },
      transform: [1, 0, 0, 1, -80, -25],
      fills: [{ type: 'image', asset: KEY, scaleMode: 'fill', imageSize: { width: 100 } }],
    });
    expect(second).toMatchObject({ transform: [1, 0, 0, 1, 40, -40] });
    // Deshacer las saca juntas.
    session.undo();
    expect(ids.some((id) => session.doc.has(id))).toBe(false);
  });

  it('achica las imágenes enormes a 4096 px de lado, con la misma proporción', () => {
    expect(placedSize(8192, 2048)).toEqual({ width: 4096, height: 1024 });
    expect(placedSize(300, 200)).toEqual({ width: 300, height: 200 });
  });
});
