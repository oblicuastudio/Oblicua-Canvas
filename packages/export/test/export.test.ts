/**
 * Exportación: el PNG es el mismo render que la pantalla y el SVG es válido y semántico.
 */
import { DocumentStore } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';
import {
  type CanvasKit,
  CanvasKitRenderer,
  decodeImage,
  loadCanvasKit,
  Scene,
  TextEngine,
} from '@oblicua-canvas/renderer';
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

  it('imágenes como patrones incrustados y efectos como filtros', () => {
    const key = 'd'.repeat(64);
    const file = OblicuaFile.parse({
      formatVersion: FORMAT_VERSION,
      document: {
        id: 'doc',
        type: 'document',
        children: [
          {
            id: 'page',
            type: 'page',
            children: [
              {
                id: 'foto',
                type: 'rectangle',
                name: 'Foto',
                size: { width: 100, height: 50 },
                fills: [
                  {
                    type: 'image',
                    asset: key,
                    imageSize: { width: 20, height: 10 },
                    filters: { saturation: -1 },
                  },
                ],
                effects: [
                  { type: 'drop-shadow', offset: { x: 0, y: 4 }, radius: 8, spread: 2 },
                  { type: 'inner-shadow' },
                  { type: 'layer-blur', radius: 2 },
                  { type: 'background-blur' },
                ],
              },
            ],
          },
        ],
      },
    });
    const scene = Scene.fromDocument(DocumentStore.fromFile(file));
    const svg = exportSvg(scene, ['foto'], {
      assetOf: (asked) => (asked === key ? { mime: 'image/png', base64: 'AAAA' } : undefined),
    });
    const xml = parse(svg);
    expect(xml.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(svg).toContain('<pattern');
    expect(svg).toContain('href="data:image/png;base64,AAAA"');
    expect(svg).toContain('<feColorMatrix type="matrix"');
    // Rellenar: 100 × 50 con una imagen de 20 × 10 es escala 5.
    expect(svg).toContain('patternTransform="matrix(5 0 0 5 0 0)"');
    expect(svg).toContain('filter="url(#efectos-');
    expect(svg).toContain('<feMorphology in="SourceAlpha" operator="dilate" radius="2"');
    expect(svg).toContain('<feFuncA type="table" tableValues="1 0"/>');
    expect(xml.getElementsByTagName('feGaussianBlur')).toHaveLength(3);
    // La caja del SVG incluye la sombra (desenfoque 8 = sigma 4, tres sigmas más el spread).
    const viewBox = xml.documentElement.getAttribute('viewBox')?.split(' ').map(Number) ?? [];
    expect(viewBox[0]).toBeLessThan(-14);
    // Sin los bytes, el relleno queda vacío.
    const empty = exportSvg(scene, ['foto']);
    expect(empty).not.toContain('<pattern');
    expect(empty).toContain('fill="none"');
  });

  it('máscaras como <mask> o <clipPath>; las booleanas, como un path con su forma', () => {
    const file = OblicuaFile.parse({
      formatVersion: FORMAT_VERSION,
      document: {
        id: 'doc',
        type: 'document',
        children: [
          {
            id: 'page',
            type: 'page',
            children: [
              {
                id: 'grupo',
                type: 'group',
                children: [
                  { id: 'base', type: 'rectangle', size: { width: 10, height: 10 } },
                  {
                    id: 'mascara',
                    type: 'ellipse',
                    size: { width: 100, height: 100 },
                    isMask: true,
                  },
                  { id: 'tapado', type: 'rectangle', size: { width: 100, height: 100 } },
                ],
              },
              {
                id: 'forma',
                type: 'group',
                children: [
                  {
                    id: 'recorte',
                    type: 'star',
                    size: { width: 100, height: 100 },
                    isMask: true,
                    maskType: 'vector',
                  },
                  { id: 'dentro', type: 'rectangle', size: { width: 100, height: 100 } },
                ],
              },
              {
                id: 'bool',
                type: 'boolean',
                name: 'Unión',
                fills: [{ type: 'solid', color: { r: 1, g: 0, b: 0 } }],
                children: [
                  { id: 'b1', type: 'rectangle', size: { width: 10, height: 10 } },
                  { id: 'b2', type: 'ellipse', size: { width: 10, height: 10 } },
                ],
              },
            ],
          },
        ],
      },
    });
    const scene = Scene.fromDocument(DocumentStore.fromFile(file));
    const svg = exportSvg(scene, ['grupo', 'forma', 'bool']);
    const xml = parse(svg);
    expect(xml.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(svg).toContain('style="mask-type:alpha"');
    expect(svg).toContain('mask="url(#mascara-');
    expect(xml.getElementsByTagName('clipPath')).toHaveLength(1);
    // Lo que está debajo de la máscara no se recorta.
    expect(xml.getElementById('base')?.closest('g[mask]')).toBeNull();
    expect(xml.getElementById('tapado')?.closest('g[mask]')).not.toBeNull();
    // Los hijos de la booleana no se exportan aparte.
    expect(xml.getElementById('b1')).toBeNull();
    expect(xml.getElementById('Union') ?? xml.getElementById('bool')).not.toBeNull();
  });

  it('nombres de archivo como Figma', () => {
    expect(exportFileName('Botón', { format: 'png', scale: 2, suffix: '' })).toBe('Botón@2x.png');
    expect(exportFileName('a/b', { format: 'svg', scale: 1, suffix: '-oscuro' })).toBe(
      'a-b-oscuro.svg',
    );
    expect(exportFileName('  ', { format: 'png', scale: 1, suffix: '' })).toBe('Capa.png');
  });
});
