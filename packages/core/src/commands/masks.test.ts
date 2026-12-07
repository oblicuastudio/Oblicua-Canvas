import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import { booleanNodes, createNode, deleteNodes, ungroupNodes, useAsMask } from './nodes';
import { transformNodes } from './transform';

const PAGE = 'page00000001';
const RED = { type: 'solid' as const, color: { r: 1, g: 0, b: 0, a: 1 } };
const BLUE = { type: 'solid' as const, color: { r: 0, g: 0, b: 1, a: 1 } };

function withTwoShapes() {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('b') });
  const make = (x: number, fills: (typeof RED)[]) =>
    session.execute(createNode, {
      type: 'rectangle',
      parent: PAGE,
      props: { transform: [1, 0, 0, 1, x, 1000], size: { width: 100, height: 100 }, fills },
    });
  const bottom = make(1000, [RED]);
  const top = make(1050, [BLUE]);
  return { session, bottom, top };
}

describe('operaciones booleanas', () => {
  it('meten las capas en una booleana con el estilo de la de abajo, sin moverlas', () => {
    const { session, bottom, top } = withTwoShapes();
    const id = session.execute(booleanNodes, {
      ids: [top, bottom],
      operation: 'subtract',
      name: 'Resta',
    });
    expect(session.doc.require(id)).toMatchObject({
      type: 'boolean',
      name: 'Resta',
      booleanOperation: 'subtract',
      fills: [{ color: { r: 1 } }],
      transform: [1, 0, 0, 1, 1000, 1000],
    });
    expect(session.doc.childrenOf(id)).toEqual([bottom, top]);
    expect(session.doc.worldBounds(top)).toMatchObject({ x: 1050, y: 1000 });
    expect(session.selection).toEqual([id]);
    expect(checkInvariants(session.doc)).toEqual([]);
  });

  it('con una booleana elegida, cambian su operación; desagrupar la disuelve', () => {
    const { session, bottom, top } = withTwoShapes();
    const id = session.execute(booleanNodes, { ids: [bottom, top], operation: 'union', name: 'U' });
    session.execute(booleanNodes, { ids: [id], operation: 'exclude', name: 'E' });
    expect(session.doc.require(id)).toMatchObject({ booleanOperation: 'exclude', name: 'U' });
    // Escalar la booleana escala a sus hijos, como un grupo.
    session.execute(transformNodes, { ids: [id], matrix: [2, 0, 0, 1, -1000, 0] });
    expect(session.doc.require(bottom)).toMatchObject({ size: { width: 200 } });
    session.execute(ungroupNodes, { ids: [id] });
    expect(session.doc.has(id)).toBe(false);
    expect(session.doc.parentOf(bottom)).toBe(PAGE);
  });

  it('hace falta más de una capa', () => {
    const { session, bottom } = withTwoShapes();
    expect(() =>
      session.execute(booleanNodes, { ids: [bottom], operation: 'union', name: 'U' }),
    ).toThrow(/dos capas/);
  });

  it('si se borran sus hijos, la booleana vacía desaparece', () => {
    const { session, bottom, top } = withTwoShapes();
    const id = session.execute(booleanNodes, { ids: [bottom, top], operation: 'union', name: 'U' });
    session.execute(deleteNodes, { ids: [bottom, top] });
    expect(session.doc.has(id)).toBe(false);
  });
});

describe('máscaras', () => {
  it('una capa sola pasa a ser máscara (y vuelve)', () => {
    const { session, bottom } = withTwoShapes();
    session.execute(useAsMask, { ids: [bottom], groupName: 'Grupo de máscara' });
    expect(session.doc.require(bottom)).toMatchObject({ isMask: true });
    session.execute(useAsMask, { ids: [bottom], groupName: 'Grupo de máscara' });
    expect(session.doc.require(bottom)).toMatchObject({ isMask: false });
  });

  it('varias capas se agrupan y la de abajo enmascara a las demás', () => {
    const { session, bottom, top } = withTwoShapes();
    const [group] = session.execute(useAsMask, {
      ids: [top, bottom],
      groupName: 'Grupo de máscara',
    });
    expect(group).toBeDefined();
    expect(session.doc.require(group as string)).toMatchObject({
      type: 'group',
      name: 'Grupo de máscara',
    });
    expect(session.doc.require(bottom)).toMatchObject({ isMask: true });
    expect(session.doc.require(top)).toMatchObject({ isMask: false });
    session.undo();
    expect(session.doc.parentOf(bottom)).toBe(PAGE);
    expect(session.doc.require(bottom)).toMatchObject({ isMask: false });
  });
});
