import {
  applyToPoint,
  type DocumentStore,
  invert,
  type Matrix,
  multiply,
  type NodeId,
  rotation,
  scaling,
  translation,
  unionRects,
  type Vec2,
} from '@oblicua-canvas/core';

/**
 * Marco de la selección: un rectángulo `[0, width] × [0, height]` en su propio espacio y
 * la matriz que lo lleva a la página. Con un solo nodo sigue su rotación; con varios es la
 * caja que los envuelve, alineada a los ejes.
 */
export interface SelectionFrame {
  readonly width: number;
  readonly height: number;
  readonly toPage: Matrix;
}

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** Posición de cada manija en el marco, como fracción del ancho y del alto. */
export const HANDLES: Readonly<Record<HandleId, readonly [number, number]>> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
};

const CORNERS: readonly HandleId[] = ['nw', 'ne', 'se', 'sw'];
const EDGES: readonly HandleId[] = ['n', 'e', 's', 'w'];

export function selectionFrame(
  doc: DocumentStore,
  ids: readonly NodeId[],
): SelectionFrame | undefined {
  const present = ids.filter((id) => doc.has(id));
  const only = present.length === 1 ? present[0] : undefined;
  if (only !== undefined) {
    const box = doc.localBounds(only);
    if (!box) return undefined;
    return {
      width: box.width,
      height: box.height,
      toPage: multiply(doc.worldTransform(only), translation(box.x, box.y)),
    };
  }
  const union = unionRects(
    present.map((id) => doc.worldBounds(id)).filter((box) => box !== undefined),
  );
  if (!union) return undefined;
  return { width: union.width, height: union.height, toPage: translation(union.x, union.y) };
}

export function framePoint(frame: SelectionFrame, fx: number, fy: number): Vec2 {
  return applyToPoint(frame.toPage, { x: fx * frame.width, y: fy * frame.height });
}

export function frameCorners(frame: SelectionFrame): Vec2[] {
  return CORNERS.map((id) => framePoint(frame, ...(HANDLES[id] as [number, number])));
}

/** Largo en pantalla de un lado del marco. */
function screenLength(frame: SelectionFrame, axis: 'x' | 'y', zoom: number): number {
  const from = framePoint(frame, 0, 0);
  const to = axis === 'x' ? framePoint(frame, 1, 0) : framePoint(frame, 0, 1);
  return Math.hypot(to.x - from.x, to.y - from.y) * zoom;
}

/**
 * Manijas visibles: las cuatro esquinas siempre; las de los lados, si el marco es
 * bastante grande en pantalla como para que no se amontonen.
 */
export function visibleHandles(frame: SelectionFrame, zoom: number): HandleId[] {
  const roomy = screenLength(frame, 'x', zoom) > 40 && screenLength(frame, 'y', zoom) > 40;
  return roomy ? [...CORNERS, ...EDGES] : [...CORNERS];
}

export type FrameTarget =
  | { kind: 'resize'; handle: HandleId }
  | { kind: 'rotate'; corner: HandleId };

/** Radio en el que se toma una manija, y distancia fuera de una esquina para rotar (px). */
const HANDLE_REACH = 7;
const ROTATE_REACH = 22;

/** Qué parte del marco está bajo el punto (en la página), con el zoom actual. */
export function frameTargetAt(
  frame: SelectionFrame,
  point: Vec2,
  zoom: number,
): FrameTarget | undefined {
  const distance = (handle: HandleId) => {
    const at = framePoint(frame, ...(HANDLES[handle] as [number, number]));
    return Math.hypot(at.x - point.x, at.y - point.y) * zoom;
  };
  const toFrame = invert(frame.toPage);
  const local = toFrame ? applyToPoint(toFrame, point) : undefined;
  const outside =
    !local || local.x < 0 || local.y < 0 || local.x > frame.width || local.y > frame.height;
  // Adentro de una selección chica, las manijas se achican hacia la esquina: así queda cuerpo
  // para arrastrar (y duplicar con Alt) un texto o un ícono chicos, como en Figma.
  const shortSide = Math.min(screenLength(frame, 'x', zoom), screenLength(frame, 'y', zoom));
  const reach = outside ? HANDLE_REACH : Math.min(HANDLE_REACH, shortSide / 4);
  const handles = visibleHandles(frame, zoom);
  const nearest = [...handles].sort((a, b) => distance(a) - distance(b))[0];
  if (nearest !== undefined && distance(nearest) <= reach) {
    return { kind: 'resize', handle: nearest };
  }
  // Cerca de una esquina pero afuera del marco: rotar.
  if (!toFrame || !outside) return undefined;
  const corner = [...CORNERS].sort((a, b) => distance(a) - distance(b))[0];
  return corner !== undefined && distance(corner) <= ROTATE_REACH
    ? { kind: 'rotate', corner }
    : undefined;
}

