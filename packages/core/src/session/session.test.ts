import { jsonEqual } from '@oblicua-canvas/format';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type CreateNodeArgs,
  createNode,
  createPage,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  moveNodes,
  reorderNodes,
  translateNodes,
  ungroupNodes,
  updateNodes,
} from '../commands/nodes';
import { IDENTITY, matricesClose, rotation } from '../geometry/matrix';
import { rectsClose } from '../geometry/rect';
import { sequentialIds } from '../ids';
import { ModelError } from '../model/errors';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import type { ChangeEvent, RemoteChange } from './backend';
import { defineCommand } from './command';
import { Session } from './session';

let session: Session;
let events: ChangeEvent[];
let clock: number;

beforeEach(() => {
  clock = 0;
  session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('t'), now: () => clock });
  events = [];
  session.onChange((event) => events.push(event));
});

const file = () => session.toFile();
const rectangle = (x = 0, y = 0, width = 10, height = 10): CreateNodeArgs => ({
  type: 'rectangle',
  props: { size: { width, height }, transform: [1, 0, 0, 1, x, y] },
});
const opacity = (id: string) => (session.doc.require(id) as { opacity?: number }).opacity;

describe('documentos nuevos', () => {
  it('crea un documento con una página', () => {
    const fresh = Session.create({ idGenerator: sequentialIds('d'), pageName: 'Página 1' });
    expect(fresh.doc.pages()).toEqual(['d2']);
    expect(fresh.currentPage).toBe('d2');
    expect(fresh.doc.require('d2').name).toBe('Página 1');
  });
});

