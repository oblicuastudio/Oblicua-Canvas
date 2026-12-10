/**
 * Modo contornos (H35, ADR 0051): el dibujante muestra cada capa como una línea fina, sin
 * relleno, y exportar sigue dibujando normal aunque el editor esté en contornos.
 */
import { createNode, Session, sequentialIds } from '@oblicua-canvas/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { SceneDrawer } from '../src/canvaskit/drawer';
import { type CanvasKit, loadCanvasKit, Scene } from '../src/index';

let ck: CanvasKit;

beforeAll(async () => {
  ck = await loadCanvasKit();
});

const RED = { type: 'solid', color: { r: 1, g: 0, b: 0, a: 1 } };
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const SIZE = 120;

/** Un rectángulo rojo de 100 × 100 en (10, 10) sobre una página negra. */
function scene() {
  const session = Session.create({ idGenerator: sequentialIds('v') });
  const id = session.execute(createNode, {
    type: 'rectangle',
    props: {
      transform: [1, 0, 0, 1, 10, 10],
      size: { width: 100, height: 100 },
      fills: [RED],
    } as never,
  });
  return { doc: session.doc, page: session.currentPage, id };
}

/** Dibuja con `draw` en una superficie negra por CPU y devuelve una función para leer píxeles. */
function paint(draw: (drawer: SceneDrawer, canvas: ReturnType<typeof surfaceCanvas>) => void) {
  const { doc } = scene();
  const drawer = new SceneDrawer(ck, Scene.fromDocument(doc));
  const surface = ck.MakeSurface(SIZE, SIZE);
  if (!surface) throw new Error('Sin superficie');
  try {
    const canvas = surfaceCanvas(surface);
    canvas.clear(ck.BLACK);
    draw(drawer, canvas);
    surface.flush();
    const image = surface.makeImageSnapshot();
    const pixels = image.readPixels(0, 0, {
      width: SIZE,
      height: SIZE,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul,
      colorSpace: ck.ColorSpace.SRGB,
    }) as Uint8Array;
    image.delete();
    return (x: number, y: number) =>
      Array.from(pixels.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3));
  } finally {
    drawer.dispose();
    surface.delete();
  }
}

function surfaceCanvas(surface: NonNullable<ReturnType<CanvasKit['MakeSurface']>>) {
  return surface.getCanvas();
}

const VIEW = { x: 0, y: 0, width: SIZE, height: SIZE };
const IDENTITY = [1, 0, 0, 1, 0, 0] as const;

describe('modo contornos', () => {
  it('normal, el rectángulo se pinta por dentro', () => {
    const { page } = scene();
    const at = paint((drawer, canvas) => drawer.drawPage(canvas, page, [...IDENTITY], VIEW));
    expect(at(60, 60)).toEqual([255, 0, 0]);
  });

  it('en contornos, solo queda la línea del borde, del color pedido', () => {
    const { page } = scene();
    const at = paint((drawer, canvas) =>
      drawer.drawPage(canvas, page, [...IDENTITY], VIEW, { outline: WHITE }),
    );
    // Adentro, el fondo; en el borde (x = 10), la línea blanca.
    expect(at(60, 60)).toEqual([0, 0, 0]);
    const edge = at(10, 60);
    expect(edge.every((channel) => channel > 100)).toBe(true);
    expect(edge[1]).toBeGreaterThan(100); // blanco, no el rojo del relleno
  });

  it('exportar después de dibujar en contornos dibuja normal', () => {
    const { page, id } = scene();
    const at = paint((drawer, canvas) => {
      drawer.drawPage(canvas, page, [...IDENTITY], VIEW, { outline: WHITE });
      canvas.clear(ck.BLACK);
      drawer.drawNodes(canvas, [id], [...IDENTITY]);
    });
    expect(at(60, 60)).toEqual([255, 0, 0]);
  });
});
