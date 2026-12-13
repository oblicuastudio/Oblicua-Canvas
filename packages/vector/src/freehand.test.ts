import { Session, sequentialIds } from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { createFreehand, freehandKind, simplifyStroke, smoothNetwork } from './freehand';

const INK = { r: 0, g: 0, b: 0, a: 1 };

describe('trazos a mano alzada', () => {
  it('simplificar saca los puntos casi alineados y conserva los extremos', () => {
    const points = Array.from({ length: 50 }, (_, i) => ({ x: i, y: i % 2 === 0 ? 0 : 0.2 }));
    const simple = simplifyStroke(points, 1);
    expect(simple).toEqual([points[0], points[49]]);
    const corner = simplifyStroke(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      1,
    );
    expect(corner).toHaveLength(3);
  });

  it('la red suave pasa por todos los puntos, con tangentes', () => {
    const network = smoothNetwork([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
    ]);
    expect(network.vertices).toHaveLength(3);
    expect(network.segments).toHaveLength(2);
    expect(network.segments[0]?.tangentStart).not.toEqual({ x: 0, y: 0 });
    expect(network.regions).toEqual([]);
  });

  it('crea un vector marcado, sin relleno y con punta redonda; el resaltador se mezcla', () => {
    const session = Session.create({ idGenerator: sequentialIds('n') });
    const points = [
      { x: 100, y: 100 },
      { x: 150, y: 130 },
      { x: 200, y: 100 },
    ];
    const id = session.execute(createFreehand, { points, kind: 'marker', color: INK, weight: 4 });
    const node = session.doc.require(id) as NodePropsOf<'vector'>;
    expect(freehandKind(node)).toBe('marker');
    expect(node.fills).toEqual([]);
    expect(node.strokeCap).toBe('round');
    expect(node.transform[4]).toBe(100);
    const high = session.execute(createFreehand, {
      points,
      kind: 'highlighter',
      color: INK,
      weight: 20,
    });
    const marker = session.doc.require(high) as NodePropsOf<'vector'>;
    expect(freehandKind(marker)).toBe('highlighter');
    expect(marker.blendMode).toBe('multiply');
    expect(marker.strokes[0]?.opacity).toBeLessThan(1);
  });

  it('un clic sin moverse deja un punto', () => {
    const session = Session.create({ idGenerator: sequentialIds('n') });
    const id = session.execute(createFreehand, {
      points: [{ x: 5, y: 5 }],
      kind: 'marker',
      color: INK,
      weight: 4,
    });
    expect((session.doc.require(id) as NodePropsOf<'vector'>).network.segments).toHaveLength(1);
  });
});
