import { parseClipboard, pasteNodes, Session, sequentialIds } from '@oblicua-canvas/core';
import { describe, expect, it } from 'vitest';
import { captureToPayload, frameName } from './convert';
import type { WebCapture } from './types';

const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const VIOLET = { r: 0.6, g: 0.3, b: 1, a: 1 };

const capture: WebCapture = {
  url: 'https://oblicua.test/inicio',
  title: 'OBLICUA AI',
  width: 1440,
  height: 900,
  background: { r: 0.05, g: 0.04, b: 0.07, a: 1 },
  images: [{ mime: 'image/png', data: '' }],
  nodes: [
    {
      k: 'box',
      name: 'section · Todo empieza',
      x: 0,
      y: 100,
      w: 1440,
      h: 600,
      group: true,
      fills: [
        {
          type: 'radial-gradient',
          stops: [
            { position: 0, color: VIOLET },
            { position: 1, color: { r: 0, g: 0, b: 0, a: 0 } },
          ],
          transform: [1.4, 0, 0, 1.2, -0.2, -0.6],
        },
      ],
      radius: [0, 0, 0, 0],
      shadows: [{ inset: false, color: VIOLET, x: 0, y: 10, blur: 30, spread: 0 }],
      sides: [undefined, undefined, { w: 1, c: WHITE }, undefined],
      children: [
        {
          k: 'text',
          x: 400,
          y: 150,
          w: 640,
          h: 220,
          lines: ['Todo empieza', 'con una idea.'],
          perLine: [
            { text: 'Todo empieza', x: 420, y: 150, w: 600, h: 102 },
            { text: 'con una idea.', x: 430, y: 252, w: 580, h: 102 },
          ],
          font: {
            family: 'Inter',
            size: 84,
            weight: 600,
            italic: false,
            lineHeight: 82,
            letterSpacing: -3.8,
            align: 'center',
            transform: 'none',
            decoration: 'none',
            color: { r: 0, g: 0, b: 0, a: 0 },
            gradient: {
              box: { x: 420, y: 150, w: 600, h: 204 },
              paints: [
                {
                  type: 'linear-gradient',
                  stops: [
                    { position: 0, color: WHITE },
                    { position: 1, color: VIOLET },
                  ],
                  transform: [1, 0, 0, 1, 0, 0],
                },
              ],
            },
          },
        },
        {
          k: 'image',
          name: 'Retrato',
          x: 100,
          y: 400,
          w: 120,
          h: 160,
          source: { index: 0 },
          fit: 'cover',
          radius: [12, 12, 12, 12],
          rot: { angle: -0.1, cx: 160, cy: 480, w: 110, h: 150 },
        },
        { k: 'image', name: 'Sin bajar', x: 300, y: 400, w: 10, h: 10, source: {} },
        {
          k: 'vector',
          name: 'Ícono',
          x: 600,
          y: 500,
          w: 24,
          h: 24,
          shapes: [
            {
              d: 'M5 12h14M12 5l7 7-7 7',
              m: [1, 0, 0, 1, 600, 500],
              stroke: WHITE,
              sw: 2,
              cap: 'round',
              join: 'round',
              rule: 'nonzero',
            },
          ],
        },
      ],
    },
  ],
};

const images = new Map([[0, { key: 'a'.repeat(64), width: 600, height: 800 }]]);

describe('importar una página web', () => {
  it('arma un marco válido con la página, sus secciones y sus capas', () => {
    const payload = captureToPayload(capture, images);
    expect(parseClipboard(JSON.parse(JSON.stringify(payload)))).toBeDefined();
    const [frame] = payload.nodes as unknown as Record<string, unknown>[];
    expect(frame).toMatchObject({
      type: 'frame',
      name: 'OBLICUA AI · 1440',
      size: { width: 1440, height: 900 },
      clipsContent: true,
    });
    const [section, border] = (frame?.children ?? []) as Record<string, unknown>[];
    // La sección es un marco con nombre, que no recorta, con su degradado y su sombra.
    expect(section).toMatchObject({
      type: 'frame',
      name: 'section · Todo empieza',
      clipsContent: false,
      effects: [{ type: 'drop-shadow', radius: 30, offset: { x: 0, y: 10 } }],
    });
    // El borde de abajo solo, como una capa fina.
    expect(border).toMatchObject({ type: 'rectangle', name: 'Borde', size: { height: 1 } });
    const children = section?.children as Record<string, unknown>[];
    const texts = children.filter((node) => node.type === 'text');
    expect(texts.map((node) => node.characters)).toEqual(['Todo empieza', 'con una idea.']);
    // Cada línea en su lugar (relativo a la sección), con el interlineado de CSS repartido.
    expect(texts[0]?.transform).toEqual([1, 0, 0, 1, 420, 50 + 10]);
    // El degradado sigue en la segunda línea donde terminó la primera.
    const second = ((texts[1]?.fills ?? []) as { transform: number[] }[])[0]?.transform ?? [];
    expect(second[4]).toBeCloseTo((430 - 600 - 430) / 580, 5);
  });

  it('gira las imágenes, omite las que no se bajaron y convierte los íconos en vectores', () => {
    const [frame] = captureToPayload(capture, images).nodes as unknown as Record<string, unknown>[];
    const section = ((frame?.children ?? []) as Record<string, unknown>[])[0] as Record<
      string,
      unknown
    >;
    const children = section.children as Record<string, unknown>[];
    const image = children.find((node) => node.name === 'Retrato');
    const transform = image?.transform as number[];
    expect(transform[0]).toBeCloseTo(Math.cos(-0.1), 5);
    expect(transform[1]).toBeCloseTo(Math.sin(-0.1), 5);
    expect(image).toMatchObject({
      size: { width: 110, height: 150 },
      cornerRadius: 12,
      fills: [{ type: 'image', asset: 'a'.repeat(64), scaleMode: 'fill' }],
    });
    expect(children.some((node) => node.name === 'Sin bajar')).toBe(false);
    const icon = children.find((node) => node.name === 'Ícono');
    expect(((icon?.children ?? []) as Record<string, unknown>[])[0]).toMatchObject({
      type: 'vector',
      strokeWeight: 2,
      strokeCap: 'round',
    });
  });

  it('se pega en un solo paso del historial', () => {
    const session = Session.create({ idGenerator: sequentialIds('w') });
    const pasted = session.execute(pasteNodes, { payload: captureToPayload(capture, images) });
    expect(pasted).toHaveLength(1);
    expect(session.doc.descendants(pasted[0] as string).length).toBeGreaterThan(5);
    session.undo();
    expect(session.doc.childrenOf(session.currentPage)).toHaveLength(0);
  });

  it('nombra el marco con el dominio si la página no tiene título', () => {
    expect(frameName({ url: 'https://www.ejemplo.test/a?b', title: '  ', width: 390 })).toBe(
      'www.ejemplo.test · 390',
    );
  });
});
