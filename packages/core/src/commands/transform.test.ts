import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { matricesClose, multiply, rotation, scaling, translation } from '../geometry/matrix';
import { rectsClose, transformRect } from '../geometry/rect';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import {
  CLIPBOARD_KIND,
  clipboardBounds,
  copyNodes,
  parseClipboard,
  pasteNodes,
} from './clipboard';
import { createNode, groupNodes } from './nodes';
import { transformNodes } from './transform';

function example() {
  return Session.fromFile(exampleFile(), { idGenerator: sequentialIds('t') });
}

/** Escala alrededor de un punto. */
const scaleAround = (x: number, y: number, sx: number, sy = sx) =>
  multiply(translation(x, y), multiply(scaling(sx, sy), translation(-x, -y)));

describe('transformNodes', () => {
  it('mover es trasladar', () => {
    const session = example();
    session.execute(transformNodes, { ids: ['vector000001'], matrix: translation(10, -5) });
    expect(session.doc.require('vector000001')).toMatchObject({
      transform: [1, 0, 0, 1, 110, 355],
    });
  });

  it('redimensionar cambia el tamaño, no la escala, y deja igual el trazo', () => {
    const session = example();
    // Hexágono en (252, 200) de 48 × 48, dentro de un grupo dentro del marco.
    session.execute(transformNodes, {
      ids: ['poly00000001'],
      matrix: scaleAround(252, 200, 2, 1.5),
    });
    const node = session.doc.require('poly00000001');
    expect(node).toMatchObject({ size: { width: 96, height: 72 }, strokeWeight: 2 });
    expect(node).toMatchObject({ transform: [1, 0, 0, 1, 128, 0] });
    expect(session.doc.worldBounds('poly00000001')).toEqual({
      x: 252,
      y: 200,
      width: 96,
      height: 72,
    });
  });

  it('rotar deja el tamaño y gira alrededor del punto', () => {
    const session = example();
    const center = { x: 148, y: 224 };
    const matrix = multiply(
      translation(center.x, center.y),
      multiply(rotation(Math.PI / 2), translation(-center.x, -center.y)),
    );
    session.execute(transformNodes, { ids: ['ellipse00001'], matrix });
    expect(session.doc.require('ellipse00001')).toMatchObject({ size: { width: 48, height: 48 } });
    const box = session.doc.worldBounds('ellipse00001');
    expect(box && rectsClose(box, { x: 124, y: 200, width: 48, height: 48 }, 1e-9)).toBe(true);
  });

  it('en un grupo, la escala pasa a los hijos', () => {
    const session = example();
    session.execute(transformNodes, { ids: ['group0000001'], matrix: scaleAround(124, 200, 2) });
    const group = session.doc.require('group0000001');
    expect(group).toMatchObject({ transform: [1, 0, 0, 1, 24, 120] });
    expect(session.doc.require('star00000001')).toMatchObject({
      transform: [1, 0, 0, 1, 128, 0],
      size: { width: 96, height: 96 },
    });
    expect(session.doc.worldBounds('group0000001')).toEqual({
      x: 124,
      y: 200,
      width: 352,
      height: 96,
    });
  });

  it('en un marco, los hijos quedan donde estaban', () => {
    const session = example();
    session.execute(transformNodes, { ids: ['frame0000001'], matrix: scaleAround(100, 80, 0.5) });
    expect(session.doc.require('frame0000001')).toMatchObject({
      size: { width: 180, height: 120 },
    });
    expect(session.doc.require('rect00000001')).toMatchObject({ size: { width: 360, height: 72 } });
    expect(session.doc.worldBounds('rect00000001')).toEqual({
      x: 100,
      y: 80,
      width: 360,
      height: 72,
    });
  });

  it('en un vector, se escalan los vértices y las tangentes', () => {
    const session = example();
    session.execute(transformNodes, {
      ids: ['vector000001'],
      matrix: scaleAround(100, 360, 0.5, 2),
    });
    const node = session.doc.require('vector000001');
    expect(node).toMatchObject({ size: { width: 100, height: 80 } });
    if (node.type !== 'vector') throw new Error('se esperaba un vector');
    expect(node.network.vertices[1]).toEqual({ x: 50, y: 40 });
    expect(node.network.segments[0]?.tangentStart).toEqual({ x: 15, y: -80 });
  });

  it('un texto: solo el ancho lo deja con alto automático; el alto, fijo; moverlo, igual', () => {
    const session = example();
    session.execute(transformNodes, { ids: ['text00000001'], matrix: translation(5, 5) });
    expect(session.doc.require('text00000001')).toMatchObject({ autoResize: 'width-and-height' });
    session.execute(transformNodes, { ids: ['text00000001'], matrix: scaleAround(0, 0, 2, 1) });
    expect(session.doc.require('text00000001')).toMatchObject({ autoResize: 'height' });
    session.execute(transformNodes, { ids: ['text00000001'], matrix: scaleAround(0, 0, 1, 2) });
    expect(session.doc.require('text00000001')).toMatchObject({ autoResize: 'none' });
  });

  it('dar vuelta es un espejo en la transformación, con el tamaño positivo', () => {
    const session = example();
    session.execute(transformNodes, {
      ids: ['star00000001'],
      matrix: scaleAround(212, 224, -1, 1),
    });
    const node = session.doc.require('star00000001');
    expect(node).toMatchObject({ size: { width: 48, height: 48 } });
    expect(node).toMatchObject({ transform: [-1, 0, 0, 1, 112, 0] });
  });

  it('llevar un lado a cero no rompe nada y se puede deshacer', () => {
    const session = example();
    const before = session.toFile();
    session.execute(transformNodes, { ids: ['ellipse00001'], matrix: scaleAround(124, 200, 0, 1) });
    expect(session.doc.require('ellipse00001')).toMatchObject({ size: { width: 0, height: 48 } });
    session.undo();
    expect(session.toFile()).toEqual(before);
  });

  it('la caja del resultado es la transformación de la caja original', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.integer({ min: -500, max: 500 }),
        fc.integer({ min: -500, max: 500 }),
        fc.constantFrom('frame0000001', 'group0000001', 'vector000001', 'rect00000001'),
        (sx, sy, x, y, id) => {
          const session = example();
          const matrix = scaleAround(x, y, sx, sy);
          const before = session.doc.worldBounds(id);
          session.execute(transformNodes, { ids: [id], matrix });
          const after = session.doc.worldBounds(id);
          expect(before && after && rectsClose(after, transformRect(matrix, before), 1e-6)).toBe(
            true,
          );
        },
      ),
    );
  });

  it('varios nodos se transforman como un todo', () => {
    const session = example();
    session.select(['vector000001', 'line00000001']);
    const before = session.selectionBounds();
    const matrix = scaleAround(100, 300, 2);
    session.execute(transformNodes, { matrix });
    const after = session.selectionBounds();
    expect(before && after && rectsClose(after, transformRect(matrix, before), 1e-6)).toBe(true);
  });
});

