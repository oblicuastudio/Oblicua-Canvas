import {
  createNode,
  type DocumentStore,
  deleteNodes,
  type NodeId,
  type Rect,
  rectsClose,
  Session,
  sequentialIds,
  updateNodes,
} from '@oblicua-canvas/core';
import {
  exampleFile,
  intentArbitrary,
  makeSyntheticFile,
  performIntent,
} from '@oblicua-canvas/core/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Scene } from './scene';

const EVERYTHING: Rect = { x: -1e7, y: -1e7, width: 2e7, height: 2e7 };

/** Estado comparable de la escena: items, páginas y lo que devuelve cada índice. */
function snapshot(scene: Scene) {
  const items = [...scene.ids()].sort().map((id) => scene.get(id));
  const pages = scene.pages().map((id) => ({
    page: scene.page(id),
    indexed: scene.query(id, EVERYTHING).sort(),
  }));
  return { items, pages };
}

/** Escena que sigue a la sesión aplicando cada cambio, como hará el editor. */
function follow(session: Session) {
  const scene = Scene.fromDocument(session.doc);
  session.onChange((event) => scene.apply(session.doc, event.patches));
  return scene;
}

function sessionWithExample() {
  return Session.fromFile(exampleFile(), { idGenerator: sequentialIds('t') });
}

