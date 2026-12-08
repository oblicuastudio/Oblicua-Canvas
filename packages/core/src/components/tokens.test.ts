import { describe, expect, it } from 'vitest';
import { createNode, updateNodes } from '../commands/nodes';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import {
  applyStyle,
  bindVariable,
  createCollection,
  createStyle,
  createVariable,
  setVariableMode,
  updateCollection,
  updateStyle,
  updateVariable,
} from './token-commands';
import { resolveVariable } from './tokens';

const PAGE = 'page00000001';
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const BLUE = { r: 0, g: 0, b: 1, a: 1 };

/** Una colección "Tema" con modos Claro y Oscuro y una variable "Fondo" (blanco / negro). */
function theme() {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('t') });
  const collection = session.execute(createCollection, { name: 'Tema', modeName: 'Claro' });
  const dark = session.execute(updateCollection, { collectionId: collection, addMode: 'Oscuro' });
  const light = session.doc.require(session.doc.rootId);
  const lightMode = ('variableCollections' in light ? light.variableCollections : [])[0]
    ?.defaultModeId as string;
  const background = session.execute(createVariable, {
    collectionId: collection,
    name: 'Fondo',
    type: 'color',
    value: WHITE,
  });
  session.execute(updateVariable, {
    variableId: background,
    value: { modeId: dark as string, value: BLACK },
  });
  const frame = session.execute(createNode, {
    type: 'frame',
    parent: PAGE,
    props: { transform: [1, 0, 0, 1, 1000, 0], size: { width: 100, height: 100 } },
  });
  const card = session.execute(createNode, {
    type: 'rectangle',
    parent: frame,
    props: {
      size: { width: 50, height: 50 },
      fills: [{ type: 'solid', color: BLUE }],
    },
  });
  return { session, collection, dark: dark as string, lightMode, background, frame, card };
}

describe('variables', () => {
  it('una variable vinculada se resuelve con el modo de su contenedor', () => {
    const { session, collection, dark, background, frame, card } = theme();
    const doc = session.doc;
    session.execute(bindVariable, { ids: [card], key: 'fills/0', variableId: background });
    expect(doc.require(card)).toMatchObject({ fills: [{ color: WHITE }] });
    session.execute(setVariableMode, { ids: [frame], collectionId: collection, modeId: dark });
    expect(doc.require(card)).toMatchObject({ fills: [{ color: BLACK }] });
    // Cambiar el valor de la variable cambia todo lo vinculado.
    session.execute(updateVariable, {
      variableId: background,
      value: { modeId: dark, value: BLUE },
    });
    expect(doc.require(card)).toMatchObject({ fills: [{ color: BLUE }] });
    session.undo();
    expect(doc.require(card)).toMatchObject({ fills: [{ color: BLACK }] });
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('los alias siguen a su variable y no pueden hacer ciclos', () => {
    const { session, collection, background, lightMode } = theme();
    const surface = session.execute(createVariable, {
      collectionId: collection,
      name: 'Superficie',
      type: 'color',
      value: { alias: background },
    });
    expect(resolveVariable(session.doc, surface, {})).toEqual(WHITE);
    expect(() =>
      session.execute(updateVariable, {
        variableId: background,
        value: { modeId: lightMode, value: { alias: surface } },
      }),
    ).toThrow(/ciclo/);
  });

  it('cambiar a mano lo vinculado lo desvincula; un número se vincula igual', () => {
    const { session, collection, background, card } = theme();
    const doc = session.doc;
    const radius = session.execute(createVariable, {
      collectionId: collection,
      name: 'Radio',
      type: 'number',
      value: 12,
    });
    session.execute(bindVariable, { ids: [card], key: 'fills/0', variableId: background });
    session.execute(bindVariable, { ids: [card], key: 'cornerRadius', variableId: radius });
    expect(doc.require(card)).toMatchObject({ cornerRadius: 12 });
    session.execute(updateNodes, {
      ids: [card],
      props: { fills: [{ type: 'solid', color: BLUE }] },
    });
    expect(doc.require(card)).toMatchObject({ boundVariables: { cornerRadius: radius } });
    // Borrar la variable deja el valor y suelta el vínculo.
    session.execute(updateVariable, { variableId: radius, remove: true });
    expect(doc.require(card)).toMatchObject({ cornerRadius: 12, boundVariables: {} });
  });
});

describe('estilos', () => {
  it('un estilo de relleno se aplica, se actualiza en todas las capas y se suelta al editar', () => {
    const { session, card, frame } = theme();
    const doc = session.doc;
    const style = session.execute(createStyle, { id: card, kind: 'fill', name: 'Azul' });
    expect(doc.require(card)).toMatchObject({ styleIds: { fill: style } });
    session.execute(applyStyle, { ids: [frame], kind: 'fill', styleId: style });
    expect(doc.require(frame)).toMatchObject({ fills: [{ color: BLUE }] });

    session.execute(updateNodes, {
      ids: [card],
      props: { fills: [{ type: 'solid', color: BLACK }] },
    });
    expect(doc.require(card)).toMatchObject({ styleIds: {} });
    session.execute(updateStyle, { styleId: style, fromNode: card });
    expect(doc.require(frame)).toMatchObject({ fills: [{ color: BLACK }] });
  });
});