describe('portapapeles', () => {
  it('copia con hijos y con la posición en la página', () => {
    const session = example();
    const payload = copyNodes(session.doc, ['group0000001', 'star00000001']);
    expect(payload?.kind).toBe(CLIPBOARD_KIND);
    expect(payload?.nodes).toHaveLength(1);
    const group = payload?.nodes[0];
    expect(group).toMatchObject({ type: 'group', transform: [1, 0, 0, 1, 124, 200] });
    expect(group && 'children' in group && group.children).toHaveLength(3);
    expect(copyNodes(session.doc, [])).toBeUndefined();
    expect(copyNodes(session.doc, ['page00000001'])).toBeUndefined();
  });

  it('la caja de lo copiado es la de los nodos en la página', () => {
    const session = example();
    const payload = copyNodes(session.doc, ['group0000001', 'vector000001']);
    if (!payload) throw new Error('No se copió nada');
    expect(clipboardBounds(payload)).toEqual({ x: 100, y: 200, width: 200, height: 200 });
  });

  it('pegar crea ids nuevos en el mismo lugar de la página, con desplazamiento', () => {
    const session = example();
    const payload = copyNodes(session.doc, ['frame0000001']);
    if (!payload) throw new Error('No se copió nada');
    const [copy] = session.execute(pasteNodes, { payload, offset: { x: 10, y: 0 } });
    expect(copy).toBeDefined();
    expect(copy).not.toBe('frame0000001');
    expect(session.selection).toEqual([copy]);
    expect(session.doc.worldBounds(copy as string)).toEqual({
      x: 110,
      y: 80,
      width: 360,
      height: 240,
    });
    expect(session.doc.descendants(copy as string)).toHaveLength(6);
  });

  it('pegar dentro de otro contenedor conserva la posición en la página', () => {
    const session = example();
    const payload = copyNodes(session.doc, ['vector000001']);
    if (!payload) throw new Error('No se copió nada');
    const [copy] = session.execute(pasteNodes, { payload, parent: 'group0000001' });
    expect(session.doc.parentOf(copy as string)).toBe('group0000001');
    expect(session.doc.worldBounds(copy as string)).toEqual(
      session.doc.worldBounds('vector000001'),
    );
  });

  it('el contenido pasa por JSON y se valida al leerlo', () => {
    const session = example();
    const payload = copyNodes(session.doc, ['star00000001', 'line00000001']);
    const parsed = parseClipboard(JSON.parse(JSON.stringify(payload)));
    expect(parsed).toEqual(payload);
    expect(parseClipboard('hola')).toBeUndefined();
    expect(parseClipboard({ kind: 'otra-cosa', formatVersion: '1.0', nodes: [] })).toBeUndefined();
    expect(
      parseClipboard({ kind: CLIPBOARD_KIND, formatVersion: '1.0', nodes: [] }),
    ).toBeUndefined();
    expect(parseClipboard({ kind: CLIPBOARD_KIND, formatVersion: 1, nodes: [] })).toBeUndefined();
    expect(
      parseClipboard({
        kind: CLIPBOARD_KIND,
        formatVersion: '1.0',
        nodes: [{ type: 'rectangle' }],
      }),
    ).toBeUndefined();
  });

  it('un grupo pegado y vuelto a agrupar sigue siendo válido', () => {
    const session = Session.create({ idGenerator: sequentialIds('g') });
    const a = session.execute(createNode, {
      type: 'rectangle',
      props: { size: { width: 10, height: 10 } },
    });
    const b = session.execute(createNode, {
      type: 'ellipse',
      props: { size: { width: 10, height: 10 } },
    });
    const group = session.execute(groupNodes, { ids: [a, b] });
    const payload = copyNodes(session.doc, [group]);
    if (!payload) throw new Error('No se copió nada');
    const pasted = session.execute(pasteNodes, { payload });
    expect(session.doc.childrenOf(pasted[0] as string)).toHaveLength(2);
    expect(
      matricesClose(
        session.doc.worldTransform(pasted[0] as string),
        session.doc.worldTransform(group),
      ),
    ).toBe(true);
  });
});
