import { type Rect, rectsIntersect } from '@oblicua-canvas/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SpatialIndex } from './index';

const box = (x: number, y: number, width = 10, height = 10): Rect => ({ x, y, width, height });

describe('índice espacial', () => {
  it('encuentra lo que toca un rectángulo o un punto', () => {
    const index = new SpatialIndex();
    index.set('a', box(0, 0));
    index.set('b', box(100, 100));
    expect(index.size).toBe(2);
    expect(index.search(box(5, 5, 1, 1))).toEqual(['a']);
    expect(index.search(box(10, 10, 0, 0))).toEqual(['a']);
    expect(index.searchPoint({ x: 99, y: 99 })).toEqual([]);
    expect(index.searchPoint({ x: 99, y: 99 }, 1)).toEqual(['b']);
    expect(index.bounds()).toEqual({ x: 0, y: 0, width: 110, height: 110 });
    expect(index.get('b')).toEqual(box(100, 100));
  });

  it('mover, quitar y vaciar', () => {
    const index = new SpatialIndex();
    index.load([
      ['a', box(0, 0)],
      ['b', box(50, 50)],
    ]);
    index.set('a', box(200, 200));
    expect(index.search(box(0, 0, 20, 20))).toEqual([]);
    index.set('b', undefined);
    expect(index.has('b')).toBe(false);
    index.delete('nada');
    index.load([['a', box(0, 0)]]);
    expect(index.size).toBe(1);
    expect(index.search(box(0, 0))).toEqual(['a']);
    index.clear();
    expect(index.size).toBe(0);
    expect(index.bounds()).toBeUndefined();
    expect(index.get('a')).toBeUndefined();
  });

  it('con muchos cambios o con pocos responde igual que una búsqueda lineal', () => {
    const rect = fc
      .tuple(
        fc.integer({ min: -500, max: 500 }),
        fc.integer({ min: -500, max: 500 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
      )
      .map(([x, y, width, height]) => box(x, y, width, height));
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 99 }), fc.option(rect)), { maxLength: 300 }),
        fc.integer({ min: 1, max: 300 }),
        rect,
        (changes, batch, query) => {
          const index = new SpatialIndex();
          const truth = new Map<string, Rect>();
          for (let i = 0; i < changes.length; i += batch) {
            const slice = changes
              .slice(i, i + batch)
              .map(([n, r]) => [`n${n}`, r ?? undefined] as const);
            index.update(slice);
            for (const [id, r] of slice) {
              if (r) truth.set(id, r);
              else truth.delete(id);
            }
          }
          const expected = [...truth].filter(([, r]) => rectsIntersect(r, query)).map(([id]) => id);
          expect(index.search(query).sort()).toEqual(expected.sort());
          expect(index.size).toBe(truth.size);
        },
      ),
    );
  });
});
