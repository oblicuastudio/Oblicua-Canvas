import { createNode, type NodeId, Session, sequentialIds, updateNodes } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { describe, expect, it } from 'vitest';
import { hitTest } from './hit';
import { Scene } from './scene';

const PAGE = 'page00000001';

function example() {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('h') });
  const scene = Scene.fromDocument(session.doc);
  session.onChange((event) => scene.apply(session.doc, event.patches));
  return { session, scene };
}

describe('hit-testing', () => {
  it('devuelve lo que está bajo el punto, de arriba hacia abajo', () => {
    const { scene } = example();
    expect(hitTest(scene, PAGE, { x: 400, y: 100 })).toEqual(['rect00000001', 'frame0000001']);
    expect(hitTest(scene, PAGE, { x: 150, y: 110 })).toEqual([
      'text00000001',
      'rect00000001',
      'frame0000001',
    ]);
    expect(hitTest(scene, PAGE, { x: 50, y: 50 })).toEqual([]);
  });

  it('los grupos no se tocan solos: se llega por sus hijos', () => {
    const { scene } = example();
    expect(hitTest(scene, PAGE, { x: 148, y: 224 })).toEqual(['ellipse00001', 'frame0000001']);
    // Dentro de la caja de la elipse pero fuera del círculo.
    expect(hitTest(scene, PAGE, { x: 126, y: 202 })).toEqual(['frame0000001']);
  });

  it('una forma sin relleno se toca solo por su trazo', () => {
    const { scene } = example();
    // Hexágono con trazo de 2 hacia adentro y sin relleno.
    expect(hitTest(scene, PAGE, { x: 276, y: 224 })).toEqual(['frame0000001']);
    expect(hitTest(scene, PAGE, { x: 276, y: 201 })).toEqual(['poly00000001', 'frame0000001']);
  });

  it('respeta las esquinas redondeadas de los marcos', () => {
    const { scene } = example();
    expect(hitTest(scene, PAGE, { x: 101, y: 81 })).toEqual([]);
    expect(hitTest(scene, PAGE, { x: 120, y: 300 })).toEqual(['frame0000001']);
  });

  it('las líneas y los trazos finos se toman con tolerancia', () => {
    const { scene } = example();
    // Línea a 45° desde (400, 360), 120 de largo y trazo de 1.
    const along = { x: 400 + 60 * Math.SQRT1_2, y: 360 + 60 * Math.SQRT1_2 };
    const beside = { x: along.x + 3 * Math.SQRT1_2, y: along.y - 3 * Math.SQRT1_2 };
    expect(hitTest(scene, PAGE, along)).toEqual(['line00000001']);
    expect(hitTest(scene, PAGE, beside)).toEqual([]);
    expect(hitTest(scene, PAGE, beside, 4)).toEqual(['line00000001']);
    // La onda: trazo abierto de 3, sin regiones.
    expect(hitTest(scene, PAGE, { x: 100, y: 380 })).toEqual(['vector000001']);
    expect(hitTest(scene, PAGE, { x: 150, y: 380 })).toEqual([]);
  });

  it('lo oculto o bloqueado (también por un ancestro) no se toca', () => {
    const { session, scene } = example();
    session.execute(updateNodes, { ids: ['group0000001'], props: { locked: true } });
    expect(hitTest(scene, PAGE, { x: 148, y: 224 })).toEqual(['frame0000001']);
    session.execute(updateNodes, { ids: ['frame0000001'], props: { visible: false } });
    expect(hitTest(scene, PAGE, { x: 400, y: 100 })).toEqual([]);
  });

  it('un marco que recorta oculta a sus hijos fuera de su forma; uno que no, no', () => {
    const session = Session.create({ idGenerator: sequentialIds('c') });
    const scene = Scene.fromDocument(session.doc);
    session.onChange((event) => scene.apply(session.doc, event.patches));
    const page = session.currentPage;
    const frame = session.execute(createNode, {
      type: 'frame',
      props: { size: { width: 100, height: 100 } },
    });
    const child = session.execute(createNode, {
      type: 'rectangle',
      parent: frame,
      props: {
        transform: [1, 0, 0, 1, 80, 80],
        size: { width: 50, height: 50 },
        fills: [{ type: 'solid', color: { r: 0, g: 0, b: 0 } }],
      },
    });
    expect(hitTest(scene, page, { x: 90, y: 90 })).toEqual([child, frame]);
    expect(hitTest(scene, page, { x: 120, y: 120 })).toEqual([]);
    session.execute(updateNodes, { ids: [frame], props: { clipsContent: false } });
    expect(hitTest(scene, page, { x: 120, y: 120 })).toEqual([child]);
  });

  it('sigue la rotación y la escala del nodo', () => {
    const session = Session.create({ idGenerator: sequentialIds('r') });
    const scene = Scene.fromDocument(session.doc);
    const angle = Math.PI / 4;
    const id: NodeId = session.execute(createNode, {
      type: 'rectangle',
      props: {
        // 100 × 10 rotado 45° alrededor del origen y escalado ×2.
        transform: [
          2 * Math.cos(angle),
          2 * Math.sin(angle),
          -2 * Math.sin(angle),
          2 * Math.cos(angle),
          0,
          0,
        ],
        size: { width: 100, height: 10 },
        fills: [{ type: 'solid', color: { r: 0, g: 0, b: 0 } }],
      },
    });
    scene.apply(session.doc, []);
    const fresh = Scene.fromDocument(session.doc);
    const page = session.currentPage;
    expect(hitTest(fresh, page, { x: 100, y: 110 })).toEqual([id]);
    expect(hitTest(fresh, page, { x: 100, y: 0 })).toEqual([]);
  });
});

describe('máscaras y operaciones booleanas', () => {
  /** Página vacía con dos rectángulos de 100 × 100 en (1000, 0) y uno de 20 × 20 encima. */
  function masked() {
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('m') });
    const scene = Scene.fromDocument(session.doc);
    session.onChange((event) => scene.apply(session.doc, event.patches));
    const make = (x: number, size: number) =>
      session.execute(createNode, {
        type: 'rectangle',
        parent: PAGE,
        props: {
          transform: [1, 0, 0, 1, x, 0],
          size: { width: size, height: size },
          fills: [{ type: 'solid', color: { r: 1, g: 0, b: 0, a: 1 } }],
        },
      });
    const mask = make(1000, 20);
    const content = make(1000, 100);
    return { session, scene, mask, content };
  }

  it('lo enmascarado se toca solo dentro de la máscara, y la máscara no se toca', () => {
    const { session, scene, mask, content } = masked();
    expect(hitTest(scene, PAGE, { x: 1050, y: 50 })).toEqual([content]);
    session.execute(updateNodes, { ids: [mask], props: { isMask: true } });
    expect(hitTest(scene, PAGE, { x: 1050, y: 50 })).toEqual([]);
    expect(hitTest(scene, PAGE, { x: 1010, y: 10 })).toEqual([content]);
  });

  it('los hijos de una booleana solo se tocan donde se ve el resultado', async () => {
    const { session, scene, mask, content } = masked();
    const { booleanNodes } = await import('@oblicua-canvas/core');
    const id = session.execute(booleanNodes, {
      ids: [mask, content],
      operation: 'subtract',
      name: 'Resta',
    });
    // Sin PathOps la escena aproxima con la unión: el punto del agujero cae en el resultado.
    expect(scene.get(id)?.type).toBe('boolean');
    expect(hitTest(scene, PAGE, { x: 1050, y: 50 })).toEqual([content, id]);
    expect(hitTest(scene, PAGE, { x: 1200, y: 50 })).toEqual([]);
  });
});
