import { describe, expect, it } from 'vitest';
import { measureGaps, snapPoint, snapRect } from './snapping';

const box = (x: number, y: number, width = 100, height = 50) => ({ x, y, width, height });

describe('snapping', () => {
  it('lleva el borde o el centro más cercano a una guía y la muestra', () => {
    const result = snapRect(box(203, 10), [box(300, 200)], { threshold: 6 });
    // El borde derecho (303) se ajusta al izquierdo del otro (300).
    expect(result.dx).toBe(-3);
    expect(result.guides).toEqual([
      [
        { x: 300, y: 10 },
        { x: 300, y: 250 },
      ],
    ]);
  });

  it('los centros también se alinean', () => {
    const result = snapRect(box(52, 300), [box(0, 0)], { threshold: 6 });
    // El borde izquierdo y el centro quedan alineados con el centro y el borde del otro.
    expect(result.dx).toBe(-2);
    expect(result.guides).toHaveLength(2);
  });

  it('sin nada cerca, a píxeles enteros (o sin tocar, si se pide)', () => {
    const rounded = snapRect(box(10.4, 20.6), [], { threshold: 6 });
    expect(rounded.dx).toBeCloseTo(-0.4);
    expect(rounded.dy).toBeCloseTo(0.4);
    expect(snapRect(box(10.4, 20.6), [], { threshold: 6, pixels: false })).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
  });

  it('elige el ajuste más chico', () => {
    const result = snapRect(box(0, 0), [box(104, 500), box(97, 600)], { threshold: 6 });
    expect(result.dx).toBe(-3);
  });

  it('un punto se ajusta solo en los ejes pedidos', () => {
    const targets = [box(100, 100)];
    expect(snapPoint({ x: 98, y: 153 }, targets, { threshold: 6 }).point).toEqual({
      x: 100,
      y: 150,
    });
    expect(
      snapPoint({ x: 98, y: 153 }, targets, { threshold: 6, axes: { x: true, y: false } }).point,
    ).toEqual({ x: 100, y: 153 });
  });
});

describe('guías de la página', () => {
  it('lo que se mueve se ajusta también a líneas sueltas', () => {
    const result = snapRect(box(203, 10), [], { threshold: 6, lines: { x: [200], y: [] } });
    expect(result.dx).toBe(-3);
    expect(snapPoint({ x: 50, y: 98 }, [], { threshold: 6, lines: { y: [100] } }).point).toEqual({
      x: 50,
      y: 100,
    });
  });
});

describe('distancias', () => {
  it('al vecino más cercano de cada lado que se superpone en el otro eje', () => {
    const moving = box(200, 100, 100, 50);
    const gaps = measureGaps(moving, [
      box(50, 110, 100, 20), // a la izquierda, a 50
      box(120, 90, 30, 30), // a la izquierda, más cerca: a 50 también no, a 50 → 150..200
      box(340, 0, 40, 300), // a la derecha, a 40
      box(210, 0, 20, 60), // arriba, a 40
      box(500, 500, 10, 10), // no se superpone: no cuenta
      box(0, 0, 1000, 1000), // contenedor: no cuenta
    ]);
    expect(gaps.map((gap) => gap.distance).sort((a, b) => a - b)).toEqual([40, 40, 50]);
    const right = gaps.find((gap) => gap.from.x === 300);
    expect(right).toMatchObject({ to: { x: 340 }, distance: 40 });
  });
});
