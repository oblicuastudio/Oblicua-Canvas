import { type NodePropsOf, OblicuaFile } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import type { TextMeasurer } from '../session/text';
import {
  addConnectorLabel,
  connectorEndOnPage,
  connectorMidpoint,
  createConnected,
  createConnector,
  routeConnector,
  setConnectorStyle,
  sideFacing,
} from './connectors';
import { deleteNodes, translateNodes } from './nodes';
import { createShapeWithText, shapeTextOf } from './shapes-with-text';
import { replaceText } from './text';

const measurer: TextMeasurer = {
  measure(node) {
    const width = Math.max(10, node.characters.length * 8);
    if (node.autoResize === 'height') return { width: node.size.width, height: 22 };
    return { width, height: 18 };
  },
};

/** Dos formas de 100 × 100: una en (0, 0) y otra en (300, 0), unidas por un conector. */
function setup(lineType: 'straight' | 'elbowed' | 'curved' = 'elbowed') {
  const session = Session.create({ idGenerator: sequentialIds('n'), textMeasurer: measurer });
  const a = session.execute(createShapeWithText, { x: 0, y: 0, width: 100, height: 100 });
  const b = session.execute(createShapeWithText, { x: 300, y: 0, width: 100, height: 100 });
  const c = session.execute(createConnector, {
    start: { node: a, position: { x: 0, y: 0 } },
    end: { node: b, position: { x: 0, y: 0 } },
    lineType,
  });
  return { session, a, b, c };
}

const connector = (session: Session, id: string) =>
  session.doc.require(id) as NodePropsOf<'connector'>;

describe('conectores', () => {
  it('se pegan al medio de los lados que se miran', () => {
    const { session, c } = setup();
    expect(connectorEndOnPage(session.doc, c, 'start')).toEqual({ x: 100, y: 50 });
    expect(connectorEndOnPage(session.doc, c, 'end')).toEqual({ x: 300, y: 50 });
    const node = connector(session, c);
    expect(node.transform[4]).toBe(100);
    expect(node.points).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ]);
    expect(node.endCap).toBe('arrow');
  });

  it('siguen a los objetos cuando se mueven, y cambian de lado', () => {
    const { session, b, c } = setup();
    session.execute(translateNodes, { ids: [b], dx: -300, dy: 300 });
    // b quedó abajo de a: el conector sale por abajo y entra por arriba.
    expect(connectorEndOnPage(session.doc, c, 'start')).toEqual({ x: 50, y: 100 });
    expect(connectorEndOnPage(session.doc, c, 'end')).toEqual({ x: 50, y: 300 });
    session.undo();
    expect(connectorEndOnPage(session.doc, c, 'end')).toEqual({ x: 300, y: 50 });
  });

  it('en codo, los tramos son horizontales o verticales', () => {
    const points = routeConnector(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: -1 },
      'elbowed',
    );
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
    ]);
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]];
      expect(p?.x === q?.x || p?.y === q?.y).toBe(true);
    }
  });

  it('cambian de tipo de línea y de puntas', () => {
    const { session, c } = setup();
    session.execute(setConnectorStyle, { ids: [c], lineType: 'curved', startCap: 'circle' });
    const node = connector(session, c);
    expect(node.lineType).toBe('curved');
    expect(node.startCap).toBe('circle');
    expect(node.points).toHaveLength(4);
  });

  it('el texto va en el medio y la línea se corta detrás', () => {
    const { session, c } = setup('straight');
    const label = session.execute(addConnectorLabel, { id: c });
    session.execute(replaceText, { id: label, start: 0, end: 0, text: 'Sí' });
    const node = connector(session, c);
    const text = session.doc.require(label) as NodePropsOf<'text'>;
    const mid = connectorMidpoint(node.points, 'straight');
    expect(text.transform[4] + text.size.width / 2).toBeCloseTo(mid.x, 5);
    expect(node.textBox).toBeDefined();
    expect(node.textBox?.x).toBeLessThan(mid.x);
  });

  it('si se borra un objeto, el extremo queda suelto donde estaba', () => {
    const { session, b, c } = setup();
    session.execute(deleteNodes, { ids: [b] });
    const node = connector(session, c);
    expect(node.end.node).toBeUndefined();
    expect(connectorEndOnPage(session.doc, c, 'end')).toEqual({ x: 300, y: 50 });
  });

  it('"+" crea una forma igual al lado, conectada y lista', () => {
    const { session, a } = setup();
    const created = session.execute(createConnected, { id: a, side: 'bottom' });
    const shape = session.doc.require(created) as NodePropsOf<'shapeWithText'>;
    expect(shape.transform[5]).toBe(220);
    expect(shape.size).toEqual({ width: 100, height: 100 });
    expect(shapeTextOf(session.doc, created)).toBeDefined();
    expect(session.selection).toEqual([created]);
    const connectors = [...session.doc.ids()].filter(
      (id) => session.doc.typeOf(id) === 'connector',
    );
    const last = connector(session, connectors[connectors.length - 1] as string);
    expect(last.start.node).toBe(a);
    expect(last.end.node).toBe(created);
  });

  it('el lado que mira al punto', () => {
    const box = { x: 0, y: 0, width: 100, height: 100 };
    expect(sideFacing(box, { x: 300, y: 60 })).toBe('right');
    expect(sideFacing(box, { x: 40, y: -200 })).toBe('top');
  });

  it('se guardan y se vuelven a abrir (formato 1.12)', () => {
    const { session, c } = setup('curved');
    const file = OblicuaFile.parse(JSON.parse(JSON.stringify(session.toFile())));
    const reopened = Session.fromFile(file, { textMeasurer: measurer });
    expect(connector(reopened, c).lineType).toBe('curved');
    expect(connector(reopened, c).points).toEqual(connector(session, c).points);
  });
});
