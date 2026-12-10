import { describe, expect, it } from 'vitest';
import { createNode, groupNodes, updateNodes } from '../commands/nodes';
import { copyProperties, pasteProperties } from '../commands/properties';
import { bindVariable, createCollection, createVariable } from '../components/token-commands';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { findSimilar, inverseSelection } from './similar';

const RED = { type: 'solid', color: { r: 1, g: 0, b: 0, a: 1 } };
const BLUE = { type: 'solid', color: { r: 0, g: 0, b: 1, a: 1 } };
const SHADOW = {
  type: 'drop-shadow',
  color: { r: 0, g: 0, b: 0, a: 0.25 },
  offset: { x: 0, y: 4 },
  radius: 8,
};

function scene() {
  const s = Session.create({ idGenerator: sequentialIds('s') });
  const rect = (fills: unknown[], extra: Record<string, unknown> = {}) =>
    s.execute(createNode, {
      type: 'rectangle',
      props: { fills, size: { width: 10, height: 10 }, ...extra } as never,
    });
  const a = rect([RED]);
  const b = rect([RED], { effects: [SHADOW] });
  const c = rect([BLUE], { effects: [SHADOW] });
  const hidden = rect([RED], { visible: false });
  const locked = rect([RED], { locked: true });
  const text = s.execute(createNode, {
    type: 'text',
    props: {
      characters: 'Hola',
      size: { width: 1, height: 1 },
      style: { fontFamily: 'Manrope', fontSize: 16 },
    } as never,
  });
  const text2 = s.execute(createNode, {
    type: 'text',
    props: {
      characters: 'Chau',
      size: { width: 1, height: 1 },
      style: { fontFamily: 'Manrope', fontSize: 16 },
    } as never,
  });
  const text3 = s.execute(createNode, {
    type: 'text',
    props: {
      characters: 'Otro',
      size: { width: 1, height: 1 },
      style: { fontFamily: 'Manrope', fontSize: 24 },
    } as never,
  });
  return { s, a, b, c, hidden, locked, text, text2, text3 };
}

describe('seleccionar lo igual', () => {
  it('mismo relleno: visibles y desbloqueadas, también dentro de grupos', () => {
    const { s, a, b, c, text } = scene();
    s.select([b, c]);
    const group = s.execute(groupNodes, undefined);
    // La capa de origen también coincide; la oculta y la bloqueada, no.
    expect(findSimilar(s.doc, s.currentPage, [a], 'fill')).toEqual([a, b]);
    expect(new Set(findSimilar(s.doc, s.currentPage, [a, c], 'fill'))).toEqual(new Set([a, b, c]));
    expect(findSimilar(s.doc, s.currentPage, [text], 'stroke')).toEqual([]);
    expect(s.doc.parentOf(b)).toBe(group);
  });

  it('mismo efecto, misma fuente y mismas propiedades', () => {
    const { s, a, b, c, text, text2, text3 } = scene();
    expect(findSimilar(s.doc, s.currentPage, [b], 'effect')).toEqual([b, c]);
    expect(findSimilar(s.doc, s.currentPage, [text], 'font')).toEqual([text, text2]);
    expect(findSimilar(s.doc, s.currentPage, [text3], 'font')).toEqual([text3]);
    expect(findSimilar(s.doc, s.currentPage, [a], 'properties')).toEqual([a]);
    expect(findSimilar(s.doc, s.currentPage, [a], 'font')).toEqual([]);
  });

  it('un estilo de relleno compartido cuenta como el mismo relleno', () => {
    const { s, a, c } = scene();
    s.execute(updateNodes, { ids: [a, c], props: { styleIds: { fill: 'estilo-rojo' } } });
    expect(findSimilar(s.doc, s.currentPage, [a], 'fill')).toEqual([a, c]);
  });
});

describe('invertir la selección', () => {
  it('elige las hermanas visibles y desbloqueadas que no estaban elegidas', () => {
    const { s, a, b, c, text, text2, text3 } = scene();
    expect(inverseSelection(s.doc, s.currentPage, [a, text])).toEqual([b, c, text2, text3]);
    expect(inverseSelection(s.doc, s.currentPage, [])).toEqual([a, b, c, text, text2, text3]);
  });
});

describe('copiar y pegar propiedades', () => {
  it('lleva rellenos, efectos y opacidad, pero no el estilo de texto a un rectángulo', () => {
    const { s, a, b, text } = scene();
    s.execute(updateNodes, { ids: [b], props: { opacity: 0.5 } });
    const copied = copyProperties(s.doc, b);
    expect(copied?.props).toMatchObject({ fills: [RED], effects: [SHADOW], opacity: 0.5 });
    s.execute(pasteProperties, { ids: [a, text], properties: copied as never });
    expect(s.doc.get(a)).toMatchObject({ effects: [SHADOW], opacity: 0.5 });
    expect(s.doc.get(text)).toMatchObject({ effects: [SHADOW], opacity: 0.5, fills: [RED] });
    // Un solo paso del historial.
    s.undo();
    expect(s.doc.get(a)).toMatchObject({ effects: [], opacity: 1 });
  });

  it('el estilo de texto pasa entre textos, con su estilo vinculado', () => {
    const { s, text, text3 } = scene();
    s.execute(updateNodes, { ids: [text3], props: { styleIds: { text: 'titulo' } } });
    const copied = copyProperties(s.doc, text3);
    s.execute(pasteProperties, { ids: [text], properties: copied as never });
    expect(s.doc.get(text)).toMatchObject({
      style: { fontSize: 24 },
      styleIds: { text: 'titulo' },
      characters: 'Hola',
    });
  });

  it('lleva la variable vinculada del relleno y suelta las que no copia', () => {
    const { s, a, c } = scene();
    const collection = s.execute(createCollection, { name: 'Tema', modeName: 'Claro' });
    const azul = s.execute(createVariable, {
      collectionId: collection,
      name: 'Azul',
      type: 'color',
      value: BLUE.color,
    });
    const radio = s.execute(createVariable, {
      collectionId: collection,
      name: 'Radio',
      type: 'number',
      value: 8,
    });
    s.execute(bindVariable, { ids: [c], key: 'fills/0', variableId: azul });
    s.execute(bindVariable, { ids: [a], key: 'cornerRadius', variableId: radio });
    s.execute(pasteProperties, { ids: [a], properties: copyProperties(s.doc, c) as never });
    // El radio del origen (0) reemplaza al de la variable, así que ese vínculo se suelta.
    expect((s.doc.get(a) as { boundVariables?: unknown }).boundVariables).toEqual({
      'fills/0': azul,
    });
  });
});
