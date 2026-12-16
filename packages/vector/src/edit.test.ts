import { createNode, Session, sequentialIds } from '@oblicua-canvas/core';
import { VectorNetwork } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Cubic,
  cubicBounds,
  cubicPoint,
  exactPathBounds,
  nearestOnCubic,
  splitCubic,
} from './bezier';
import { flattenNodes, pasteSvg, setVectorNetwork } from './commands';
import {
  addRegion,
  addSegment,
  addVertex,
  deleteVertices,
  emptyNetwork,
  insertVertex,
  nearestSegment,
  networkBounds,
  normalizeNetwork,
  pathToNetwork,
  segmentCurve,
  setTangent,
  toggleVertexCurve,
} from './edit';
import { networkOutline, networkRegions } from './network';
import { pathBounds } from './path';
import { colorAlpha, parseSvg, parseSvgColor, parseSvgPath, scaleSvgShapes } from './svg';

const p = (x: number, y: number) => ({ x, y });
const arch: Cubic = [p(0, 0), p(0, 100), p(100, 100), p(100, 0)];

describe('curvas Bézier', () => {
  it('la caja exacta es la de la curva, no la de sus controles', () => {
    expect(cubicBounds(arch)).toEqual({ x: 0, y: 0, width: 100, height: 75 });
    expect(
      pathBounds([
        ['M', 0, 0],
        ['C', 0, 100, 100, 100, 100, 0],
      ])?.height,
    ).toBe(100);
    expect(
      exactPathBounds([
        ['M', 0, 0],
        ['C', 0, 100, 100, 100, 100, 0],
      ])?.height,
    ).toBe(75);
  });

  it('partir una curva no cambia su forma', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (t, s) => {
          const [first, second] = splitCubic(arch, t);
          const original =
            s < 0.5 ? cubicPoint(arch, t * (s * 2)) : cubicPoint(arch, t + (1 - t) * (s * 2 - 1));
          const part = s < 0.5 ? cubicPoint(first, s * 2) : cubicPoint(second, s * 2 - 1);
          expect(part.x).toBeCloseTo(original.x, 6);
          expect(part.y).toBeCloseTo(original.y, 6);
        },
      ),
    );
  });

  it('encuentra el punto más cercano sobre la curva', () => {
    const found = nearestOnCubic(arch, p(50, 90));
    expect(found.t).toBeCloseTo(0.5, 3);
    expect(found.distance).toBeCloseTo(15, 3);
  });
});

/** Triángulo cerrado y relleno. */
function triangle() {
  return pathToNetwork([['M', 0, 100], ['L', 50, 0], ['L', 100, 100], ['Z']]);
}

