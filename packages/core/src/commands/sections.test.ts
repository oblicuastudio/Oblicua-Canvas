import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { createNode, moveNodes, updateNodes } from './nodes';
import { createSection, removeSections, WHITEBOARD_SECTION_COLOR, wrapInSection } from './sections';

function setup() {
  const session = Session.create({ idGenerator: sequentialIds('s') });
  const frame = (x: number, y: number) =>
    session.execute(createNode, {
      type: 'frame',
      props: { transform: [1, 0, 0, 1, x, y], size: { width: 100, height: 100 } },
    });
  return { session, frame };
}

const position = (session: Session, id: string) => {
  const world = session.doc.worldTransform(id);
  return [world[4], world[5]];
};

describe('secciones', () => {
  it('al crearla, adopta lo que queda entero adentro sin moverlo', () => {
    const { session, frame } = setup();
    const a = frame(50, 50);
    const b = frame(400, 50);
    const section = session.execute(createSection, {
      rect: { x: 0, y: 0, width: 300, height: 300 },
      name: 'Inicio',
    });
    expect(session.doc.typeOf(section)).toBe('section');
    expect(session.doc.childrenOf(section)).toEqual([a]);
    expect(session.doc.parentOf(b)).toBe(session.currentPage);
    expect(position(session, a)).toEqual([50, 50]);
    expect(session.selection).toEqual([section]);
    // Un solo paso: deshacer la quita y devuelve el marco a la página.
    session.undo();
    expect(session.doc.parentOf(a)).toBe(session.currentPage);
  });

  it('va detrás de lo que queda a medias adentro, para no taparlo', () => {
    const { session, frame } = setup();
    const half = frame(250, 50);
    const section = session.execute(createSection, {
      rect: { x: 0, y: 0, width: 300, height: 300 },
      name: 'Zona',
    });
    const order = session.doc.childrenOf(session.currentPage);
    expect(order.indexOf(section)).toBeLessThan(order.indexOf(half));
  });

  it('en una página de Pizarra sale blanca', () => {
    const { session } = setup();
    session.execute(updateNodes, { ids: [session.currentPage], props: { mode: 'whiteboard' } });
    const section = session.execute(createSection, {
      rect: { x: 0, y: 0, width: 300, height: 300 },
      name: 'Ideas',
    });
    const node = session.doc.require(section);
    expect(node.type === 'section' && node.fills[0]).toMatchObject({
      color: WHITEBOARD_SECTION_COLOR,
    });
  });

  it('envuelve la selección con un margen, y quitarla deja todo en su lugar', () => {
    const { session, frame } = setup();
    const a = frame(100, 100);
    const b = frame(300, 100);
    const section = session.execute(wrapInSection, { ids: [a, b], name: 'Flujo' });
    expect(session.doc.childrenOf(section)).toEqual([a, b]);
    const box = session.doc.worldBounds(section);
    expect(box).toEqual({ x: 20, y: 20, width: 460, height: 260 });
    expect(position(session, b)).toEqual([300, 100]);

    session.execute(removeSections, { ids: [section] });
    expect(session.doc.has(section)).toBe(false);
    expect(session.doc.parentOf(a)).toBe(session.currentPage);
    expect(position(session, a)).toEqual([100, 100]);
  });

  it('una sección no va dentro de un marco, pero sí dentro de otra sección', () => {
    const { session, frame } = setup();
    const outer = session.execute(createSection, {
      rect: { x: 0, y: 0, width: 1000, height: 1000 },
      name: 'Todo',
    });
    const inner = session.execute(createSection, {
      parent: outer,
      rect: { x: 10, y: 10, width: 200, height: 200 },
      name: 'Parte',
    });
    expect(session.doc.parentOf(inner)).toBe(outer);
    const host = frame(2000, 0);
    expect(() => session.execute(moveNodes, { ids: [inner], parent: host })).toThrow();
    expect(() =>
      session.execute(createSection, {
        parent: host,
        rect: { x: 0, y: 0, width: 10, height: 10 },
        name: 'No',
      }),
    ).toThrow();
  });
});
