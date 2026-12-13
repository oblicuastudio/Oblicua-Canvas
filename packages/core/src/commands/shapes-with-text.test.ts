import { type NodePropsOf, OblicuaFile } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import type { TextMeasurer } from '../session/text';
import {
  createShapeWithText,
  SHAPE_FILLS,
  SHAPE_KINDS,
  SHAPE_SIZE,
  setShapeFill,
  setShapeKind,
  shapeFillName,
  shapeTextArea,
  shapeTextOf,
} from './shapes-with-text';
import { replaceText } from './text';

/** 10 px por carácter y 22 px por línea, cortando al ancho en "alto automático". */
const measurer: TextMeasurer = {
  measure(node) {
    const perLine = Math.max(1, Math.floor(node.size.width / 10));
    const lines = node.characters
      .split('\n')
      .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
    return { width: node.size.width, height: lines * 22 };
  },
};

function setup(shape: (typeof SHAPE_KINDS)[number] = 'square') {
  const session = Session.create({ idGenerator: sequentialIds('n'), textMeasurer: measurer });
  const id = session.execute(createShapeWithText, { x: 100, y: 50, shape });
  const text = shapeTextOf(session.doc, id);
  if (!text) throw new Error('Sin texto');
  return { session, id, text };
}

const shape = (session: Session, id: string) =>
  session.doc.require(id) as NodePropsOf<'shapeWithText'>;
const textNode = (session: Session, id: string) => session.doc.require(id) as NodePropsOf<'text'>;

describe('formas con texto', () => {
  it('se crean con su texto centrado, vacío y listo para escribir', () => {
    const { session, id, text } = setup();
    expect(shape(session, id)).toMatchObject({
      shape: 'square',
      size: { width: SHAPE_SIZE, height: SHAPE_SIZE },
      strokeWeight: 2,
    });
    expect(session.selection).toEqual([id]);
    const node = textNode(session, text);
    expect(node.characters).toBe('');
    expect(node.style.textAlign).toBe('center');
    // Centrado en la caja: mismo margen arriba que abajo.
    const top = node.transform[5];
    expect(top + node.size.height / 2).toBeCloseTo(SHAPE_SIZE / 2, 5);
  });

  it('el texto va dentro de la parte de adentro de cada forma', () => {
    for (const kind of SHAPE_KINDS) {
      const area = shapeTextArea(kind, 200, 160);
      expect(area.x).toBeGreaterThan(0);
      expect(area.x + area.width).toBeLessThan(200);
      expect(area.y).toBeGreaterThan(0);
      expect(area.y + area.height).toBeLessThan(160);
    }
  });

  it('crecen cuando lo escrito no entra, y no se achican solas', () => {
    const { session, id, text } = setup('diamond');
    const long = 'una idea larga '.repeat(10);
    session.execute(replaceText, { id: text, start: 0, end: 0, text: long });
    const grown = shape(session, id).size.height;
    expect(grown).toBeGreaterThan(SHAPE_SIZE);
    // El texto entra en la parte de adentro.
    const area = shapeTextArea('diamond', SHAPE_SIZE, grown);
    const node = textNode(session, text);
    expect(node.size.height).toBeLessThanOrEqual(area.height + 0.01);
    expect(node.transform[5]).toBeGreaterThanOrEqual(area.y - 0.01);
    session.execute(replaceText, { id: text, start: 0, end: long.length, text: 'Sí' });
    expect(shape(session, id).size.height).toBe(grown);
  });

  it('cambian de forma sin perder el texto, y el texto se reacomoda', () => {
    const { session, id, text } = setup();
    session.execute(replaceText, { id: text, start: 0, end: 0, text: '¿Funciona?' });
    const before = textNode(session, text).size.width;
    session.execute(setShapeKind, { ids: [id], shape: 'ellipse' });
    expect(shape(session, id).shape).toBe('ellipse');
    expect(textNode(session, text).characters).toBe('¿Funciona?');
    expect(textNode(session, text).size.width).toBeLessThan(before);
    session.undo();
    expect(shape(session, id).shape).toBe('square');
    expect(textNode(session, text).size.width).toBe(before);
  });

  it('cambian de relleno y se reconoce el color', () => {
    const { session, id } = setup();
    expect(shapeFillName(shape(session, id))).toBe('violet');
    session.execute(setShapeFill, { ids: [id], fill: 'yellow' });
    expect(shape(session, id).fills[0]).toMatchObject({ color: SHAPE_FILLS.yellow });
    expect(shapeFillName(shape(session, id))).toBe('yellow');
  });

  it('se guardan y se vuelven a abrir (formato 1.12)', () => {
    const { session, id, text } = setup('cloud');
    session.execute(replaceText, { id: text, start: 0, end: 0, text: 'Nube' });
    const file = OblicuaFile.parse(JSON.parse(JSON.stringify(session.toFile())));
    const reopened = Session.fromFile(file, { textMeasurer: measurer });
    expect(shape(reopened, id).shape).toBe('cloud');
    expect(textNode(reopened, text).characters).toBe('Nube');
  });

  it('una forma solo acepta textos adentro', () => {
    const { session, id } = setup();
    expect(() => session.execute(createShapeWithText, { parent: id, x: 0, y: 0 })).toThrow();
  });
});