describe('armado de la escena', () => {
  it('lo que un marco recorta no cuenta en la caja visible (Ver todo)', () => {
    const session = Session.create({ idGenerator: sequentialIds('v') });
    const scene = follow(session);
    const page = session.currentPage;
    const frame = session.execute(createNode, {
      type: 'frame',
      props: {
        transform: [1, 0, 0, 1, 0, 0],
        size: { width: 100, height: 100 },
        clipsContent: true,
      },
    });
    session.execute(createNode, {
      type: 'rectangle',
      parent: frame,
      props: { transform: [1, 0, 0, 1, 50, 50], size: { width: 5000, height: 5000 } },
    });
    expect(scene.contentBounds(page)?.width).toBeGreaterThan(1000);
    expect(scene.visibleBounds(page)).toEqual({ x: 0, y: 0, width: 100, height: 100 });

    session.execute(updateNodes, { ids: [frame], props: { clipsContent: false } });
    expect(scene.visibleBounds(page)).toEqual({ x: 0, y: 0, width: 5050, height: 5050 });
    session.execute(updateNodes, { ids: [frame], props: { visible: false } });
    expect(scene.visibleBounds(page)).toBeUndefined();
  });

  it('tiene un item por nodo de escena y las páginas en orden', () => {
    const session = sessionWithExample();
    const scene = Scene.fromDocument(session.doc);
    const sceneNodes = [...session.doc.ids()].filter(
      (id) => id !== session.doc.rootId && session.doc.parentOf(id) !== session.doc.rootId,
    );
    expect(scene.size).toBe(sceneNodes.length);
    expect(scene.pages()).toEqual(['page00000001', 'page00000002']);
    expect(scene.page('page00000001')?.children).toEqual([
      'frame0000001',
      'vector000001',
      'line00000001',
    ]);
    expect(scene.page('page00000002')?.background.a).toBe(1);
  });

  it('los items guardan la transformación local y la caja en la página', () => {
    const scene = Scene.fromDocument(sessionWithExample().doc);
    const header = scene.get('rect00000001');
    expect(header?.parent).toBe('frame0000001');
    expect(header?.geometry).toEqual({
      kind: 'rect',
      width: 360,
      height: 72,
      radii: [16, 16, 0, 0],
    });
    expect(header?.bounds).toEqual({ x: 100, y: 80, width: 360, height: 72 });
    // El grupo no dibuja nada propio: no tiene caja ni entra en el índice.
    expect(scene.get('group0000001')?.bounds).toBeUndefined();
    expect(scene.query('page00000001', EVERYTHING)).not.toContain('group0000001');
  });

  it('la caja incluye el trazo según su alineación', () => {
    const scene = Scene.fromDocument(sessionWithExample().doc);
    // Hexágono con trazo de 2 hacia adentro: la caja es la de la forma.
    expect(scene.get('poly00000001')?.bounds).toEqual({ x: 252, y: 200, width: 48, height: 48 });
    // Onda con trazo centrado de 3, curvas y puntas de inglete (límite 4).
    const wave = scene.get('vector000001')?.bounds as Rect;
    expect(wave.x).toBeCloseTo(100 - 6);
    expect(wave.y).toBeCloseTo(360 - 20 - 6);
  });

  it('el texto lleva su contenido y estilo, y se toma por su caja', () => {
    const scene = Scene.fromDocument(sessionWithExample().doc);
    const title = scene.get('text00000001');
    expect(title?.geometry?.kind).toBe('rect');
    expect(title?.stroke).toBeUndefined();
    expect(title?.fills[0]?.opacity).toBe(1);
    expect(title?.text?.spans[0]?.text.length).toBeGreaterThan(0);
    expect(title?.text?.spans[0]?.style.fontFamily).toBeTruthy();
  });

  it('la línea no tiene relleno y su trazo es centrado y con guiones pares', () => {
    const scene = Scene.fromDocument(sessionWithExample().doc);
    const line = scene.get('line00000001');
    expect(line?.fills).toEqual([]);
    expect(line?.stroke?.align).toBe('center');
    expect(line?.stroke?.dashes).toEqual([6, 4]);
  });

  it('ubica los gradientes en el espacio local y omite pinturas ocultas', () => {
    const session = Session.create({ idGenerator: sequentialIds('g') });
    const id = session.execute(createNode, {
      type: 'rectangle',
      props: {
        size: { width: 200, height: 100 },
        fills: [
          {
            type: 'radial-gradient',
            stops: [
              { position: 0, color: { r: 1, g: 0, b: 0 } },
              { position: 1, color: { r: 0, g: 0, b: 1 } },
            ],
            opacity: 0.5,
          },
          { type: 'solid', color: { r: 0, g: 1, b: 0 }, visible: false },
          { type: 'solid', color: { r: 0, g: 1, b: 0 }, opacity: 0 },
        ],
        strokes: [{ type: 'solid', color: { r: 0, g: 0, b: 0 } }],
        strokeWeight: 0,
        strokeDashes: [3],
      },
    });
    const item = Scene.fromDocument(session.doc).get(id);
    expect(item?.fills).toHaveLength(1);
    expect(item?.fills[0]).toMatchObject({ kind: 'radial', matrix: [200, 0, 0, 100, 0, 0] });
    expect(item?.stroke).toBeUndefined();

    session.execute(updateNodes, { ids: [id], props: { strokeWeight: 2 } });
    const stroked = Scene.fromDocument(session.doc).get(id);
    expect(stroked?.stroke?.dashes).toEqual([3, 3]);
  });

  it('una lista de guiones sin largo es un trazo continuo', () => {
    const session = Session.create({ idGenerator: sequentialIds('d') });
    const id = session.execute(createNode, {
      type: 'ellipse',
      props: {
        size: { width: 10, height: 10 },
        strokes: [{ type: 'solid', color: { r: 0, g: 0, b: 0 } }],
        strokeDashes: [0, 0],
      },
    });
    expect(Scene.fromDocument(session.doc).get(id)?.stroke?.dashes).toEqual([]);
  });
});

