import type { Rect } from '@oblicua-canvas/core';

/**
 * Adivinar el auto-layout que ya tiene un dibujo (ADR 0090), como hace Figma con Mayús+A: la
 * dirección, el orden, el espacio y la alineación salen de dónde están las capas, así al
 * agregarlo casi nada se mueve.
 */
export interface InferredLayout {
  readonly mode: 'horizontal' | 'vertical';
  readonly wrap: boolean;
  readonly gap: number;
  readonly counterGap: number;
  readonly counterAlign: 'start' | 'center' | 'end';
  /** Índices de las cajas, en el orden en que se leen. */
  readonly order: number[];
  /** Las filas, si hay varias: con `wrap` son parejas; sin él, cada una necesita su marco. */
  readonly rows: number[][];
}

/** Espacio entre elementos cuando no hay de dónde sacarlo (Figma usa 10). */
export const DEFAULT_LAYOUT_GAP = 10;

type Axis = 'x' | 'y';
const start = (box: Rect, axis: Axis) => box[axis];
const length = (box: Rect, axis: Axis) => (axis === 'x' ? box.width : box.height);
const end = (box: Rect, axis: Axis) => start(box, axis) + length(box, axis);

const median = (values: readonly number[]): number | undefined => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

/** Separaciones entre cajas seguidas, ya ordenadas en el eje. */
const gapsOf = (boxes: readonly Rect[], axis: Axis) =>
  boxes.slice(1).map((box, i) => start(box, axis) - end(boxes[i] as Rect, axis));

const gapFrom = (gaps: readonly number[]) =>
  gaps.length === 0 ? DEFAULT_LAYOUT_GAP : Math.max(0, Math.round(median(gaps) ?? 0));

/** ¿Van una después de la otra en ese eje? (se tolera que se pisen un poco) */
function inLine(boxes: readonly Rect[], axis: Axis): boolean {
  const sorted = [...boxes].sort((a, b) => start(a, axis) - start(b, axis));
  return gapsOf(sorted, axis).every((gap, i) => {
    const smaller = Math.min(length(sorted[i] as Rect, axis), length(sorted[i + 1] as Rect, axis));
    return gap >= -smaller * 0.2;
  });
}

/** La alineación que menos mueve a las cajas en el eje contrario. */
function alignment(boxes: readonly Rect[], axis: Axis): InferredLayout['counterAlign'] {
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
  const starts = spread(boxes.map((box) => start(box, axis)));
  const centers = spread(boxes.map((box) => start(box, axis) + length(box, axis) / 2));
  const ends = spread(boxes.map((box) => end(box, axis)));
  if (starts <= centers + 0.5 && starts <= ends + 0.5) return 'start';
  return centers <= ends + 0.5 ? 'center' : 'end';
}

/** Filas de cajas que se tocan en vertical, de arriba hacia abajo. */
function rowsOf(boxes: readonly Rect[]): number[][] {
  const order = boxes.map((_, i) => i).sort((a, b) => (boxes[a] as Rect).y - (boxes[b] as Rect).y);
  const rows: { indexes: number[]; bottom: number }[] = [];
  for (const index of order) {
    const box = boxes[index] as Rect;
    const row = rows.at(-1);
    if (row && box.y < row.bottom - box.height * 0.2) {
      row.indexes.push(index);
      row.bottom = Math.max(row.bottom, box.y + box.height);
    } else rows.push({ indexes: [index], bottom: box.y + box.height });
  }
  return rows.map((row) => row.indexes.sort((a, b) => (boxes[a] as Rect).x - (boxes[b] as Rect).x));
}

