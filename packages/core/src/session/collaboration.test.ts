import { jsonEqual } from '@oblicua-canvas/format';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createNode,
  deleteNodes,
  groupNodes,
  moveNodes,
  ungroupNodes,
  updateNodes,
} from '../commands/nodes';
import { sequentialIds } from '../ids';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import { LoopbackHub } from '../testing/loopback';
import type { ChangeEvent } from './backend';
import { Session } from './session';

let ana: Session;
let beto: Session;

beforeEach(() => {
  const hub = new LoopbackHub();
  ana = Session.fromFile(exampleFile(), {
    idGenerator: sequentialIds('a'),
    backend: hub.connect(),
  });
  beto = Session.fromFile(exampleFile(), {
    idGenerator: sequentialIds('b'),
    backend: hub.connect(),
  });
});

const opacity = (session: Session, id: string) =>
  (session.doc.require(id) as { opacity?: number }).opacity;

function expectConverged() {
  expect(jsonEqual(ana.toFile(), beto.toFile())).toBe(true);
  expect(checkInvariants(ana.doc)).toEqual([]);
  expect(checkInvariants(beto.doc)).toEqual([]);
}

describe('colaboración', () => {
  it('los cambios de una persona llegan a la otra sin entrar en su historial', () => {
    const events: ChangeEvent[] = [];
    beto.onChange((event) => events.push(event));
    ana.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.5 } });
    expect(opacity(beto, 'rect00000001')).toBe(0.5);
    expect(events.map((event) => event.origin)).toEqual(['remote']);
    expect(beto.history.canUndo).toBe(false);
    expectConverged();
  });

  it('deshacer revierte solo lo propio, también para la otra persona', () => {
    ana.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.5 } });
    beto.execute(updateNodes, { ids: ['text00000001'], props: { opacity: 0.3 } });
    ana.undo();
    expect(opacity(beto, 'rect00000001')).toBe(1);
    expect(opacity(beto, 'text00000001')).toBe(0.3);
    expectConverged();
  });

  it('deshacer no pisa una propiedad que otra persona cambió después', () => {
    ana.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.5 } });
    beto.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.2 } });
    expect(ana.undo()).toBe(true);
    expect(opacity(ana, 'rect00000001')).toBe(0.2);
    expectConverged();
  });

  it('deshacer un cambio sobre un nodo que otra persona eliminó no falla', () => {
    ana.execute(updateNodes, { ids: ['star00000001'], props: { opacity: 0.5 } });
    beto.execute(deleteNodes, { ids: ['group0000001'] });
    expect(ana.undo()).toBe(true);
    expect(ana.doc.has('star00000001')).toBe(false);
    expectConverged();
  });

  it('deshacer un movimiento no pisa un movimiento posterior de otra persona', () => {
    ana.execute(moveNodes, { ids: ['rect00000001'], parent: 'page00000001' });
    beto.execute(moveNodes, { ids: ['rect00000001'], parent: 'page00000002' });
    ana.undo();
    expect(ana.doc.parentOf('rect00000001')).toBe('page00000002');
    expectConverged();
  });

  it('deshacer una creación elimina el nodo aunque otra persona lo haya movido', () => {
    const id = ana.execute(createNode, {
      type: 'rectangle',
      props: { size: { width: 1, height: 1 } },
    });
    beto.execute(moveNodes, { ids: [id], parent: 'frame0000001' });
    ana.undo();
    expect(beto.doc.has(id)).toBe(false);
    expectConverged();
  });

  it('si un cambio remoto vacía un grupo, se repara eliminándolo', () => {
    const events: ChangeEvent[] = [];
    ana.onChange((event) => events.push(event));
    // Simula dos cambios concurrentes que juntos vacían el grupo.
    ana.applyRemote([
      { op: 'move', id: 'ellipse00001', parent: 'page00000001', index: 0 },
      { op: 'move', id: 'star00000001', parent: 'page00000001', index: 0 },
      { op: 'move', id: 'poly00000001', parent: 'page00000001', index: 0 },
    ]);
    expect(ana.doc.has('group0000001')).toBe(false);
    expect(events.map((event) => [event.origin, event.commandId])).toEqual([
      ['remote', undefined],
      ['local', 'model.repair'],
    ]);
    expect(checkInvariants(ana.doc)).toEqual([]);
  });

  it('deshacer no deja un grupo vacío si sus hijos ya están en otro grupo', () => {
    // Caso encontrado por los tests de propiedades.
    const first = beto.execute(groupNodes, { ids: ['frame0000001'] });
    ana.execute(ungroupNodes, { ids: [first] });
    const second = beto.execute(groupNodes, { ids: ['frame0000001'] });
    expect(ana.undo()).toBe(true);
    expect(ana.doc.has(first)).toBe(false);
    expect(ana.doc.parentOf('frame0000001')).toBe(second);
    expectConverged();
  });

  it('un cambio remoto quita de la selección los nodos eliminados', () => {
    ana.select(['rect00000001', 'text00000001']);
    beto.execute(deleteNodes, { ids: ['rect00000001'] });
    expect(ana.selection).toEqual(['text00000001']);
  });
});