describe('redes vectoriales', () => {
  it('un path pasa a red: vértices compartidos y una región con sus bucles', () => {
    const network = triangle();
    expect(network.vertices).toHaveLength(3);
    expect(network.segments).toHaveLength(3);
    expect(network.regions).toEqual([{ windingRule: 'nonzero', loops: [[0, 1, 2]] }]);
    // Si el último punto repite el primero, se unen.
    const closed = pathToNetwork([['M', 0, 0], ['L', 10, 0], ['L', 10, 10], ['L', 0, 0], ['Z']]);
    expect(closed.vertices).toHaveLength(3);
    // Un path abierto no rellena.
    expect(
      pathToNetwork([
        ['M', 0, 0],
        ['L', 10, 0],
      ]).regions,
    ).toEqual([]);
  });

  it('insertar un punto parte el segmento sin cambiar la forma', () => {
    const curved = pathToNetwork([['M', 0, 0], ['C', 0, 100, 100, 100, 100, 0], ['Z']]);
    const { network, vertex } = insertVertex(curved, 0, 0.5);
    expect(network.vertices[vertex]?.x).toBeCloseTo(50);
    expect(network.vertices[vertex]?.y).toBeCloseTo(75);
    expect(network.regions[0]?.loops[0]).toEqual([0, 2, 1]);
    expect(networkBounds(network)).toEqual(networkBounds(curved));
    // El relleno sigue cerrado.
    expect(networkRegions(network)[0]?.commands.at(-1)).toEqual(['Z']);
  });

  it('borrar un punto de un camino lo cura; uno de una punta se lleva su segmento', () => {
    const square = pathToNetwork([['M', 0, 0], ['L', 10, 0], ['L', 10, 10], ['L', 0, 10], ['Z']]);
    const healed = deleteVertices(square, [1]);
    expect(healed.vertices).toHaveLength(3);
    expect(healed.segments).toHaveLength(3);
    expect(healed.regions[0]?.loops[0]).toHaveLength(3);
    const open = pathToNetwork([
      ['M', 0, 0],
      ['L', 10, 0],
      ['L', 20, 0],
    ]);
    const shorter = deleteVertices(open, [2]);
    expect(shorter.segments).toHaveLength(1);
    expect(deleteVertices(open, [0, 1, 2])).toEqual({ vertices: [], segments: [], regions: [] });
  });

  it('borrar puntos al azar deja siempre una red válida', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(7), { maxLength: 5 }), (picks) => {
        const octagon = pathToNetwork([
          ['M', 0, 0],
          ['L', 10, 0],
          ['L', 20, 5],
          ['L', 20, 15],
          ['L', 10, 20],
          ['L', 0, 20],
          ['L', -5, 15],
          ['L', -5, 5],
          ['Z'],
        ]);
        const result = deleteVertices(octagon, picks);
        expect(() => VectorNetwork.parse(result)).not.toThrow();
        for (const s of result.segments) {
          expect(s.start).toBeLessThan(result.vertices.length);
          expect(s.end).toBeLessThan(result.vertices.length);
        }
        for (const region of result.regions) {
          for (const loop of region.loops)
            for (const i of loop) expect(i).toBeLessThan(result.segments.length);
        }
      }),
    );
  });

  it('alternar curva y esquina; las manijas se reflejan', () => {
    const open = pathToNetwork([
      ['M', 0, 0],
      ['L', 50, 50],
      ['L', 100, 0],
    ]);
    const smooth = toggleVertexCurve(open, 1);
    const [a, b] = smooth.segments;
    expect(a?.tangentEnd.x).toBeLessThan(0);
    expect(b?.tangentStart.x).toBeGreaterThan(0);
    expect(a?.tangentEnd.y).toBeCloseTo(0);
    expect(toggleVertexCurve(smooth, 1)).toEqual(open);

    const moved = setTangent(smooth, 1, 1, p(0, 30), true);
    expect(moved.segments[1]?.tangentStart).toEqual({ x: 0, y: 30 });
    expect(moved.segments[0]?.tangentEnd.y).toBeLessThan(0);
    expect(moved.segments[0]?.tangentEnd.x).toBeCloseTo(0);
    const broken = setTangent(smooth, 1, 1, p(0, 30), false);
    expect(broken.segments[0]?.tangentEnd).toEqual(smooth.segments[0]?.tangentEnd);
  });

  it('normalizar lleva la caja al origen y devuelve cuánto se corrió', () => {
    let network = emptyNetwork();
    ({ network } = addVertex(network, p(20, 30)));
    ({ network } = addVertex(network, p(60, 10)));
    ({ network } = addSegment(network, 0, 1));
    const normal = normalizeNetwork(network);
    expect(normal.offset).toEqual({ x: 20, y: 10 });
    expect(normal.size).toEqual({ width: 40, height: 20 });
    expect(normal.network.vertices[0]).toEqual({ x: 0, y: 20 });
    expect(nearestSegment(network, p(40, 25))?.segment).toBe(0);
    expect(segmentCurve(network, 0)?.[3]).toEqual(p(60, 10));
    expect(addRegion(network, [0]).regions).toHaveLength(1);
  });
});