/** ¿Una galería pareja (tamaños y espacios parecidos)? Solo así sirve envolver. */
function isGallery(rows: readonly (readonly Rect[])[]): boolean {
  const close = (values: readonly number[]) =>
    values.length === 0 ||
    Math.max(...values) - Math.min(...values) <= Math.max(8, Math.max(...values) * 0.2);
  const all = rows.flat();
  const full = rows.slice(0, -1);
  return (
    close(all.map((box) => box.width)) &&
    close(all.map((box) => box.height)) &&
    close(rows.flatMap((row) => gapsOf(row, 'x'))) &&
    close(rows.map((row) => row[0]?.x ?? 0).map((x) => x - (all[0]?.x ?? 0))) &&
    full.every((row) => row.length === full[0]?.length)
  );
}

/** Cómo se arma un dibujo con auto-layouts, uno dentro de otro. */
export type Flow =
  | { readonly kind: 'leaf'; readonly index: number; readonly box: Rect }
  /** Capas encimadas: van juntas en un grupo, sin moverse entre sí. */
  | { readonly kind: 'pile'; readonly indexes: number[]; readonly box: Rect }
  | {
      readonly kind: 'stack';
      readonly box: Rect;
      readonly mode: 'horizontal' | 'vertical';
      readonly wrap: boolean;
      readonly gap: number;
      readonly counterGap: number;
      readonly counterAlign: InferredLayout['counterAlign'];
      /** Una capa en cada borde: el espacio del medio es el que sobra. */
      readonly spread: boolean;
      /** Sin nada adentro de otro marco: una fila o una columna común. */
      readonly flat: boolean;
      readonly children: Flow[];
    };

const around = (boxes: readonly Rect[]): Rect => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => end(box, 'x'))) - x,
    height: Math.max(...boxes.map((box) => end(box, 'y'))) - y,
  };
};

/**
 * Divide un dibujo en bloques cortando por los espacios vacíos, primero los más anchos: la
 * pantalla en secciones, la sección en filas, la fila en columnas. Lo que no se puede cortar está
 * encimado y va junto. Así cada marco queda con un espacio parejo y nada cambia de lugar.
 *
 * Una fila o columna suelta lleva un solo espacio aunque los suyos no sean iguales (como Figma);
 * con `exact` (una pantalla entera), también se divide.
 */
export function buildFlow(boxes: readonly Rect[], exact = false): Flow {
  const at = (index: number) => boxes[index] as Rect;
  const boxOf = (group: readonly number[]) => around(group.map(at));
  /** Tramos separados por un espacio vacío (de a un píxel de tolerancia) en un eje. */
  const cut = (group: readonly number[], axis: Axis): number[][] => {
    const bands: { items: number[]; until: number }[] = [];
    for (const index of [...group].sort((a, b) => start(at(a), axis) - start(at(b), axis))) {
      const band = bands.at(-1);
      if (band && start(at(index), axis) < band.until - 1) {
        band.items.push(index);
        band.until = Math.max(band.until, end(at(index), axis));
      } else bands.push({ items: [index], until: end(at(index), axis) });
    }
    return bands.map((band) => band.items);
  };

  const build = (group: readonly number[]): Flow => {
    const box = boxOf(group);
    if (group.length === 1) return { kind: 'leaf', index: group[0] as number, box };
    const rows = cut(group, 'y');
    const columns = cut(group, 'x');
    if (rows.length === 1 && columns.length === 1)
      return { kind: 'pile', indexes: [...group], box };

    if (rows.length > 1) {
      const cells = rows.map((row) => cut(row, 'x'));
      const cellBoxes = cells.map((row) => row.map(boxOf));
      if (cells.some((row) => row.length > 1) && isGallery(cellBoxes)) {
        return {
          kind: 'stack',
          box,
          mode: 'horizontal',
          wrap: true,
          gap: gapFrom(cellBoxes.flatMap((row) => gapsOf(row, 'x'))),
          counterGap: gapFrom(gapsOf(rows.map(boxOf), 'y')),
          counterAlign: 'start',
          spread: false,
          flat: group.length === cells.flat().length,
          children: cells.flat().map(build),
        };
      }
    }
    const singles = (bands: number[][]) => bands.every((band) => band.length === 1);
    const diagonal = singles(rows) && singles(columns);
    const vertical = diagonal ? box.height >= box.width : rows.length > 1;
    const axis = vertical ? 'y' : 'x';
    const bands = vertical ? rows : columns;
    const flat = singles(bands);
    const gaps = gapsOf(bands.map(boxOf), axis);
    const widest = Math.max(...gaps);
    const limit = flat && !exact ? Number.NEGATIVE_INFINITY : widest - 1;
    const segments: number[][] = [];
    bands.forEach((band, i) => {
      const last = segments.at(-1);
      if (last && (gaps[i - 1] as number) < limit) last.push(...band);
      else segments.push([...band]);
    });
    const children = segments.map(build);
    const childBoxes = children.map((child) => child.box);
    const gap = gapFrom(gapsOf(childBoxes, axis));
    return {
      kind: 'stack',
      box,
      mode: vertical ? 'vertical' : 'horizontal',
      wrap: false,
      gap,
      counterGap: 0,
      counterAlign: alignment(childBoxes, vertical ? 'x' : 'y'),
      spread: !vertical && children.length === 2 && gap > box.width * 0.25,
      flat: flat && children.length === bands.length,
      children,
    };
  };
  return build(boxes.map((_, i) => i));
}