describe('actualización incremental', () => {
  it('crear, cambiar y borrar actualizan items, páginas e índice', () => {
    const session = Session.create({ idGenerator: sequentialIds('i') });
    const scene = follow(session);
    const page = session.currentPage;

    const id = session.execute(createNode, {
      type: 'rectangle',
      props: { transform: [1, 0, 0, 1, 10, 20], size: { width: 30, height: 40 } },
    });
    expect(scene.get(id)?.bounds).toEqual({ x: 10, y: 20, width: 30, height: 40 });
    expect(scene.page(page)?.children).toEqual([id]);
    expect(scene.query(page, { x: 0, y: 0, width: 15, height: 25 })).toEqual([id]);
    expect(scene.contentBounds(page)).toEqual({ x: 10, y: 20, width: 30, height: 40 });

    session.execute(updateNodes, { ids: [id], props: { transform: [1, 0, 0, 1, 500, 500] } });
    expect(scene.query(page, { x: 0, y: 0, width: 15, height: 25 })).toEqual([]);
    expect(scene.query(page, { x: 510, y: 510, width: 1, height: 1 })).toEqual([id]);

    session.execute(deleteNodes, { ids: [id] });
    expect(scene.get(id)).toBeUndefined();
    expect(scene.page(page)?.children).toEqual([]);
    expect(scene.contentBounds(page)).toBeUndefined();
  });

  it('informa qué cambió', () => {
    const session = Session.create({ idGenerator: sequentialIds('c') });
    const scene = Scene.fromDocument(session.doc);
    let last: ReturnType<Scene['apply']> | undefined;
    session.onChange((event) => {
      last = scene.apply(session.doc, event.patches);
    });
    const id = session.execute(createNode, {
      type: 'ellipse',
      props: { size: { width: 5, height: 5 } },
    });
    expect([...(last?.updated ?? [])]).toEqual([id]);
    expect(last?.pages).toBe(true);

    session.execute(updateNodes, { ids: [id], props: { opacity: 0.5 } });
    expect([...(last?.updated ?? [])]).toEqual([id]);
    expect(last?.pages).toBe(false);

    session.undo();
    session.undo();
    expect([...(last?.removed ?? [])]).toEqual([id]);
  });

  it('mover un marco recalcula las cajas de todo su contenido', () => {
    const session = sessionWithExample();
    const scene = follow(session);
    session.execute(updateNodes, {
      ids: ['frame0000001'],
      props: { transform: [1, 0, 0, 1, 1100, 1080] },
    });
    expect(scene.get('ellipse00001')?.bounds).toEqual({ x: 1124, y: 1200, width: 48, height: 48 });
    expect(scene.query('page00000001', { x: 124, y: 200, width: 1, height: 1 })).toEqual([]);
  });

  it('después de cualquier secuencia de ediciones es igual a armarla de cero', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            {
              weight: 8,
              arbitrary: intentArbitrary.map((intent) => ({ kind: 'do' as const, intent })),
            },
            { weight: 1, arbitrary: fc.constant({ kind: 'undo' as const }) },
            { weight: 1, arbitrary: fc.constant({ kind: 'redo' as const }) },
          ),
          { maxLength: 30 },
        ),
        (steps) => {
          const session = sessionWithExample();
          const scene = follow(session);
          for (const step of steps) {
            if (step.kind === 'do') performIntent(session, step.intent);
            else if (step.kind === 'undo') session.undo();
            else session.redo();
          }
          expect(snapshot(scene)).toEqual(snapshot(Scene.fromDocument(session.doc)));
        },
      ),
      { numRuns: 150 },
    );
  });

  it('también con los pasos de un gesto, que se rehacen en cada actualización', () => {
    const session = sessionWithExample();
    const scene = follow(session);
    const gesture = session.beginGesture(updateNodes);
    for (const x of [10, 50, 90]) {
      gesture.update({ ids: ['group0000001'], props: { transform: [1, 0, 0, 1, x, 120] } });
    }
    gesture.cancel();
    expect(snapshot(scene)).toEqual(snapshot(Scene.fromDocument(session.doc)));
  });
});

describe('documento grande', () => {
  it('arma la escena de 10.000 nodos y descarta por vista', () => {
    const doc: DocumentStore = Session.fromFile(makeSyntheticFile(10_000)).doc;
    const scene = Scene.fromDocument(doc);
    const page = scene.pages()[0] as NodeId;
    expect(scene.size).toBe(doc.size - 2);
    // Arriba a la izquierda solo se ve el primer marco (400 × 400).
    const visible = scene.query(page, { x: 0, y: 0, width: 400, height: 400 });
    expect(visible.length).toBe(100);
    const content = scene.contentBounds(page) as Rect;
    expect(rectsClose(content, { x: 0, y: 0, width: 4400 - 40, height: 4400 - 40 })).toBe(true);
  });
});