describe('ejecutar comandos', () => {
  it('crear agrega el nodo, lo selecciona y emite el cambio', () => {
    const id = session.execute(createNode, rectangle(5, 5));
    expect(id).toBe('t1');
    expect(session.doc.childrenOf('page00000001').at(-1)).toBe('t1');
    expect(session.selection).toEqual(['t1']);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      origin: 'local',
      commandId: 'nodes.create',
      transient: false,
    });
  });

  it('un comando que falla no deja cambios, historial ni eventos', () => {
    const before = file();
    const failing = defineCommand<void>({
      id: 'prueba.falla',
      run(ctx) {
        ctx.tx.set('rect00000001', 'opacity', 0.1);
        throw new Error('falla a propósito');
      },
    });
    expect(() => session.execute(failing, undefined)).toThrow('falla a propósito');
    expect(jsonEqual(file(), before)).toBe(true);
    expect(session.history.canUndo).toBe(false);
    expect(events).toEqual([]);
  });

  it('un comando que no cambia nada no entra en el historial', () => {
    session.execute(updateNodes, { ids: ['rect00000001'], props: { name: 'Encabezado' } });
    expect(session.history.canUndo).toBe(false);
  });

  it('eliminar quita la selección y se deshace en su lugar, con subárbol', () => {
    session.select(['group0000001']);
    session.execute(deleteNodes, undefined);
    expect(session.doc.has('star00000001')).toBe(false);
    expect(session.selection).toEqual([]);
    session.undo();
    expect(session.doc.childrenOf('frame0000001')).toEqual([
      'rect00000001',
      'text00000001',
      'group0000001',
    ]);
    expect(session.selection).toEqual(['group0000001']);
  });

  it('no se puede eliminar la última página', () => {
    session.execute(deleteNodes, { ids: ['page00000002'] });
    const before = file();
    expect(() => session.execute(deleteNodes, { ids: ['page00000001'] })).toThrow(ModelError);
    expect(jsonEqual(file(), before)).toBe(true);
  });

  it('eliminar la página actual cambia a otra', () => {
    session.setCurrentPage('page00000002');
    session.execute(deleteNodes, { ids: ['page00000002'] });
    expect(session.currentPage).toBe('page00000001');
  });

  it('desplazar respeta el espacio del padre aunque esté rotado', () => {
    session.execute(updateNodes, { ids: ['frame0000001'], props: { transform: rotation(0.7) } });
    const before = session.doc.worldBounds('star00000001');
    session.execute(translateNodes, { ids: ['star00000001'], dx: 10, dy: -5 });
    const after = session.doc.worldBounds('star00000001');
    expect(after?.x).toBeCloseTo((before?.x ?? 0) + 10);
    expect(after?.y).toBeCloseTo((before?.y ?? 0) - 5);
  });

  it('desplazar un grupo y uno de sus hijos mueve el hijo una sola vez', () => {
    const before = session.doc.worldBounds('star00000001');
    session.execute(translateNodes, { ids: ['group0000001', 'star00000001'], dx: 10, dy: 0 });
    expect(session.doc.worldBounds('star00000001')?.x).toBe((before?.x ?? 0) + 10);
  });

  it('mover a otro contenedor mantiene la posición visual', () => {
    const world = session.doc.worldTransform('star00000001');
    session.execute(moveNodes, { ids: ['star00000001'], parent: 'page00000001' });
    expect(session.doc.parentOf('star00000001')).toBe('page00000001');
    expect(matricesClose(session.doc.worldTransform('star00000001'), world)).toBe(true);
  });

  it('mover varios los deja juntos, en orden, debajo del ancla', () => {
    session.execute(moveNodes, {
      ids: ['poly00000001', 'rect00000001'],
      parent: 'frame0000001',
      index: 1,
    });
    // Sin los que se mueven quedan [text, group]; el índice 1 es "debajo de group".
    expect(session.doc.childrenOf('frame0000001')).toEqual([
      'text00000001',
      'rect00000001',
      'poly00000001',
      'group0000001',
    ]);
  });

  it('reordena hacia adelante, atrás, al frente y al fondo', () => {
    const order = () => session.doc.childrenOf('frame0000001');
    session.execute(reorderNodes, { ids: ['rect00000001'], direction: 'forward' });
    expect(order()).toEqual(['text00000001', 'rect00000001', 'group0000001']);
    session.execute(reorderNodes, { ids: ['rect00000001'], direction: 'front' });
    expect(order()).toEqual(['text00000001', 'group0000001', 'rect00000001']);
    session.execute(reorderNodes, { ids: ['rect00000001'], direction: 'backward' });
    expect(order()).toEqual(['text00000001', 'rect00000001', 'group0000001']);
    session.execute(reorderNodes, { ids: ['rect00000001'], direction: 'back' });
    expect(order()).toEqual(['rect00000001', 'text00000001', 'group0000001']);
  });

  it('duplicar copia el subárbol con ids nuevos, justo arriba, y selecciona las copias', () => {
    const [copy] = session.execute(duplicateNodes, { ids: ['group0000001'] });
    expect(copy).toBe('t1');
    expect(session.doc.childrenOf('frame0000001')).toEqual([
      'rect00000001',
      'text00000001',
      'group0000001',
      't1',
    ]);
    expect(session.doc.childrenOf('t1')).toEqual(['t2', 't3', 't4']);
    expect(session.doc.require('t3').name).toBe('Estrella');
    expect(session.selection).toEqual(['t1']);
  });

  it('agrupar y desagrupar no mueve nada visualmente', () => {
    const worlds = ['rect00000001', 'text00000001'].map((id) => session.doc.worldTransform(id));
    const groupId = session.execute(groupNodes, {
      ids: ['text00000001', 'rect00000001'],
      name: 'G',
    });
    expect(session.doc.childrenOf(groupId)).toEqual(['rect00000001', 'text00000001']);
    expect(session.doc.childrenOf('frame0000001')).toEqual([groupId, 'group0000001']);
    expect(session.doc.require(groupId)).toMatchObject({ type: 'group', name: 'G' });
    expect(session.doc.worldBounds(groupId)).toEqual(
      expect.objectContaining({ x: 100, y: 80, width: 360 }),
    );
    expect(matricesClose(session.doc.worldTransform('text00000001'), worlds[1] ?? IDENTITY)).toBe(
      true,
    );

    const released = session.execute(ungroupNodes, { ids: [groupId] });
    expect(released).toEqual(['rect00000001', 'text00000001']);
    expect(session.doc.has(groupId)).toBe(false);
    expect(session.doc.childrenOf('frame0000001')).toEqual([
      'rect00000001',
      'text00000001',
      'group0000001',
    ]);
    expect(matricesClose(session.doc.worldTransform('rect00000001'), worlds[0] ?? IDENTITY)).toBe(
      true,
    );
    expect(checkInvariants(session.doc)).toEqual([]);
  });

  it('agrupar exige el mismo contenedor', () => {
    expect(() => session.execute(groupNodes, { ids: ['star00000001', 'rect00000001'] })).toThrow(
      /mismo contenedor/,
    );
  });

  it('un grupo que se vacía se elimina solo', () => {
    session.execute(moveNodes, {
      ids: ['ellipse00001', 'star00000001', 'poly00000001'],
      parent: 'page00000001',
    });
    expect(session.doc.has('group0000001')).toBe(false);
    session.undo();
    expect(session.doc.childrenOf('group0000001')).toEqual([
      'ellipse00001',
      'star00000001',
      'poly00000001',
    ]);
    expect(checkInvariants(session.doc)).toEqual([]);
  });

  it('crear una página la muestra', () => {
    const page = session.execute(createPage, { name: 'Nueva' });
    expect(session.currentPage).toBe(page);
    expect(session.doc.pages().at(-1)).toBe(page);
    session.undo();
    expect(session.currentPage).toBe('page00000001');
  });
});

