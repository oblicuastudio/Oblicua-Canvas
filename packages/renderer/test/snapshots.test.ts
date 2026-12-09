/**
 * Snapshots de render: cada caso se rasteriza por CPU con CanvasKit en Node y se compara
 * con su PNG de referencia (`__snapshots__/`). El WASM es el mismo en todos los sistemas,
 * así que el resultado es igual en Windows, macOS, Linux y CI.
 *
 * Para regenerar las referencias después de un cambio intencional:
 *   $env:OBLICUA_UPDATE_SNAPSHOTS = '1'; pnpm exec vitest run --project @oblicua-canvas/renderer
 * Si un caso falla, la diferencia queda en `__snapshots__/__diff__/` (ignorado por git).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DocumentStore,
  type Rect,
  Session,
  sequentialIds,
  updateNodes,
} from '@oblicua-canvas/core';
import { exampleFile, makeSyntheticFile } from '@oblicua-canvas/core/testing';
import pixelmatch from 'pixelmatch';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type CanvasKit,
  CanvasKitRenderer,
  canvasKitPathBoolean,
  decodeImage,
  encodePng,
  ImageLibrary,
  loadCanvasKit,
  outlineOf,
  type RasterImage,
  Scene,
  TextEngine,
} from '../src/index';
import { CASES, IMAGE_KEY, imagesCase } from './cases';
import { testFontLibrary } from './fonts';

const DIR = join(import.meta.dirname, '__snapshots__');
const DIFF_DIR = join(DIR, '__diff__');
const UPDATE = process.env.OBLICUA_UPDATE_SNAPSHOTS === '1';
const CI = Boolean(process.env.CI);
/** Fracción de píxeles que puede diferir (pixelmatch ya ignora el antialiasing). */
const TOLERANCE = 0.001;

let ck: CanvasKit;
let text: TextEngine;

beforeAll(async () => {
  ck = await loadCanvasKit();
  text = new TextEngine(ck, testFontLibrary());
});

function render(
  doc: DocumentStore,
  rect: Rect,
  scale = 1,
  page = doc.pages()[0] as string,
  images?: ImageLibrary,
) {
  const scene = Scene.fromDocument(doc, { text, pathOps: canvasKitPathBoolean(ck) });
  const renderer = new CanvasKitRenderer(ck, scene, {
    text,
    ...(images ? { images } : {}),
  });
  try {
    return renderer.rasterize({ page, rect, scale });
  } finally {
    renderer.dispose();
  }
}

function expectSnapshot(name: string, image: RasterImage): void {
  const file = join(DIR, `${name}.png`);
  if (UPDATE || (!existsSync(file) && !CI)) {
    writeFileSync(file, encodePng(ck, image));
    return;
  }
  if (!existsSync(file)) {
    throw new Error(`Falta el snapshot ${name}.png: generalo con OBLICUA_UPDATE_SNAPSHOTS=1`);
  }
  const expected = decodeImage(ck, readFileSync(file));
  expect({ width: image.width, height: image.height }).toEqual({
    width: expected.width,
    height: expected.height,
  });
  const diff = new Uint8Array(image.pixels.length);
  const mismatched = pixelmatch(image.pixels, expected.pixels, diff, image.width, image.height, {
    threshold: 0.1,
  });
  const allowed = Math.ceil(image.width * image.height * TOLERANCE);
  if (mismatched > allowed) {
    mkdirSync(DIFF_DIR, { recursive: true });
    writeFileSync(join(DIFF_DIR, `${name}.actual.png`), encodePng(ck, image));
    writeFileSync(
      join(DIFF_DIR, `${name}.diff.png`),
      encodePng(ck, { width: image.width, height: image.height, pixels: diff }),
    );
  }
  expect(
    mismatched,
    `${name}: ${mismatched} píxeles distintos (se permiten ${allowed})`,
  ).toBeLessThanOrEqual(allowed);
}

/** Recorte de una imagen (para comparar una vista parcial con la imagen completa). */
function crop(
  image: RasterImage,
  x: number,
  y: number,
  width: number,
  height: number,
): RasterImage {
  const pixels = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const start = ((y + row) * image.width + x) * 4;
    pixels.set(image.pixels.subarray(start, start + width * 4), row * width * 4);
  }
  return { width, height, pixels };
}

describe('snapshots de render', () => {
  for (const testCase of CASES) {
    it(`${testCase.name}: ${testCase.description}`, () => {
      const doc = DocumentStore.fromFile(testCase.file);
      expectSnapshot(testCase.name, render(doc, testCase.rect, testCase.scale));
    });
  }

  it('ejemplo: el documento de ejemplo del formato', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    expectSnapshot('ejemplo', render(doc, { x: 60, y: 40, width: 480, height: 400 }));
  });
});