export function inferLayout(boxes: readonly Rect[]): InferredLayout {
  const across = inLine(boxes, 'x');
  const down = inLine(boxes, 'y');
  const base = { wrap: false, counterGap: 0, rows: [] };
  const along = (mode: 'horizontal' | 'vertical'): InferredLayout => {
    const axis = mode === 'horizontal' ? 'x' : 'y';
    const order = boxes
      .map((_, i) => i)
      .sort((a, b) => start(boxes[a] as Rect, axis) - start(boxes[b] as Rect, axis));
    const sorted = order.map((i) => boxes[i] as Rect);
    return {
      ...base,
      mode,
      order,
      gap: gapFrom(gapsOf(sorted, axis)),
      counterAlign: alignment(boxes, axis === 'x' ? 'y' : 'x'),
    };
  };
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const top = Math.min(...boxes.map((box) => box.y));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const wide = right - left > bottom - top;
  if (across && down) return along(wide ? 'horizontal' : 'vertical');
  if (across) return along('horizontal');
  if (down) return along('vertical');

  // Ni fila ni columna: varias filas (como una galería), que se envuelven.
  const rows = rowsOf(boxes);
  if (
    rows.length > 1 &&
    rows.every((row) =>
      inLine(
        row.map((i) => boxes[i] as Rect),
        'x',
      ),
    )
  ) {
    const rowBoxes = rows.map((row) => row.map((i) => boxes[i] as Rect));
    const bands = rowBoxes.map((row) => ({
      x: 0,
      width: 0,
      y: Math.min(...row.map((box) => box.y)),
      height: Math.max(...row.map((box) => end(box, 'y'))) - Math.min(...row.map((box) => box.y)),
    }));
    return {
      mode: 'horizontal',
      wrap: isGallery(rowBoxes),
      order: rows.flat(),
      rows,
      gap: gapFrom(rowBoxes.flatMap((row) => gapsOf(row, 'x'))),
      counterGap: gapFrom(gapsOf(bands, 'y')),
      counterAlign: 'start',
    };
  }
  return along(wide ? 'horizontal' : 'vertical');
}

/** Márgenes de un marco según dónde está su contenido, y si conviene que se ajuste a él. */
export function inferPadding(
  before: number,
  after: number,
): { start: number; end: number; hug: boolean } {
  const first = Math.max(0, Math.round(before));
  const last = Math.max(0, Math.round(after));
  // Márgenes parecidos: el marco abraza a su contenido (una tarjeta, un botón).
  if (Math.abs(first - last) <= Math.max(4, first * 0.25)) {
    return { start: first, end: last, hug: true };
  }
  // Sobra lugar al final (una pantalla a medio llenar): el marco conserva su tamaño.
  return { start: first, end: Math.min(first, last), hug: false };
}
