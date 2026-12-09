import { IDENTITY, rectsClose, rotation } from '@oblicua-canvas/core';
import { VectorNetwork } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { networkOutline, networkRegions } from './network';
import { type PathCommand, pathBounds, pathToSvg, transformPath } from './path';
import { closedPolyline, ellipsePath, polygonPoints, roundedPolyline, starPoints } from './shapes';

describe('polígonos y estrellas', () => {
  it('el triángulo toca los cuatro bordes de la caja', () => {
    const points = polygonPoints(3, 100, 80);
    expect(points).toHaveLength(3);
    expect(points[0]).toEqual({ x: 50, y: 0 });
    expect(points[1]?.x).toBeCloseTo(100);
    expect(points[1]?.y).toBeCloseTo(80);
    expect(points[2]?.x).toBeCloseTo(0);
    expect(points[2]?.y).toBeCloseTo(80);
  });

  it('cualquier polígono o estrella ocupa exactamente su caja', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 3, max: 100 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 1, max: 1000, noNaN: true }),
        fc.double({ min: 1, max: 1000, noNaN: true }),
        (count, inner, width, height) => {
          for (const points of [
            polygonPoints(count, width, height),
            starPoints(count, inner, width, height),
          ]) {
            const box = pathBounds(closedPolyline(points));
            expect(box && rectsClose(box, { x: 0, y: 0, width, height }, 1e-6)).toBe(true);
          }
        },
      ),
    );
  });

  it('la estrella alterna puntas y vértices interiores', () => {
    const points = starPoints(5, 0.382, 100, 100);
    expect(points).toHaveLength(10);
    const center = { x: 50, y: 50 };
    const distance = (i: number) =>
      Math.hypot((points[i]?.x ?? 0) - center.x, (points[i]?.y ?? 0) - center.y);
    expect(distance(1)).toBeLessThan(distance(0));
    expect(distance(3)).toBeLessThan(distance(2));
  });

  it('acepta menos de tres puntos como tres', () => {
    expect(polygonPoints(1, 10, 10)).toHaveLength(3);
    expect(closedPolyline([])).toEqual([]);
  });
});

describe('elipse', () => {
  it('pasa por los cuatro extremos de la caja y la caja de control es la caja', () => {
    const commands = ellipsePath(200, 100);
    expect(commands[0]).toEqual(['M', 200, 50]);
    expect(commands.map((c) => c.slice(-2))).toContainEqual([100, 100]);
    expect(pathBounds(commands)).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });
});

describe('esquinas redondeadas', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];

  it('sin radio es la poligonal cerrada', () => {
    expect(roundedPolyline(square, 0)).toEqual(closedPolyline(square));
  });

  it('cada esquina de 90° se reemplaza por un arco tangente a los dos lados', () => {
    const commands = roundedPolyline(square, 10);
    expect(commands[0]?.[0]).toBe('M');
    expect(commands[0]?.[1]).toBeCloseTo(0);
    expect(commands[0]?.[2]).toBeCloseTo(10);
    const arc = commands[1];
    expect(arc?.[0]).toBe('C');
    // Manija de un cuarto de círculo: 4/3 · tan(π/8) · r ≈ 0,5523 · r.
    expect(arc?.[2]).toBeCloseTo(10 - 5.5228, 3);
    expect(arc?.[5]).toBeCloseTo(10);
    expect(arc?.[6]).toBeCloseTo(0);
    expect(commands.at(-1)).toEqual(['Z']);
    expect(commands.filter((c) => c[0] === 'C')).toHaveLength(4);
  });

  it('un radio que no entra se achica a la mitad del lado más corto', () => {
    const commands = roundedPolyline(square, 500);
    expect(commands[0]?.[1]).toBeCloseTo(0);
    expect(commands[0]?.[2]).toBeCloseTo(50);
    const box = pathBounds(commands);
    expect(box && rectsClose(box, { x: 0, y: 0, width: 100, height: 100 }, 1e-9)).toBe(true);
  });

  it('ignora vértices repetidos y esquinas rectas', () => {
    const commands = roundedPolyline(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 0 },
        { x: 50, y: 80 },
      ],
      5,
    );
    expect(commands.filter((c) => c[0] === 'C')).toHaveLength(2);
  });
});