describe('deshacer y rehacer', () => {
  it('deshace y rehace en orden, restaurando la selección', () => {
    const original = file();
    session.select(['rect00000001']);
    session.execute(updateNodes, { props: { opacity: 0.5 } });
    const id = session.execute(createNode, rectangle());
    const afterAll = file();

    expect(session.undo()).toBe(true);
    expect(session.doc.has(id)).toBe(false);
    expect(session.selection).toEqual(['rect00000001']);
    expect(session.undo()).toBe(true);
    expect(jsonEqual(file(), original)).toBe(true);
    expect(session.undo()).toBe(false);

    expect(session.redo()).toBe(true);
    expect(session.redo()).toBe(true);
    expect(jsonEqual(file(), afterAll)).toBe(true);
    expect(session.selection).toEqual([id]);
    expect(session.redo()).toBe(false);
  });

  it('un cambio nuevo descarta lo que se podía rehacer', () => {
    session.execute(createNode, rectangle());
    session.undo();
    expect(session.history.canRedo).toBe(true);
    session.execute(createNode, rectangle());
    expect(session.history.canRedo).toBe(false);
  });

  it('fusiona cambios seguidos con la misma clave dentro de la ventana', () => {
    for (const opacity of [0.9, 0.8, 0.7]) {
      clock += 100;
      session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity }, mergeKey: 'op' });
    }
    clock += 5000;
    session.execute(updateNodes, {
      ids: ['rect00000001'],
      props: { opacity: 0.1 },
      mergeKey: 'op',
    });
    expect(session.history.undoCount).toBe(2);
    session.undo();
    expect(opacity('rect00000001')).toBe(0.7);
    session.undo();
    expect(opacity('rect00000001')).toBe(1);
    session.redo();
    expect(opacity('rect00000001')).toBe(0.7);
  });

  it('un alcance de fusión junta pasos sin clave (arrastrar un campo numérico)', () => {
    session.setMergeScope('arrastre');
    for (const opacity of [0.9, 0.8, 0.7]) {
      clock += 50;
      session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity } });
    }
    session.setMergeScope(undefined);
    clock += 50;
    session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.5 } });
    expect(session.history.undoCount).toBe(2);
    session.undo();
    expect(opacity('rect00000001')).toBe(0.7);
    session.undo();
    expect(opacity('rect00000001')).toBe(1);
  });

  it('los eventos indican el origen', () => {
    session.execute(createNode, rectangle());
    session.undo();
    session.redo();
    expect(events.map((event) => event.origin)).toEqual(['local', 'undo', 'redo']);
  });
});

describe('gestos', () => {
  it('cada paso rehace el comando desde el estado inicial y queda un solo deshacer', () => {
    const gesture = session.beginGesture(translateNodes);
    gesture.update({ ids: ['rect00000001'], dx: 5, dy: 0 });
    gesture.update({ ids: ['rect00000001'], dx: 15, dy: 0 });
    gesture.update({ ids: ['rect00000001'], dx: 30, dy: 10 });
    expect(session.doc.worldBounds('rect00000001')).toMatchObject({ x: 130, y: 90 });
    gesture.commit();

    expect(session.history.undoCount).toBe(1);
    expect(events.filter((event) => event.transient)).toHaveLength(3);
    expect(events.at(-1)).toMatchObject({ transient: false, patches: [] });
    session.undo();
    expect(session.doc.worldBounds('rect00000001')).toMatchObject({ x: 100, y: 80 });
  });

  it('cancelar deja el documento como estaba', () => {
    const before = file();
    const gesture = session.beginGesture(translateNodes);
    gesture.update({ ids: ['rect00000001'], dx: 50, dy: 50 });
    gesture.cancel();
    expect(jsonEqual(file(), before)).toBe(true);
    expect(session.history.canUndo).toBe(false);
  });

  it('no se pueden ejecutar comandos ni deshacer durante un gesto', () => {
    const gesture = session.beginGesture(translateNodes);
    expect(() => session.execute(createNode, rectangle())).toThrow(ModelError);
    expect(() => session.undo()).toThrow(ModelError);
    gesture.commit();
    expect(() => session.execute(createNode, rectangle())).not.toThrow();
  });

  it('un gesto que crea un nodo lo selecciona durante el arrastre', () => {
    const gesture = session.beginGesture(createNode);
    gesture.update(rectangle(0, 0, 5, 5));
    expect(session.selection).toEqual(['t1']);
    gesture.update(rectangle(0, 0, 50, 40));
    gesture.commit();
    expect(session.doc.childrenOf('page00000001').filter((id) => id.startsWith('t'))).toHaveLength(
      1,
    );
  });
});

