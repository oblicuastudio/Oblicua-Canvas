/**
 * Exportación: el PNG es el mismo render que la pantalla y el SVG es válido y semántico.
 */
import { DocumentStore } from '@oblik/core';
import { exampleFile } from '@oblik/core/testing';
import {
  type CanvasKit,
  CanvasKitRenderer,
  decodeImage,
  loadCanvasKit,
  Scene,
  TextEngine,
} from '@oblik/renderer';
import pixelmatch from 'pixelmatch';
import { beforeAll, describe, expect, it } from 'vitest';
import { testFontLibrary } from '../../renderer/test/fonts';
import { exportFileName, exportPng, exportSvg, subtreeBounds } from '../src/index';

let ck: CanvasKit;
let text: TextEngine;

beforeAll(async () => {
  ck = await loadCanvasKit();
  text = new TextEngine(ck, testFontLibrary());
});

function setup() {
  const doc = DocumentStore.fromFile(exampleFile());
  const scene = Scene.fromDocument(doc, { text });
  const renderer = new CanvasKitRenderer(ck, scene, { text });
  return { doc, scene, renderer };
}

describe('PNG', () => {
  it('es lo mismo que se ve en pantalla, recortado a la capa', () => {
    const { doc, scene, renderer } = setup();
    const id = 'frame0000001';
    const bounds = subtreeBounds(scene, id);
    if (!bounds) throw new Error('sin caja');
    const png = exportPng(ck, renderer, [id], 1);
    if (!png) throw new Error('sin PNG');
    const image = decodeImage(ck, png);
    expect({ width: image.width, height: image.height }).toEqual({
      width: Math.ceil(bounds.x + bounds.width) - Math.floor(bounds.x),
      height: Math.ceil(bounds.y + bounds.height) - Math.floor(bounds.y),
    });
    // El marco no tiene nada encima: la página rasterizada en ese recuadro es igual.
    const page = renderer.rasterize({
      page: doc.pages()[0] as string,
      rect: {
        x: Math.floor(bounds.x),
        y: Math.floor(bounds.y),
        width: image.width,
        height: image.height,
      },
      background: false,
    });
    const diff = pixelmatch(image.pixels, page.pixels, null, image.width, image.height, {
      threshold: 0.1,
    });
    expect(diff).toBeLessThanOrEqual(Math.ceil(image.width * image.height * 0.001));
    renderer.dispose();
  });

  it('a 2× tiene el doble de píxeles; sin nada para dibujar no hay archivo', () => {
    const { renderer } = setup();
    const one = decodeImage(ck, exportPng(ck, renderer, ['star00000001'], 1) as Uint8Array);
    const two = decodeImage(ck, exportPng(ck, renderer, ['star00000001'], 2) as Uint8Array);
    expect(two.width).toBe(one.width * 2);
    expect(exportPng(ck, renderer, ['no-existe'], 1)).toBeUndefined();
    renderer.dispose();
  });
});

describe('SVG', () => {
  const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

  it('es XML válido, con formas semánticas, nombres y gradientes', () => {
    const { doc, scene } = setup();
    const svg = exportSvg(scene, ['frame0000001'], {
      text,
      nameOf: (id) => doc.get(id)?.name,
    });
    const xml = parse(svg);
    expect(xml.getElementsByTagName('parsererror')).toHaveLength(0);
    const root = xml.documentElement;
    expect(root.tagName).toBe('svg');
    expect(root.getAttribute('viewBox')).toBeTruthy();
    // El marco y sus hijos son grupos con el nombre de cada capa.
    expect(xml.getElementById('Tarjeta')).not.toBeNull();
    expect(svg).toContain('<rect');
    expect(svg).toContain('<ellipse');
    expect(svg).toContain('<linearGradient');
    expect(svg).toContain('clip-path="url(#recorte-');
    // El texto va como texto, no como curvas.
    expect(xml.getElementsByTagName('text').length).toBeGreaterThan(0);
    expect(svg).toContain('font-family="Manrope"');
  });

  it('sin motor de texto, una línea por salto; caracteres especiales escapados', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const scene = Scene.fromDocument(doc);
    const svg = exportSvg(scene, ['text00000001']);
    expect(parse(svg).getElementsByTagName('parsererror')).toHaveLength(0);
    expect(svg).toContain('<tspan x="0"');
  });

  it('nombres de archivo como Figma', () => {
    expect(exportFileName('Botón', { format: 'png', scale: 2, suffix: '' })).toBe('Botón@2x.png');
    expect(exportFileName('a/b', { format: 'svg', scale: 1, suffix: '-oscuro' })).toBe(
      'a-b-oscuro.svg',
    );
    expect(exportFileName('  ', { format: 'png', scale: 1, suffix: '' })).toBe('Capa.png');
  });
});
