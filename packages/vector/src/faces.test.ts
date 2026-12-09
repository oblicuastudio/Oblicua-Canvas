import { VectorNetwork } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { faceAt, networkFaces, toggleFaceFill } from './faces';

/** Un cuadrado de 100 con una diagonal (dos triángulos) y una rama suelta hacia afuera. */
function squareWithDiagonal() {
  return VectorNetwork.parse({
    vertices: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 150, y: 150 },
    ],
    segments: [
      { start: 0, end: 1 },
      { start: 1, end: 2 },
      { start: 2, end: 3 },
      { start: 3, end: 0 },
      { start: 0, end: 2 },
      // Rama suelta: no encierra nada.
      { start: 2, end: 4 },
    ],
  });
}

describe('caras de una red', () => {
  it('un cuadrado con una diagonal tiene dos caras; la rama suelta no suma ninguna', () => {
    const faces = networkFaces(squareWithDiagonal());
    expect(faces).toHaveLength(2);
    expect(faces.map((face) => Math.round(face.area)).sort()).toEqual([5000, 5000]);
    expect(faces.every((face) => face.segments.length === 3)).toBe(true);
  });

  it('elige la cara bajo el punto', () => {
    const network = squareWithDiagonal();
    expect(faceAt(network, { x: 80, y: 20 })?.segments.toSorted()).toEqual([0, 1, 4]);
    expect(faceAt(network, { x: 20, y: 80 })?.segments.toSorted()).toEqual([2, 3, 4]);
    expect(faceAt(network, { x: 200, y: 20 })).toBeUndefined();
  });

  it('una cara con curvas también encierra su área', () => {
    const network = VectorNetwork.parse({
      vertices: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      segments: [
        { start: 0, end: 1, tangentStart: { x: 0, y: -60 }, tangentEnd: { x: 0, y: -60 } },
        { start: 1, end: 0, tangentStart: { x: 0, y: 60 }, tangentEnd: { x: 0, y: 60 } },
      ],
    });
    const faces = networkFaces(network);
    expect(faces).toHaveLength(1);
    expect(faceAt(network, { x: 50, y: 30 })).toBeDefined();
  });

  it('el balde rellena y vacía cada cara por separado', () => {
    let network = squareWithDiagonal();
    network = toggleFaceFill(network, { x: 80, y: 20 });
    expect(network.regions).toHaveLength(1);
    network = toggleFaceFill(network, { x: 20, y: 80 });
    expect(network.regions).toHaveLength(2);
    network = toggleFaceFill(network, { x: 80, y: 20 });
    expect(network.regions).toHaveLength(1);
    expect(network.regions[0]?.loops[0]?.sort()).toEqual([2, 3, 4]);
    // Fuera de toda cara no cambia nada.
    expect(toggleFaceFill(network, { x: 500, y: 500 })).toBe(network);
  });

  it('una región que cubría dos caras se parte al vaciar una', () => {
    const network = VectorNetwork.parse({
      ...squareWithDiagonal(),
      regions: [{ loops: [[0, 1, 2, 3]] }],
    });
    const after = toggleFaceFill(network, { x: 80, y: 20 });
    expect(after.regions).toHaveLength(1);
    expect(after.regions[0]?.loops[0]?.sort()).toEqual([2, 3, 4]);
  });
});

describe('aplanar una operación booleana', () => {
  it('queda un vector con su forma, en su lugar y con su estilo', async () => {
    const { Session, sequentialIds, createNode, booleanNodes } = await import(
      '@oblicua-canvas/core'
    );
    const { exampleFile } = await import('@oblicua-canvas/core/testing');
    const { flattenNodes } = await import('./commands');
    const { booleanResult } = await import('./boolean');
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('f') });
    const make = (x: number) =>
      session.execute(createNode, {
        type: 'rectangle',
        parent: 'page00000001',
        props: {
          transform: [1, 0, 0, 1, x, 500],
          size: { width: 50, height: 50 },
          fills: [{ type: 'solid', color: { r: 0, g: 1, b: 0, a: 1 } }],
        },
      });
    const id = session.execute(booleanNodes, {
      ids: [make(500), make(600)],
      operation: 'union',
      name: 'Unión',
    });
    expect(booleanResult(session.doc, id)).toHaveLength(2);
    const [vector] = session.execute(flattenNodes, { ids: [id] });
    const node = session.doc.require(vector as string);
    expect(node).toMatchObject({
      type: 'vector',
      name: 'Unión',
      size: { width: 150, height: 50 },
      transform: [1, 0, 0, 1, 500, 500],
      fills: [{ color: { g: 1 } }],
    });
    expect(session.doc.has(id)).toBe(false);
  });
});
