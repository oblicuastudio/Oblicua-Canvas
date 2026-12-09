import { PDFDocument } from '@cantoo/pdf-lib';
import { DocumentStore } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';
import {
  type CanvasKit,
  encodePng,
  loadCanvasKit,
  Scene,
  TextEngine,
} from '@oblicua-canvas/renderer';
import { unzlibSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { testFontLibrary } from '../../renderer/test/fonts';
import { exportPdf } from '../src/index';

let ck: CanvasKit;
let text: TextEngine;

beforeAll(async () => {
  ck = await loadCanvasKit();
  text = new TextEngine(ck, testFontLibrary());
});

/** Texto de los streams de contenido (descomprimidos) de una página. */
async function contentOf(bytes: Uint8Array, index = 0): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const page = pdf.getPage(index);
  const contents = page.node.Contents();
  const streams = contents && 'asArray' in contents ? contents.asArray() : [contents];
  let result = '';
  for (const ref of streams) {
    const stream = pdf.context.lookup(ref) as { getContents(): Uint8Array } | undefined;
    if (!stream) continue;
    const raw = stream.getContents();
    let data = raw;
    try {
      data = unzlibSync(raw);
    } catch {
      // Sin comprimir.
    }
    result += new TextDecoder('latin1').decode(data);
  }
  return result;
}

describe('PDF', () => {
  it('una página por capa, del tamaño de lo que dibuja, con formas como vectores', async () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const scene = Scene.fromDocument(doc, { text });
    const bytes = await exportPdf(scene, ['frame0000001', 'rect00000001'], {
      text,
      title: 'Prueba',
    });
    if (!bytes) throw new Error('sin PDF');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getTitle()).toBe('Prueba');
    const content = await contentOf(bytes);
    // Trazados con curvas y rectas, relleno y texto.
    expect(content).toMatch(/ c\n/);
    expect(content).toMatch(/\nf\n/);
    expect(content).toContain('BT');
    expect(content).toContain('Tf');
  });

  it('lo que PDF no dibuja igual va rasterizado, solo ese nodo', async () => {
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
                id: 'marco',
                type: 'frame',
                size: { width: 200, height: 100 },
                fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1 } }],
                children: [
                  {
                    id: 'degradado',
                    type: 'rectangle',
                    size: { width: 50, height: 50 },
                    fills: [
                      {
                        type: 'linear-gradient',
                        stops: [
                          { position: 0, color: { r: 1, g: 0, b: 0 } },
                          { position: 1, color: { r: 0, g: 0, b: 1 } },
                        ],
                      },
                    ],
                  },
                  {
                    id: 'liso',
                    type: 'ellipse',
                    transform: [1, 0, 0, 1, 100, 0],
                    size: { width: 50, height: 50 },
                    fills: [{ type: 'solid', color: { r: 0, g: 1, b: 0 }, opacity: 0.5 }],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    const scene = Scene.fromDocument(DocumentStore.fromFile(file));
    const rasterized: string[] = [];
    const png = encodePng(ck, { width: 1, height: 1, pixels: new Uint8Array([255, 0, 0, 255]) });
    const bytes = await exportPdf(scene, ['marco'], {
      raster: (id) => {
        rasterized.push(id);
        return { png, rect: { x: 0, y: 0, width: 50, height: 50 } };
      },
    });
    if (!bytes) throw new Error('sin PDF');
    expect(rasterized).toEqual(['degradado']);
    const content = await contentOf(bytes);
    expect(content).toContain(' Do');
    // La elipse semitransparente va como vector con su opacidad (ExtGState).
    expect(content).toContain(' gs');
  });

  it('sin nada para dibujar no hay archivo', async () => {
    const scene = Scene.fromDocument(DocumentStore.fromFile(exampleFile()));
    expect(await exportPdf(scene, ['no-existe'])).toBeUndefined();
  });
});