describe('redes vectoriales', () => {
  const wave = VectorNetwork.parse({
    vertices: [
      { x: 0, y: 20 },
      { x: 100, y: 20 },
      { x: 200, y: 20 },
    ],
    segments: [
      { start: 0, end: 1, tangentStart: { x: 30, y: -40 }, tangentEnd: { x: -30, y: -40 } },
      { start: 1, end: 2 },
    ],
  });

  it('el contorno encadena segmentos y usa curvas solo con tangentes', () => {
    expect(networkOutline(wave)).toEqual([
      ['M', 0, 20],
      ['C', 30, -20, 70, -20, 100, 20],
      ['L', 200, 20],
    ]);
  });

  it('un tramo que vuelve a su inicio se cierra; uno suelto empieza un subpath nuevo', () => {
    const network = VectorNetwork.parse({
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 50, y: 50 },
        { x: 60, y: 60 },
      ],
      segments: [
        { start: 0, end: 1 },
        { start: 1, end: 2 },
        { start: 2, end: 0 },
        { start: 3, end: 4 },
        { start: 9, end: 4 },
      ],
    });
    expect(pathToSvg(networkOutline(network))).toBe('M 0 0 L 10 0 L 10 10 L 0 0 Z M 50 50 L 60 60');
  });

  it('las regiones recorren cada bucle aunque los segmentos estén al revés', () => {
    const network = VectorNetwork.parse({
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      segments: [
        { start: 0, end: 1, tangentStart: { x: 2, y: 0 }, tangentEnd: { x: -2, y: 0 } },
        { start: 2, end: 1 },
        { start: 2, end: 0 },
      ],
      regions: [{ windingRule: 'evenodd', loops: [[0, 1, 2]] }],
    });
    const [region] = networkRegions(network);
    expect(region?.fillRule).toBe('evenodd');
    expect(region?.commands).toEqual([
      ['M', 0, 0],
      ['C', 2, 0, 8, 0, 10, 0],
      ['L', 10, 10],
      ['L', 0, 0],
      ['Z'],
    ]);
  });

  it('un bucle que empieza al revés arranca en el vértice correcto', () => {
    const network = VectorNetwork.parse({
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      segments: [
        { start: 1, end: 0, tangentStart: { x: 0, y: -3 }, tangentEnd: { x: 0, y: -3 } },
        { start: 1, end: 2 },
        { start: 2, end: 0 },
      ],
      regions: [{ loops: [[0, 1, 2]] }],
    });
    const [region] = networkRegions(network);
    expect(region?.fillRule).toBe('nonzero');
    expect(region?.commands).toEqual([
      ['M', 0, 0],
      ['C', 0, -3, 10, -3, 10, 0],
      ['L', 10, 10],
      ['L', 0, 0],
      ['Z'],
    ]);
  });

  it('tolera bucles mal encadenados e índices inexistentes', () => {
    const network = VectorNetwork.parse({
      vertices: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 20 },
        { x: 30, y: 30 },
      ],
      segments: [
        { start: 0, end: 1 },
        { start: 2, end: 3 },
      ],
      regions: [{ loops: [[0, 1, 7]] }, { loops: [[9]] }],
    });
    const [broken, empty] = networkRegions(network);
    expect(pathToSvg(broken?.commands ?? [])).toBe('M 0 0 L 10 0 L 20 20 L 30 30 Z');
    expect(empty?.commands).toEqual([]);
  });
});

describe('paths', () => {
  it('la caja incluye los puntos de control', () => {
    const commands: PathCommand[] = [['M', 0, 0], ['C', 0, -10, 10, -10, 10, 0], ['Z']];
    expect(pathBounds(commands)).toEqual({ x: 0, y: -10, width: 10, height: 10 });
    expect(pathBounds([])).toBeUndefined();
  });

  it('transformar con la identidad no cambia nada; rotar mueve todos los puntos', () => {
    const commands: PathCommand[] = [['M', 1, 0], ['L', 2, 0], ['C', 1, 1, 2, 2, 3, 3], ['Z']];
    expect(transformPath(IDENTITY, commands)).toEqual(commands);
    const rotated = transformPath(rotation(Math.PI / 2), commands);
    expect(rotated[0]?.[1]).toBeCloseTo(0);
    expect(rotated[0]?.[2]).toBeCloseTo(1);
    expect(rotated[2]?.[5]).toBeCloseTo(-3);
    expect(rotated[3]).toEqual(['Z']);
  });
});