describe('SVG', () => {
  it('lee todos los comandos, absolutos y relativos', () => {
    expect(parseSvgPath('M10 10 h20 v20 H10 Z')).toEqual([
      ['M', 10, 10],
      ['L', 30, 10],
      ['L', 30, 30],
      ['L', 10, 30],
      ['Z'],
    ]);
    expect(parseSvgPath('m0,0 10,0 0,10')).toEqual([
      ['M', 0, 0],
      ['L', 10, 0],
      ['L', 10, 10],
    ]);
    expect(parseSvgPath('M0 0Q50 100 100 0T200 0')).toHaveLength(3);
    expect(parseSvgPath('M0 0C0 10 10 10 10 0S20 -10 20 0')[2]).toEqual([
      'C',
      10,
      -10,
      20,
      -10,
      20,
      0,
    ]);
    // Números pegados y exponentes.
    expect(parseSvgPath('M.5-.5L1e1,2')).toEqual([
      ['M', 0.5, -0.5],
      ['L', 10, 2],
    ]);
  });

  it('los arcos pasan a cúbicas que llegan al punto final', () => {
    const arc = parseSvgPath('M0 0 A50 50 0 0 1 100 0');
    expect(arc.at(-1)?.slice(-2)).toEqual([100, 0]);
    const box = exactPathBounds(arc);
    expect(box?.height).toBeCloseTo(50, 1);
    // Banderas pegadas: "a1 1 0 011 1".
    expect(parseSvgPath('M0 0a1 1 0 011 1').at(-1)?.slice(-2)).toEqual([1, 1]);
  });

  it('saca figuras y colores de un documento', () => {
    const shapes = parseSvg(
      '<svg viewBox="0 0 24 24"><path d="M0 0L10 0L10 10Z" fill="#f00"/><circle cx="5" cy="5" r="5" style="fill:none;stroke:#00ff00;stroke-width:2"/><line x1="0" y1="0" x2="5" y2="5" stroke="black"/></svg>',
    );
    expect(shapes).toHaveLength(3);
    expect(parseSvgColor(shapes[0]?.fill)).toEqual({ r: 1, g: 0, b: 0 });
    expect(shapes[1]?.fill).toBe('none');
    expect(shapes[1]?.strokeWidth).toBe(2);
    expect(parseSvgColor(shapes[1]?.stroke)).toEqual({ r: 0, g: 1, b: 0 });
    expect(shapes[2]?.fill).toBe('none');
    expect(parseSvg('M0 0 L5 5')).toHaveLength(1);
    expect(parseSvg('hola')).toEqual([]);
  });
});

describe('SVG con grupos', () => {
  it('las figuras heredan el estilo del grupo, y lo propio gana', () => {
    const [first, second] = parseSvg(
      '<svg><g fill="none" stroke="#f00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M0 0L5 5"/><path d="M0 0L5 5" stroke="#00f"/></g></svg>',
    );
    expect(first).toMatchObject({
      fill: 'none',
      stroke: '#f00',
      strokeWidth: 2,
      strokeCap: 'round',
      strokeJoin: 'round',
    });
    expect(second?.stroke).toBe('#00f');
    // Al cerrar el grupo se deja de heredar.
    expect(parseSvg('<svg><g fill="none"/><path d="M0 0L5 5"/></svg>')[0]?.fill).toBeUndefined();
    expect(parseSvg('<svg><g fill="none"></g><path d="M0 0L5 5"/></svg>')[0]?.fill).toBeUndefined();
  });

  it('aplica transformaciones anidadas y opacidad', () => {
    const [shape] = parseSvg(
      '<svg><g transform="translate(10 20)" opacity=".5"><path transform="scale(2)" opacity=".5" stroke="#000" d="M1 1L2 2"/></g></svg>',
    );
    expect(shape?.commands).toEqual([
      ['M', 12, 22],
      ['L', 14, 24],
    ]);
    expect(shape?.strokeWidth).toBe(2);
    expect(shape?.opacity).toBe(0.25);
    const [turned] = parseSvg('<svg><path transform="rotate(90 5 5)" d="M0 0L10 0"/></svg>');
    expect(turned?.commands[0]?.[1]).toBeCloseTo(10);
    expect(turned?.commands[0]?.[2]).toBeCloseTo(0);
  });

  it('no dibuja lo que está en defs y ubica los degradados', () => {
    const shapes = parseSvg(
      '<svg><defs><clipPath id="c"><path d="M0 0L9 9"/></clipPath><linearGradient id="g"><stop stop-color="#0f0"/><stop stop-color="#00f"/></linearGradient></defs><rect width="10" height="10" rx="2" fill="url(#g)"/></svg>',
    );
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.fill).toBe('#00ff00');
    // Sin datos, un degradado lineal cruza la caja de izquierda a derecha.
    expect(shapes[0]?.fillGradient?.matrix.map((value) => value + 0)).toEqual([
      10, 0, 0, 10, 0, -5,
    ]);
    const session = Session.create({ idGenerator: sequentialIds('g') });
    const id = session.execute(pasteSvg, {
      shapes: scaleSvgShapes(shapes, 2),
      center: p(50, 50),
      name: 'Vector',
      groupName: 'SVG',
    });
    const node = id && session.doc.get(id);
    expect(node && 'fills' in node && node.fills[0]).toMatchObject({
      type: 'linear-gradient',
      transform: [1, 0, 0, 1, 0, -0.5],
      stops: [{ position: 0, color: { g: 1 } }, { color: { b: 1 } }],
    });
    expect(shapes[0]?.commands.some((command) => command[0] === 'C')).toBe(true);
  });

  it('entiende rgb(), nombres y transparencias', () => {
    expect(parseSvgColor('rgb(255, 0, 0)')).toEqual({ r: 1, g: 0, b: 0 });
    expect(parseSvgColor('Orange')?.r).toBe(1);
    expect(colorAlpha('#0008')).toBeCloseTo(0.533, 2);
    expect(colorAlpha('rgba(0 0 0 / 50%)')).toBe(0.5);
    expect(parseSvg('<svg><path d="M0 0L5 5" fill-opacity=".3"/></svg>')[0]?.fillOpacity).toBe(0.3);
  });

  it('agranda las figuras con su trazo', () => {
    const [shape] = scaleSvgShapes(parseSvg('<svg><path stroke="#000" d="M1 1L2 2"/></svg>'), 3);
    expect(shape?.commands[0]).toEqual(['M', 3, 3]);
    expect(shape?.strokeWidth).toBe(3);
  });
});

