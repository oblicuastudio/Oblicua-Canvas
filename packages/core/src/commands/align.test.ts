import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import { alignNodes, canAlign, distributeNodes } from './align';
import { createNode } from './nodes';

function session() {
  return Session.fromFile(exampleFile(), { idGenerator: sequentialIds('a') });
}

const box = (s: Session, id: string) => s.doc.worldBounds(id);

describe('alinear', () => {
  it('varios nodos se alinean a la caja que los envuelve', () => {
    const s = session();
    // Onda (100, 360, 200 × 40) y línea (rotada, caja desde x = 400 - 84,85).
    s.select(['vector000001', 'frame0000001']);
    s.execute(alignNodes, { edge: 'right' });
    expect(box(s, 'vector000001')?.x).toBe(260);
    s.execute(alignNodes, { edge: 'top' });
    expect(box(s, 'vector000001')?.y).toBe(80);
    s.execute(alignNodes, { edge: 'center' });
    expect(box(s, 'vector000001')?.x).toBe(180);
    s.execute(alignNodes, { edge: 'middle' });
    expect(box(s, 'vector000001')?.y).toBe(180);
    s.execute(alignNodes, { edge: 'left' });
    expect(box(s, 'vector000001')?.x).toBe(100);
    s.execute(alignNodes, { edge: 'bottom' });
    expect(box(s, 'vector000001')).toMatchObject({ y: 280, height: 40 });
  });

  it('un nodo solo se alinea a su contenedor; en la página no hace nada', () => {
    const s = session();
    s.execute(alignNodes, { ids: ['group0000001'], edge: 'right' });
    expect(box(s, 'group0000001')).toMatchObject({ x: 460 - 176 });
    const before = s.toFile();
    s.execute(alignNodes, { ids: ['vector000001'], edge: 'left' });
    expect(s.toFile()).toEqual(before);
  });
});

describe('qué se puede alinear', () => {
  it('una capa sola en la página no, y las de un auto-layout tampoco', () => {
    const s = Session.create({ idGenerator: sequentialIds('q') });
    const size = { width: 100, height: 100 };
    const frame = s.execute(createNode, {
      type: 'frame',
      props: { size, layout: { mode: 'vertical' } },
    });
    const make = (props: object = {}) =>
      s.execute(createNode, {
        type: 'rectangle',
        parent: frame,
        props: { size: { width: 11, height: 11 }, ...props },
      });
    const [a, b] = [make(), make()];
    const free = make({ layoutChild: { absolute: true } });
    expect(canAlign(s.doc, [frame])).toBe(false);
    expect(canAlign(s.doc, [a, b])).toBe(false);
    expect(canAlign(s.doc, [free])).toBe(true);
    // Centrar 11 en 100 da 44,5: queda en un píxel entero.
    s.execute(alignNodes, { ids: [free], edge: 'center' });
    expect(box(s, free)?.x).toBe(45);
  });
});

describe('distribuir', () => {
  it('deja espacios iguales sin mover los extremos', () => {
    const s = Session.create({ idGenerator: sequentialIds('d') });
    const make = (x: number, width: number) =>
      s.execute(createNode, {
        type: 'rectangle',
        props: { transform: [1, 0, 0, 1, x, 0], size: { width, height: 10 } },
      });
    const a = make(0, 10);
    const b = make(17, 30);
    const c = make(100, 20);
    s.execute(distributeNodes, { ids: [c, a, b], axis: 'x' });
    expect(box(s, a)?.x).toBe(0);
    expect(box(s, c)?.x).toBe(100);
    // Espacio total 120 − 60 ocupados = 60, en dos huecos de 30.
    expect(box(s, b)?.x).toBe(40);
  });

  it('con menos de tres nodos no hace nada', () => {
    const s = session();
    const before = s.toFile();
    s.execute(distributeNodes, { ids: ['vector000001', 'line00000001'], axis: 'y' });
    expect(s.toFile()).toEqual(before);
  });
});
