import { createNode, type NodeId, Session, sequentialIds } from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { pathToNetwork } from '@oblicua-canvas/vector';
import { describe, expect, it } from 'vitest';
import { constrain, PenTool } from './pen';
import { VectorEditor } from './vector-edit';

function setup() {
  const session = Session.create({ idGenerator: sequentialIds('p') });
  let tool = 'pen';
  const pen = new PenTool({
    session,
    zoom: () => 1,
    snap: (point) => ({ x: Math.round(point.x), y: Math.round(point.y) }),
    containerAt: () => session.currentPage,
    newName: () => 'Vector 1',
    setTool: (next) => {
      tool = next;
    },
    changed: () => {},
  });
  const editor = new VectorEditor({ session, zoom: () => 1, changed: () => {} });
  const vector = (): NodePropsOf<'vector'> => {
    const id =
      session.selection[0] ??
      [...session.doc.ids()].find((i) => session.doc.typeOf(i) === 'vector');
    const node = id ? session.doc.get(id) : undefined;
    if (node?.type !== 'vector') throw new Error('falta el vector');
    return node;
  };
  const click = (x: number, y: number, mods = { shift: false, alt: false }) => {
    pen.pointerDown({ x, y }, mods);
    pen.pointerUp();
  };
  return { session, pen, editor, vector, click, tool: () => tool };
}

const none = { shift: false, alt: false };

describe('pluma', () => {
  it('cada clic agrega un punto recto; cerrar sobre el primero rellena la forma', () => {
    const { session, pen, vector, click, tool } = setup();
    click(100, 100);
    click(200, 100);
    click(150, 180);
    expect(vector().network.vertices).toHaveLength(3);
    expect(vector().network.segments).toHaveLength(2);
    click(101, 99); // cerca del primero: cierra
    expect(pen.active).toBe(false);
    expect(vector().network.segments).toHaveLength(3);
    expect(vector().network.regions).toHaveLength(1);
    expect(tool()).toBe('move');
    expect(session.doc.worldBounds(vector().id)).toEqual({
      x: 100,
      y: 100,
      width: 100,
      height: 80,
    });
  });

  it('arrastrar hace un punto curvo con manijas simétricas; deshacer saca el último punto', () => {
    const { session, pen, vector, click } = setup();
    click(0, 0);
    pen.pointerDown({ x: 100, y: 0 }, none);
    pen.pointerMove({ x: 100, y: 40 }, { alt: false });
    pen.pointerUp();
    const segment = vector().network.segments[0];
    expect(segment?.tangentEnd).toEqual({ x: 0, y: -40 });
    expect(pen.view()?.handles).toHaveLength(2);
    // El siguiente segmento sale con la manija de salida.
    click(200, 0);
    expect(vector().network.segments[1]?.tangentStart).toEqual({ x: 0, y: 40 });
    session.undo();
    expect(vector().network.vertices).toHaveLength(2);
    pen.finish();
    expect(session.selection).toEqual([vector().id]);
  });

  it('Enter con un solo punto borra el vector; Mayús lleva a 45°', () => {
    const { session, pen, click } = setup();
    click(10, 10);
    pen.finish();
    expect([...session.doc.ids()].some((id) => session.doc.typeOf(id) === 'vector')).toBe(false);
    expect(constrain({ x: 0, y: 0 }, { x: 100, y: 10 })).toEqual({ x: 100, y: 0 });
    const diagonal = constrain({ x: 0, y: 0 }, { x: 50, y: 45 });
    expect(diagonal.x).toBeCloseTo(diagonal.y);
  });
});

describe('edición de puntos', () => {
  function square() {
    const { session, editor } = setup();
    const id: NodeId = session.execute(createNode, {
      type: 'vector',
      props: {
        size: { width: 100, height: 100 },
        transform: [1, 0, 0, 1, 50, 50],
        network: pathToNetwork([['M', 0, 0], ['L', 100, 0], ['L', 100, 100], ['L', 0, 100], ['Z']]),
      },
    });
    editor.begin(id);
    const node = () => session.doc.require(id) as NodePropsOf<'vector'>;
    return { session, editor, id, node };
  }

  it('elegir y arrastrar un punto lo mueve en un paso', () => {
    const { session, editor, node } = square();
    expect(editor.pointerDown({ x: 150, y: 50 }, none, 1)).toBe(true);
    expect(editor.selection).toEqual([1]);
    editor.pointerMove({ x: 170, y: 30 }, none);
    editor.pointerUp();
    expect(session.doc.worldBounds(node().id)).toEqual({ x: 50, y: 30, width: 120, height: 120 });
    session.undo();
    expect(session.doc.worldBounds(node().id)).toEqual({ x: 50, y: 50, width: 100, height: 100 });
  });

  it('doble clic en un segmento agrega un punto; en un punto lo hace curvo', () => {
    const { editor, node } = square();
    editor.pointerDown({ x: 100, y: 50 }, none, 2);
    expect(node().network.vertices).toHaveLength(5);
    expect(node().network.regions[0]?.loops[0]).toHaveLength(5);
    editor.pointerDown({ x: 50, y: 50 }, none, 2);
    const tangents = node().network.segments.filter((s) => s.start === 0 || s.end === 0);
    expect(
      tangents.some(
        (s) =>
          s.tangentStart.x !== 0 ||
          s.tangentEnd.x !== 0 ||
          s.tangentStart.y !== 0 ||
          s.tangentEnd.y !== 0,
      ),
    ).toBe(true);
  });

  it('rectángulo de selección, borrar y empujar; afuera no es suyo', () => {
    const { session, editor, node, id } = square();
    editor.pointerDown({ x: 40, y: 40 }, none, 1);
    editor.pointerMove({ x: 160, y: 110 }, none);
    editor.pointerUp();
    expect(editor.selection).toEqual([0, 1]);
    editor.nudge(0, 10);
    expect(session.doc.worldBounds(id)?.y).toBe(60);
    editor.deleteSelected();
    expect(node().network.vertices).toHaveLength(2);
    editor.selectAll();
    editor.deleteSelected();
    expect(session.doc.has(id)).toBe(false);
    expect(editor.active).toBeUndefined();
  });

  it('un clic lejos del vector no es de la edición', () => {
    const { editor } = square();
    expect(editor.pointerDown({ x: 500, y: 500 }, none, 1)).toBe(false);
  });
});
