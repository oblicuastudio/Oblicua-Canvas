import type { LayoutGuide } from '@oblicua-canvas/format';
import type { Rect } from '../geometry/rect';

/**
 * Guías de un marco (ADR 0092): dónde caen las columnas, las filas o las líneas de la cuadrícula,
 * en las coordenadas del marco.
 */

interface Size {
  readonly width: number;
  readonly height: number;
}
type BandGuide = Extract<LayoutGuide, { type: 'columns' | 'rows' }>;

/** Más líneas que estas no se distinguen (y trabarían el dibujo). */
const MAX_LINES = 2000;

/** Comienzo y largo de cada columna (o fila) en su eje, recortadas al marco. */
export function guideBands(
  guide: BandGuide,
  length: number,
): { readonly from: number; readonly to: number }[] {
  const { count, gutter, margin, alignment } = guide;
  const gaps = gutter * (count - 1);
  const size = alignment === 'stretch' ? (length - margin * 2 - gaps) / count : guide.size;
  // Con más espacio que lugar no queda ninguna columna.
  if (size <= 0) return [];
  const total = size * count + gaps;
  const start = {
    stretch: margin,
    start: margin,
    center: (length - total) / 2,
    end: length - margin - total,
  }[alignment];
  const bands: { from: number; to: number }[] = [];
  for (let i = 0; i < count; i++) {
    const from = Math.max(0, start + i * (size + gutter));
    const to = Math.min(length, start + i * (size + gutter) + size);
    if (to > from) bands.push({ from, to });
  }
  return bands;
}

/** Las líneas de una cuadrícula en un eje, sin los bordes del marco. */
function gridLines(size: number, length: number): number[] {
  if (length / size > MAX_LINES) return [];
  const lines: number[] = [];
  for (let at = size; at < length - 1e-6; at += size) lines.push(at);
  return lines;
}

/** Lo que se dibuja: rectángulos para columnas y filas, líneas para la cuadrícula. */
export function guideShapes(
  guide: LayoutGuide,
  size: Size,
): { readonly rects: Rect[]; readonly x: number[]; readonly y: number[] } {
  if (guide.type === 'grid') {
    return {
      rects: [],
      x: gridLines(guide.size, size.width),
      y: gridLines(guide.size, size.height),
    };
  }
  const columns = guide.type === 'columns';
  const bands = guideBands(guide, columns ? size.width : size.height);
  const rects = bands.map(({ from, to }) =>
    columns
      ? { x: from, y: 0, width: to - from, height: size.height }
      : { x: 0, y: from, width: size.width, height: to - from },
  );
  return { rects, x: [], y: [] };
}

/** Líneas a las que se ajustan las capas: los bordes de las columnas y las de la cuadrícula. */
export function guideSnapLines(
  guides: readonly LayoutGuide[],
  size: Size,
): { x: number[]; y: number[] } {
  const x = new Set<number>();
  const y = new Set<number>();
  for (const guide of guides) {
    if (!guide.visible) continue;
    if (guide.type === 'grid') {
      for (const at of gridLines(guide.size, size.width)) x.add(at);
      for (const at of gridLines(guide.size, size.height)) y.add(at);
      continue;
    }
    const columns = guide.type === 'columns';
    for (const { from, to } of guideBands(guide, columns ? size.width : size.height)) {
      (columns ? x : y).add(from).add(to);
    }
  }
  return { x: [...x], y: [...y] };
}

/**
 * Las columnas con las que arranca un marco, según su ancho: 4 en un teléfono, 8 en una tablet y
 * 12 en una computadora, con los márgenes de siempre.
 */
export function defaultGuide(width: number): BandGuide {
  const [count, gutter, margin] =
    width < 600
      ? [4, 16, 16]
      : width < 1024
        ? [8, 20, 32]
        : [12, 24, Math.min(80, Math.round(width * 0.055))];
  return {
    type: 'columns',
    visible: true,
    color: { r: 1, g: 0, b: 0, a: 0.1 },
    count,
    alignment: 'stretch',
    gutter,
    margin,
    size: 60,
  };
}