describe('comandos de vectores', () => {
  const setup = () => Session.create({ idGenerator: sequentialIds('v') });

  it('fijar la red la normaliza y corre el nodo sin moverlo en pantalla', () => {
    const session = setup();
    const id = session.execute(createNode, {
      type: 'vector',
      props: { size: { width: 0, height: 0 }, transform: [1, 0, 0, 1, 100, 100] },
    });
    session.execute(setVectorNetwork, {
      id,
      network: pathToNetwork([
        ['M', -10, 5],
        ['L', 30, 25],
      ]),
    });
    const node = session.doc.require(id);
    if (node.type !== 'vector') throw new Error('vector');
    expect(node.transform).toEqual([1, 0, 0, 1, 90, 105]);
    expect(node.size).toEqual({ width: 40, height: 20 });
    expect(node.network.vertices[0]).toEqual({ x: 0, y: 0 });
    expect(session.doc.worldBounds(id)).toEqual({ x: 90, y: 105, width: 40, height: 20 });
  });

  it('aplanar deja un vector igual en el mismo lugar, y se deshace', () => {
    const session = setup();
    const id = session.execute(createNode, {
      type: 'star',
      props: {
        name: 'Estrella',
        size: { width: 100, height: 100 },
        transform: [1, 0, 0, 1, 10, 20],
        fills: [{ type: 'solid', color: { r: 1, g: 0, b: 0 } }],
      },
    });
    const before = session.doc.worldBounds(id);
    const [vector] = session.execute(flattenNodes, { ids: [id] });
    expect(vector).not.toBe(id);
    const node = vector ? session.doc.require(vector) : undefined;
    expect(node?.type).toBe('vector');
    expect(node?.name).toBe('Estrella');
    const after = vector ? session.doc.worldBounds(vector) : undefined;
    // La caja del vector es la exacta de la estrella (sus puntas), dentro de la original.
    expect(after?.x).toBeGreaterThanOrEqual((before?.x ?? 0) - 1e-6);
    expect((after?.x ?? 0) + (after?.width ?? 0)).toBeLessThanOrEqual(
      (before?.x ?? 0) + (before?.width ?? 0) + 1e-6,
    );
    expect(node?.type === 'vector' && networkOutline(node.network).length).toBeGreaterThan(5);
    expect(session.selection).toEqual([vector]);
    session.undo();
    expect(session.doc.has(id)).toBe(true);
    expect(vector && session.doc.has(vector)).toBe(false);
  });

  it('pegar un SVG crea vectores centrados; varios van en un grupo', () => {
    const session = setup();
    const single = session.execute(pasteSvg, {
      shapes: parseSvg('<svg><rect x="0" y="0" width="20" height="10" fill="#fff"/></svg>'),
      center: p(100, 100),
      name: 'Vector',
      groupName: 'SVG',
    });
    expect(single && session.doc.worldBounds(single)).toEqual({
      x: 90,
      y: 95,
      width: 20,
      height: 10,
    });
    const group = session.execute(pasteSvg, {
      shapes: parseSvg(
        '<svg><rect width="10" height="10"/><rect x="20" width="10" height="10"/></svg>',
      ),
      center: p(0, 0),
      name: 'Vector',
      groupName: 'SVG',
    });
    expect(group && session.doc.typeOf(group)).toBe('group');
    expect(group && session.doc.worldBounds(group)).toEqual({
      x: -15,
      y: -5,
      width: 30,
      height: 10,
    });
  });
});