describe('imágenes', () => {
  /** Imagen de prueba de 40 × 20: mitad roja, mitad azul, con un cuadrado blanco arriba a la izquierda. */
  function testImage(): Uint8Array {
    const width = 40;
    const height = 20;
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const white = x < 6 && y < 6;
        const left = x < width / 2;
        pixels.set(
          white ? [255, 255, 255, 255] : left ? [230, 30, 70, 255] : [60, 100, 255, 255],
          i,
        );
      }
    }
    return encodePng(ck, { width, height, pixels });
  }

  it('imagenes: rellenar, ajustar, recortar, mosaico y ajustes de color', () => {
    const images = new ImageLibrary(ck);
    expect(images.add(IMAGE_KEY, testImage())).toBe(true);
    expect(images.sizeOf(IMAGE_KEY)).toEqual({ width: 40, height: 20 });
    const testCase = imagesCase();
    const doc = DocumentStore.fromFile(testCase.file);
    expectSnapshot('imagenes', render(doc, testCase.rect, 1, undefined, images));
    images.dispose();
  });

  it('sin la imagen cargada se dibuja un lugar vacío, no falla', () => {
    const testCase = imagesCase();
    const doc = DocumentStore.fromFile(testCase.file);
    const image = render(doc, testCase.rect);
    expect(image.width).toBe(testCase.rect.width);
  });

  it('una imagen rota no se agrega', () => {
    const images = new ImageLibrary(ck);
    expect(images.add('b'.repeat(64), new Uint8Array([1, 2, 3]))).toBe(false);
    expect(images.hasFailed('b'.repeat(64))).toBe(true);
  });
});

describe('descarte por vista', () => {
  it('dibujar una parte da los mismos píxeles que recortar el dibujo completo', () => {
    for (const doc of [
      DocumentStore.fromFile(exampleFile()),
      DocumentStore.fromFile(makeSyntheticFile(2_000)),
    ]) {
      const full = render(doc, { x: 0, y: 0, width: 600, height: 600 });
      const part = render(doc, { x: 230, y: 170, width: 200, height: 150 });
      const expected = crop(full, 230, 170, 200, 150);
      expect(pixelmatch(part.pixels, expected.pixels, null, 200, 150, { threshold: 0 })).toBe(0);
    }
  });
});

describe('renderer', () => {
  it('después de un cambio redibuja solo lo que cambió y libera lo borrado', () => {
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('r') });
    const scene = Scene.fromDocument(session.doc);
    const renderer = new CanvasKitRenderer(ck, scene);
    session.onChange((event) => renderer.update(scene.apply(session.doc, event.patches)));
    const page = session.currentPage;
    const rect = { x: 60, y: 40, width: 480, height: 400 };

    const before = renderer.rasterize({ page, rect });
    session.execute(updateNodes, { ids: ['ellipse00001'], props: { opacity: 0 } });
    const hidden = renderer.rasterize({ page, rect });
    session.undo();
    const restored = renderer.rasterize({ page, rect });

    expect(pixelmatch(before.pixels, hidden.pixels, null, rect.width, rect.height)).toBeGreaterThan(
      0,
    );
    expect(pixelmatch(before.pixels, restored.pixels, null, rect.width, rect.height)).toBe(0);
    renderer.dispose();
  });

  it('sin fondo, lo que no se dibuja queda transparente', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const renderer = new CanvasKitRenderer(ck, Scene.fromDocument(doc));
    const image = renderer.rasterize({
      page: doc.pages()[0] as string,
      rect: { x: 0, y: 0, width: 10, height: 10 },
      background: false,
    });
    expect([...image.pixels.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
    renderer.dispose();
  });

  it('el contorno de la selección sigue la transformación y tolera nodos borrados', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    expect(outlineOf(doc, 'rect00000001')).toEqual([
      { x: 100, y: 80 },
      { x: 460, y: 80 },
      { x: 460, y: 152 },
      { x: 100, y: 152 },
    ]);
    const line = outlineOf(doc, 'line00000001');
    expect(line?.[1]?.x).toBeCloseTo(400 + 120 * Math.SQRT1_2);
    expect(line?.[1]?.y).toBeCloseTo(360 + 120 * Math.SQRT1_2);
    expect(outlineOf(doc, 'group0000001')?.[0]).toEqual({ x: 124, y: 200 });
    expect(outlineOf(doc, 'no-existe')).toBeUndefined();
    expect(outlineOf(doc, doc.rootId)).toBeUndefined();
  });

  it('una página que no existe se rasteriza vacía', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const image = render(doc, { x: 0, y: 0, width: 4, height: 4 }, 1, 'no-existe');
    expect(image.pixels.every((value) => value === 0)).toBe(true);
  });

  it('en Node, sin lienzo, no tiene backend y frame() no dibuja', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const renderer = new CanvasKitRenderer(ck, Scene.fromDocument(doc), {
      requestFrame: () => {
        throw new Error('No debería pedir cuadros sin lienzo');
      },
    });
    renderer.setPage(doc.pages()[0] as string);
    renderer.setCamera({ x: 10, y: 10, zoom: 2 });
    expect(renderer.backend).toBeUndefined();
    expect(renderer.frame()).toBeUndefined();
    renderer.dispose();
  });
});
