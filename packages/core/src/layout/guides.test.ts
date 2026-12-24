import { LayoutGuide } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { defaultGuide, guideBands, guideShapes, guideSnapLines } from './guides';

const columns = (props: object) =>
  LayoutGuide.parse({ type: 'columns', ...props }) as Extract<
    LayoutGuide,
    { type: 'columns' | 'rows' }
  >;

describe('guías de un marco', () => {
  it('las columnas se reparten el ancho, con márgenes y espacio', () => {
    const bands = guideBands(columns({ count: 4, gutter: 20, margin: 30 }), 400);
    expect(bands).toEqual([
      { from: 30, to: 100 },
      { from: 120, to: 190 },
      { from: 210, to: 280 },
      { from: 300, to: 370 },
    ]);
  });

  it('con tamaño fijo van desde un lado, al centro o desde el otro', () => {
    const fixed = { count: 2, gutter: 10, margin: 5, size: 40 };
    const starts = (alignment: string) =>
      guideBands(columns({ ...fixed, alignment }), 200).map((band) => band.from);
    expect(starts('start')).toEqual([5, 55]);
    expect(starts('center')).toEqual([55, 105]);
    expect(starts('end')).toEqual([105, 155]);
  });

  it('lo que no entra se recorta, y sin lugar no hay columnas', () => {
    const wide = columns({ count: 3, gutter: 0, size: 80, alignment: 'start' });
    expect(guideBands(wide, 200)).toEqual([
      { from: 0, to: 80 },
      { from: 80, to: 160 },
      { from: 160, to: 200 },
    ]);
    expect(guideBands(columns({ count: 12, gutter: 50 }), 300)).toEqual([]);
  });

  it('la cuadrícula da líneas en los dos ejes y las filas van a lo alto', () => {
    const size = { width: 30, height: 20 };
    const grid = LayoutGuide.parse({ type: 'grid', size: 10 });
    expect(guideShapes(grid, size)).toEqual({ rects: [], x: [10, 20], y: [10] });
    const rows = LayoutGuide.parse({ type: 'rows', count: 2, gutter: 4 });
    expect(guideShapes(rows, size).rects).toEqual([
      { x: 0, y: 0, width: 30, height: 8 },
      { x: 0, y: 12, width: 30, height: 8 },
    ]);
    // Una cuadrícula de 1 px en un marco enorme no se calcula.
    expect(
      guideShapes(LayoutGuide.parse({ type: 'grid', size: 1 }), { width: 9000, height: 5 }).x,
    ).toEqual([]);
  });

  it('las capas se ajustan a las guías visibles', () => {
    const guides = [
      columns({ count: 2, gutter: 20 }),
      LayoutGuide.parse({ type: 'grid', size: 50, visible: false }),
    ];
    expect(guideSnapLines(guides, { width: 100, height: 100 })).toEqual({
      x: [0, 40, 60, 100],
      y: [],
    });
  });

  it('cada pantalla arranca con sus columnas', () => {
    expect([390, 820, 1440].map((width) => defaultGuide(width).count)).toEqual([4, 8, 12]);
    for (const width of [320, 768, 1024, 1920]) {
      expect(LayoutGuide.safeParse(defaultGuide(width)).success).toBe(true);
      expect(guideBands(defaultGuide(width), width)).toHaveLength(defaultGuide(width).count);
    }
  });
});