export interface ResizeOptions {
  /** Mantener la proporción (Mayús). */
  proportional: boolean;
  /** Desde el centro (Alt). */
  fromCenter: boolean;
}

/**
 * Transformación de la página que lleva el marco a la forma que pide la manija arrastrada
 * hasta `pointer`. Se escala en el espacio del marco, así un nodo rotado se redimensiona a
 * lo largo de sus propios ejes.
 */
export function resizeMatrix(
  frame: SelectionFrame,
  handle: HandleId,
  pointer: Vec2,
  options: ResizeOptions,
): Matrix {
  const toFrame = invert(frame.toPage);
  if (!toFrame) return [1, 0, 0, 1, 0, 0];
  const local = applyToPoint(toFrame, pointer);
  const [fx, fy] = HANDLES[handle];
  const { width: w, height: h } = frame;

  const anchorX = options.fromCenter || fx === 0.5 ? w / 2 : fx === 0 ? w : 0;
  const anchorY = options.fromCenter || fy === 0.5 ? h / 2 : fy === 0 ? h : 0;
  const ratio = (value: number, anchor: number, edge: number) => {
    const span = edge - anchor;
    return Math.abs(span) < 1e-9 ? 1 : (value - anchor) / span;
  };
  let sx = fx === 0.5 ? 1 : ratio(local.x, anchorX, fx * w);
  let sy = fy === 0.5 ? 1 : ratio(local.y, anchorY, fy * h);

  if (options.proportional) {
    if (fx === 0.5) sx = Math.abs(sy);
    else if (fy === 0.5) sy = Math.abs(sx);
    else {
      const size = Math.max(Math.abs(sx), Math.abs(sy));
      sx = Math.sign(sx || 1) * size;
      sy = Math.sign(sy || 1) * size;
    }
  }

  const inFrame = multiply(
    translation(anchorX, anchorY),
    multiply(scaling(sx, sy), translation(-anchorX, -anchorY)),
  );
  return multiply(frame.toPage, multiply(inFrame, toFrame));
}

/** Ángulo actual del marco en la página (radianes). */
export function frameAngle(frame: SelectionFrame): number {
  return Math.atan2(frame.toPage[1], frame.toPage[0]);
}

/**
 * Rotación alrededor del centro del marco, según cuánto giró el puntero desde `start`.
 * Con `snap`, el ángulo final del marco queda en múltiplos de 15°.
 */
export function rotateMatrix(
  frame: SelectionFrame,
  start: Vec2,
  pointer: Vec2,
  snap: boolean,
): Matrix {
  const center = framePoint(frame, 0.5, 0.5);
  const before = Math.atan2(start.y - center.y, start.x - center.x);
  const after = Math.atan2(pointer.y - center.y, pointer.x - center.x);
  let delta = after - before;
  if (snap) {
    const step = Math.PI / 12;
    const current = frameAngle(frame);
    delta = Math.round((current + delta) / step) * step - current;
  }
  return multiply(
    translation(center.x, center.y),
    multiply(rotation(delta), translation(-center.x, -center.y)),
  );
}

/** Cursor de redimensionar que corresponde a la dirección de la manija en pantalla. */
export function resizeCursor(frame: SelectionFrame, handle: HandleId): string {
  const center = framePoint(frame, 0.5, 0.5);
  const at = framePoint(frame, ...(HANDLES[handle] as [number, number]));
  const degrees = ((Math.atan2(at.y - center.y, at.x - center.x) * 180) / Math.PI + 360) % 180;
  const cursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  return cursors[Math.round(degrees / 45) % 4] as string;
}