describe('solo lectura', () => {
  it('los comandos, los gestos y deshacer no cambian el documento ni emiten nada', () => {
    session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.5 } });
    session.setReadOnly(true);
    expect(session.readOnly).toBe(true);
    const before = file();
    const count = events.length;

    session.execute(createNode, rectangle());
    session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.2 } });
    const gesture = session.beginGesture(translateNodes);
    gesture.update({ ids: ['rect00000001'], dx: 50, dy: 50 });
    gesture.commit();
    expect(session.undo()).toBe(false);

    expect(jsonEqual(file(), before)).toBe(true);
    expect(events.slice(count).every((event) => event.patches.length === 0)).toBe(true);
    expect(session.history.undoCount).toBe(1);
  });

  it('los cambios ajenos siguen entrando, y al salir se vuelve a editar', () => {
    session.setReadOnly(true);
    session.applyRemote([{ op: 'set', id: 'rect00000001', key: 'opacity', value: 0.3 }]);
    expect(opacity('rect00000001')).toBe(0.3);
    session.setReadOnly(false);
    session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.7 } });
    expect(opacity('rect00000001')).toBe(0.7);
  });
});

describe('selección', () => {
  it('normaliza: sin repetidos, sin nodos de otra página y sin hijo junto a su ancestro', () => {
    session.select(['star00000001', 'group0000001', 'star00000001', 'page00000002', 'inexistente']);
    expect(session.selection).toEqual(['group0000001']);
  });

  it('cambiar de página vacía la selección', () => {
    session.select(['rect00000001']);
    session.setCurrentPage('page00000002');
    expect(session.selection).toEqual([]);
    expect(() => session.setCurrentPage('rect00000001')).toThrow(ModelError);
  });

  it('seleccionar todo toma los hijos directos de la página', () => {
    session.selectAll();
    expect(session.selection).toEqual(['frame0000001', 'vector000001', 'line00000001']);
  });

  it('calcula la caja de la selección', () => {
    session.select(['rect00000001', 'vector000001']);
    const box = session.selectionBounds();
    expect(box && rectsClose(box, { x: 100, y: 80, width: 360, height: 320 })).toBe(true);
  });

  it('avisa los cambios de selección', () => {
    const seen: string[][] = [];
    session.onSelectionChange((ids) => seen.push([...ids]));
    session.select(['rect00000001']);
    session.select(['rect00000001']);
    session.clearSelection();
    expect(seen).toEqual([['rect00000001'], []]);
  });
});

describe('bordes de la sesión', () => {
  it('indica si hay un gesto en curso y rechaza pasos después de terminar', () => {
    const gesture = session.beginGesture(translateNodes);
    expect(session.gestureActive).toBe(true);
    expect(gesture.active).toBe(true);
    gesture.commit();
    expect(session.gestureActive).toBe(false);
    expect(() => gesture.update({ ids: ['rect00000001'], dx: 1, dy: 1 })).toThrow(ModelError);
    gesture.commit();
    gesture.cancel();
    expect(session.history.canUndo).toBe(false);
  });

  it('un cambio remoto inválido se rechaza completo, sin aplicar una parte', () => {
    const before = file();
    expect(() =>
      session.applyRemote([
        { op: 'set', id: 'rect00000001', key: 'opacity', value: 0.3 },
        { op: 'set', id: 'inexistente', key: 'opacity', value: 0.3 },
      ]),
    ).toThrow(ModelError);
    expect(jsonEqual(file(), before)).toBe(true);
  });

  it('después de cerrar la sesión ya no recibe cambios ni avisa', () => {
    const received: number[] = [];
    let remote: ((change: RemoteChange) => void) | undefined;
    const closed = Session.fromFile(exampleFile(), {
      backend: {
        pushLocal: () => {},
        subscribe: (onRemote) => {
          remote = onRemote;
          return () => {
            remote = undefined;
          };
        },
      },
    });
    closed.onChange((event) => received.push(event.version));
    closed.dispose();
    expect(remote).toBeUndefined();
    closed.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.4 } });
    expect(received).toEqual([]);
  });

  it('un gesto que falla a mitad revierte su paso y sigue disponible', () => {
    const gesture = session.beginGesture(translateNodes);
    gesture.update({ ids: ['rect00000001'], dx: 10, dy: 0 });
    expect(() => gesture.update({ ids: ['rect00000001'], dx: Number.NaN, dy: 0 })).toThrow(
      ModelError,
    );
    expect(session.doc.worldBounds('rect00000001')).toMatchObject({ x: 100 });
    gesture.update({ ids: ['rect00000001'], dx: 20, dy: 0 });
    gesture.commit();
    expect(session.doc.worldBounds('rect00000001')).toMatchObject({ x: 120 });
  });
});
