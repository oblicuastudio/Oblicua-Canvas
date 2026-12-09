/**
 * Benchmarks del render con un documento de 10.002 nodos (100 marcos × 99 formas).
 * Miden lo que corre en la CPU: armar y actualizar la escena, descartar por vista y
 * rasterizar por CPU. La línea base de fps en el navegador (WebGL) se mide aparte con
 * Playwright (`pnpm bench:fps`, ADR 0020). Se corren con `pnpm bench`.
 */
import { Session, sequentialIds, translateNodes } from '@oblicua-canvas/core';
import { makeSyntheticFile } from '@oblicua-canvas/core/testing';
import { describe, test } from 'vitest';
import { fitRect, visibleRect } from '../camera';
import { loadCanvasKit } from '../canvaskit/load';
import { CanvasKitRenderer } from '../canvaskit/renderer';
import { Scene } from '../scene/scene';

const file = makeSyntheticFile(10_000);
const VIEWPORT = { width: 1280, height: 800 };

function setup() {
  const session = Session.fromFile(file, { idGenerator: sequentialIds('b'), historyLimit: 10 });
  const scene = Scene.fromDocument(session.doc);
  session.onChange((event) => scene.apply(session.doc, event.patches));
  const page = session.currentPage;
  const shapes = [...session.doc.ids()]
    .filter((id) => session.doc.typeOf(id) === 'rectangle')
    .slice(0, 1000);
  return { session, scene, page, shapes };
}

describe('render de 10.000 nodos', () => {
  test('armar la escena y su índice', async ({ bench }) => {
    const { session } = setup();
    await bench('Scene.fromDocument', () => {
      Scene.fromDocument(session.doc);
    }).run();
  });

  test('actualizar la escena con 1.000 nodos desplazados', async ({ bench }) => {
    const { session, shapes } = setup();
    await bench('desplazar 1.000 nodos + Scene.apply', () => {
      session.execute(translateNodes, { ids: shapes, dx: 1, dy: 0 });
    }).run();
  });

  test('descartar por vista', async ({ bench }) => {
    const { scene, page } = setup();
    const content = scene.contentBounds(page);
    if (!content) throw new Error('El documento sintético no tiene contenido');
    const all = visibleRect(fitRect(content, VIEWPORT), VIEWPORT);
    const close = { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height };
    await bench.compare(
      bench('consulta con todo visible', () => {
        scene.query(page, all);
      }),
      bench('consulta al 100 % (unos 600 nodos)', () => {
        scene.query(page, close);
      }),
    );
  });

  test('rasterizar un cuadro por CPU (1280 × 800)', async ({ bench }) => {
    const ck = await loadCanvasKit();
    const { scene, page } = setup();
    const renderer = new CanvasKitRenderer(ck, scene);
    const content = scene.contentBounds(page) as NonNullable<ReturnType<Scene['contentBounds']>>;
    const camera = fitRect(content, VIEWPORT);
    const all = visibleRect(camera, VIEWPORT);
    // La primera vez arma los paths y pinturas de cada nodo; después salen de la caché.
    renderer.rasterize({ page, rect: all, scale: camera.zoom });
    await bench.compare(
      bench('10.000 nodos visibles', () => {
        renderer.rasterize({ page, rect: all, scale: camera.zoom });
      }),
      bench('al 100 % (unos 600 nodos visibles)', () => {
        renderer.rasterize({ page, rect: { x: 0, y: 0, ...VIEWPORT } });
      }),
    );
    renderer.dispose();
  });
});
