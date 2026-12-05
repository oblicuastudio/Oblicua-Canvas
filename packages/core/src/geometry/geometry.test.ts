import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyToPoint,
  applyToVector,
  IDENTITY,
  invert,
  type Matrix,
  matricesClose,
  multiply,
  rotation,
  scaling,
  translation,
} from './matrix';
import { rectContainsPoint, rectsClose, rectsIntersect, transformRect, unionRects } from './rect';

const value = fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true });
const matrix = fc.tuple(value, value, value, value, value, value) as fc.Arbitrary<Matrix>;

describe('matrices', () => {
  it('la identidad es neutra', () => {
    fc.assert(
      fc.property(
        matrix,
        (m) => matricesClose(multiply(IDENTITY, m), m) && matricesClose(multiply(m, IDENTITY), m),
      ),
    );
  });

  it('multiplicar compone: aplica primero la de la derecha', () => {
    const m = multiply(translation(10, 0), scaling(2));
    expect(applyToPoint(m, { x: 1, y: 1 })).toEqual({ x: 12, y: 2 });
  });

  it('la composición es asociativa', () => {
    fc.assert(
      fc.property(matrix, matrix, matrix, (a, b, c) =>
        matricesClose(multiply(multiply(a, b), c), multiply(a, multiply(b, c)), 1e-3),
      ),
    );
  });

  it('una matriz por su inversa da la identidad', () => {
    fc.assert(
      fc.property(matrix, (m) => {
        const inverse = invert(m);
        fc.pre(inverse !== undefined && Math.abs(m[0] * m[3] - m[1] * m[2]) > 1e-3);
        return matricesClose(multiply(m, inverse as Matrix), IDENTITY, 1e-6);
      }),
    );
  });

  it('no invierte matrices degeneradas', () => {
    expect(invert(scaling(0, 1))).toBeUndefined();
  });

  it('rota en sentido horario en pantalla', () => {
    const p = applyToPoint(rotation(Math.PI / 2), { x: 1, y: 0 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
  });

  it('los vectores ignoran la traslación', () => {
    expect(applyToVector(translation(5, 5), { x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});

describe('rectángulos', () => {
  it('transforma un rectángulo rotado en su caja envolvente', () => {
    const box = transformRect(rotation(Math.PI / 4), { x: 0, y: 0, width: 10, height: 10 });
    const diagonal = 10 * Math.SQRT2;
    expect(rectsClose(box, { x: -diagonal / 2, y: 0, width: diagonal, height: diagonal })).toBe(
      true,
    );
  });

  it('une rectángulos', () => {
    expect(
      unionRects([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 20, y: -5, width: 5, height: 5 },
      ]),
    ).toEqual({ x: 0, y: -5, width: 25, height: 15 });
    expect(unionRects([])).toBeUndefined();
  });

  it('detecta intersección y contención', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsIntersect(a, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(rectsIntersect(a, { x: 11, y: 0, width: 1, height: 1 })).toBe(false);
    expect(rectContainsPoint(a, { x: 10, y: 10 })).toBe(true);
    expect(rectContainsPoint(a, { x: 10.1, y: 0 })).toBe(false);
  });
});
