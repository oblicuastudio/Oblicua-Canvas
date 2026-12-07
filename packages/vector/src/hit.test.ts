import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  distanceToPath,
  distanceToSegment,
  fitRadii,
  flattenPath,
  pointInEllipse,
  pointInPath,
  pointInRoundedRect,
} from './hit';
import type { PathCommand } from './path';
import { ellipsePath, roundedRectPath } from './shapes';

const square: PathCommand[] = [['M', 0, 0], ['L', 10, 0], ['L', 10, 10], ['L', 0, 10], ['Z']];
/** Cuadrado con un agujero cuadrado recorrido en el mismo sentido. */
const withHole: PathCommand[] = [
  ...square,
  ['M', 3, 3],
  ['L', 7, 3],
  ['L', 7, 7],
  ['L', 3, 7],
  ['Z'],
];

describe('punto dentro de un path', () => {
  it('cuadrado simple', () => {
    expect(pointInPath(square, 'nonzero', { x: 5, y: 5 })).toBe(true);
    expect(pointInPath(square, 'nonzero', { x: 11, y: 5 })).toBe(false);
    expect(pointInPath(square, 'nonzero', { x: -1, y: -1 })).toBe(false);
  });

  it('las reglas de relleno tratan distinto el agujero', () => {
    expect(pointInPath(withHole, 'nonzero', { x: 5, y: 5 })).toBe(true);
    expect(pointInPath(withHole, 'evenodd', { x: 5, y: 5 })).toBe(false);
    expect(pointInPath(withHole, 'evenodd', { x: 1, y: 5 })).toBe(true);
  });

  it('un tramo abierto se rellena como si estuviera cerrado', () => {
    const open: PathCommand[] = [
      ['M', 0, 0],
      ['L', 10, 0],
      ['L', 10, 10],
    ];
    expect(pointInPath(open, 'nonzero', { x: 8, y: 2 })).toBe(true);
    expect(pointInPath(open, 'nonzero', { x: 2, y: 8 })).toBe(false);
  });

  it('una elipse aplanada coincide con la fórmula', () => {
    const path = ellipsePath(200, 100);
    fc.assert(
      fc.property(
        fc.double({ min: -10, max: 210, noNaN: true }),
        fc.double({ min: -10, max: 110, noNaN: true }),
        (x, y) => {
          const exact = pointInEllipse(200, 100, { x, y });
          // Cerca del borde puede diferir por la aproximación: solo se compara lejos de él.
          const near = Math.abs(((x - 100) / 100) ** 2 + ((y - 50) / 50) ** 2 - 1) < 0.02;
          if (!near) expect(pointInPath(path, 'nonzero', { x, y }, 0.1)).toBe(exact);
        },
      ),
    );
  });
});

describe('distancia al contorno', () => {
  it('mide hasta el lado más cercano y respeta los tramos abiertos', () => {
    expect(distanceToPath(square, { x: 5, y: -3 })).toBeCloseTo(3);
    expect(distanceToPath(square, { x: 5, y: 4 })).toBeCloseTo(4);
    const line: PathCommand[] = [
      ['M', 0, 0],
      ['L', 10, 0],
    ];
    expect(distanceToPath(line, { x: 15, y: 0 })).toBeCloseTo(5);
    expect(distanceToPath([['M', 2, 2]], { x: 2, y: 5 })).toBeCloseTo(3);
    expect(distanceToPath([], { x: 0, y: 0 })).toBe(Number.POSITIVE_INFINITY);
  });

  it('a un segmento degenerado es la distancia al punto', () => {
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
  });

  it('las curvas se aplanan dentro de la tolerancia', () => {
    const arc: PathCommand[] = [
      ['M', 0, 0],
      ['C', 0, 50, 100, 50, 100, 0],
    ];
    const [polyline] = flattenPath(arc, 1);
    expect(polyline?.points.length).toBeGreaterThan(50);
    // El punto más bajo de esa cúbica es y = 37,5 en t = 0,5.
    expect(distanceToPath(arc, { x: 50, y: 37.5 }, 0.1)).toBeLessThan(0.1);
    expect(flattenPath([['L', 1, 1], ['C', 1, 2, 2, 2, 2, 1], ['Z'], ['L', 5, 5]])).toHaveLength(1);
  });
});

describe('rectángulos redondeados', () => {
  it('las esquinas recortadas no cuentan', () => {
    const radii = [20, 0, 0, 0] as const;
    expect(pointInRoundedRect(100, 50, radii, { x: 2, y: 2 })).toBe(false);
    expect(pointInRoundedRect(100, 50, radii, { x: 20, y: 2 })).toBe(true);
    expect(pointInRoundedRect(100, 50, radii, { x: 98, y: 2 })).toBe(true);
    expect(pointInRoundedRect(100, 50, radii, { x: 101, y: 2 })).toBe(false);
  });

  it('radios que no entran se reducen en proporción', () => {
    expect(fitRadii(100, 40, [40, 40, 0, 0])).toEqual([40, 40, 0, 0]);
    expect(fitRadii(100, 40, [100, 100, 100, 100])).toEqual([20, 20, 20, 20]);
    const path = roundedRectPath(100, 40, [100, 100, 100, 100]);
    expect(pointInPath(path, 'nonzero', { x: 50, y: 20 })).toBe(true);
    expect(pointInPath(path, 'nonzero', { x: 1, y: 1 })).toBe(false);
    expect(roundedRectPath(10, 10, [0, 0, 0, 0])).toEqual([
      ['M', 0, 0],
      ['L', 10, 0],
      ['L', 10, 10],
      ['L', 0, 10],
      ['L', 0, 0],
      ['Z'],
    ]);
  });

  it('una elipse sin tamaño no contiene nada', () => {
    expect(pointInEllipse(0, 10, { x: 0, y: 5 })).toBe(false);
  });
});
