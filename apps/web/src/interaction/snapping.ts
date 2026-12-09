import {
  type DocumentStore,
  type NodeId,
  type Rect,
  rectsIntersect,
  type Vec2,
} from '@oblicua-canvas/core';

/** Distancia (en píxeles de pantalla) a la que algo se ajusta a una guía. */
export const SNAP_DISTANCE = 6;

export type Guide = readonly [Vec2, Vec2];

/** Una distancia a mostrar: el segmento entre dos bordes y su largo. */
export interface Measure {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly distance: number;
}

export interface SnapResult {
  readonly dx: number;
  readonly dy: number;
  readonly guides: readonly Guide[];
}

/** Bordes y centro de un rectángulo en un eje. */
function anchors(rect: Rect, axis: 'x' | 'y'): [number, number, number] {
  return axis === 'x'
    ? [rect.x, rect.x + rect.width / 2, rect.x + rect.width]
    : [rect.y, rect.y + rect.height / 2, rect.y + rect.height];
}

/** El ajuste más chico (en valor absoluto) que lleva algún valor propio a uno ajeno. */
function bestOffset(
  own: readonly number[],
  others: readonly number[],
  threshold: number,
): number | undefined {
  let best: number | undefined;
  for (const value of own) {
    for (const target of others) {
      const offset = target - value;
      if (
        Math.abs(offset) <= threshold &&
        (best === undefined || Math.abs(offset) < Math.abs(best))
      ) {
        best = offset;
      }
    }
  }
  return best;
}

export interface SnapOptions {
  /** Distancia máxima de ajuste, en unidades de la página. */
  threshold: number;
  /** Qué valores propios pueden ajustarse en cada eje (por defecto, bordes y centro). */
  own?: { x?: readonly number[]; y?: readonly number[] };
  /** Si no se ajusta a nada, llevar a píxeles enteros (por defecto, sí). */
  pixels?: boolean;
  /** Líneas sueltas a las que también se ajusta (las guías de la página). */
  lines?: { x?: readonly number[]; y?: readonly number[] } | undefined;
}

/**
 * Ajusta un rectángulo que se mueve a los bordes y centros de otros (guías inteligentes);
 * en cada eje donde no hay nada cerca, lo lleva a píxeles enteros. Devuelve el ajuste y las
 * guías a mostrar.
 */
export function snapRect(moving: Rect, targets: readonly Rect[], options: SnapOptions): SnapResult {
  const ownX = options.own?.x ?? anchors(moving, 'x');
  const ownY = options.own?.y ?? anchors(moving, 'y');
  const targetsX = [
    ...targets.flatMap((target) => anchors(target, 'x')),
    ...(options.lines?.x ?? []),
  ];
  const targetsY = [
    ...targets.flatMap((target) => anchors(target, 'y')),
    ...(options.lines?.y ?? []),
  ];
  const snapX = bestOffset(ownX, targetsX, options.threshold);
  const snapY = bestOffset(ownY, targetsY, options.threshold);
  const pixels = options.pixels !== false;
  const roundOffset = (values: readonly number[]) => {
    const first = values[0];
    return pixels && first !== undefined ? Math.round(first) - first : 0;
  };
  const dx = snapX ?? roundOffset(ownX);
  const dy = snapY ?? roundOffset(ownY);

  const snapped = { ...moving, x: moving.x + dx, y: moving.y + dy };
  const guides: Guide[] = [];
  if (snapX !== undefined)
    guides.push(
      ...guidesOn(
        'x',
        ownX.map((v) => v + dx),
        snapped,
        targets,
      ),
    );
  if (snapY !== undefined)
    guides.push(
      ...guidesOn(
        'y',
        ownY.map((v) => v + dy),
        snapped,
        targets,
      ),
    );
  return { dx, dy, guides };
}

/**
 * Ajusta un punto suelto (crear, redimensionar): sus coordenadas se tratan como los bordes
 * de un rectángulo vacío.
 */
export function snapPoint(
  point: Vec2,
  targets: readonly Rect[],
  options: Omit<SnapOptions, 'own'> & { axes?: { x: boolean; y: boolean } },
): { point: Vec2; guides: readonly Guide[] } {
  const axes = options.axes ?? { x: true, y: true };
  const result = snapRect({ x: point.x, y: point.y, width: 0, height: 0 }, targets, {
    threshold: options.threshold,
    own: { x: axes.x ? [point.x] : [], y: axes.y ? [point.y] : [] },
    pixels: options.pixels ?? true,
    lines: options.lines,
  });
  return {
    point: { x: point.x + (axes.x ? result.dx : 0), y: point.y + (axes.y ? result.dy : 0) },
    guides: result.guides,
  };
}

/** Una guía por cada valor alineado: de punta a punta de todo lo que comparte esa línea. */
function guidesOn(
  axis: 'x' | 'y',
  values: readonly number[],
  moving: Rect,
  targets: readonly Rect[],
): Guide[] {
  const guides: Guide[] = [];
  const seen = new Set<number>();
  for (const value of values) {
    const key = Math.round(value * 100);
    if (seen.has(key)) continue;
    const aligned = targets.filter((target) =>
      anchors(target, axis).some((anchor) => Math.abs(anchor - value) < 0.01),
    );
    if (aligned.length === 0) continue;
    seen.add(key);
    const across = axis === 'x' ? 'y' : 'x';
    const from = Math.min(...[moving, ...aligned].map((rect) => anchors(rect, across)[0]));
    const to = Math.max(...[moving, ...aligned].map((rect) => anchors(rect, across)[2]));
    if (axis === 'x')
      guides.push([
        { x: value, y: from },
        { x: value, y: to },
      ]);
    else
      guides.push([
        { x: from, y: value },
        { x: to, y: value },
      ]);
  }
  return guides;
}

/**
 * Cajas a las que se puede ajustar: lo que está en el mismo nivel que `exclude` (sus
 * hermanos y su contenedor) y en el primer nivel de la página, visible y dentro de la
 * vista. No se incluye lo que se está moviendo.
 */
export function snapTargets(
  doc: DocumentStore,
  page: NodeId,
  view: Rect,
  exclude: readonly NodeId[],
): Rect[] {
  const excluded = new Set(exclude);
  const levels = new Set<NodeId>([page]);
  for (const id of exclude) {
    const parent = doc.parentOf(id);
    if (parent !== undefined) levels.add(parent);
  }
  const result: Rect[] = [];
  const consider = (id: NodeId) => {
    if (excluded.has(id) || !doc.has(id)) return;
    const node = doc.require(id);
    if ('visible' in node && !node.visible) return;
    const box = doc.worldBounds(id);
    if (box && rectsIntersect(box, view)) result.push(box);
  };
  for (const level of levels) {
    if (level !== page) consider(level);
    for (const child of doc.childrenOf(level)) consider(child);
  }
  return result;
}

/**
 * Distancias desde lo que se mueve hasta el vecino más cercano de cada lado (izquierda,
 * derecha, arriba y abajo), entre los que se superponen en el otro eje. Los contenedores
 * (cajas que envuelven a lo que se mueve) no cuentan.
 */
export function measureGaps(moving: Rect, targets: readonly Rect[]): Measure[] {
  const right = moving.x + moving.width;
  const bottom = moving.y + moving.height;
  const best: Record<'left' | 'right' | 'top' | 'bottom', Measure | undefined> = {
    left: undefined,
    right: undefined,
    top: undefined,
    bottom: undefined,
  };
  const keep = (side: keyof typeof best, measure: Measure) => {
    const current = best[side];
    if (measure.distance > 0.01 && (!current || measure.distance < current.distance)) {
      best[side] = measure;
    }
  };
  for (const target of targets) {
    const tRight = target.x + target.width;
    const tBottom = target.y + target.height;
    const overlapY = [Math.max(moving.y, target.y), Math.min(bottom, tBottom)] as const;
    const overlapX = [Math.max(moving.x, target.x), Math.min(right, tRight)] as const;
    if (overlapY[0] < overlapY[1]) {
      const y = (overlapY[0] + overlapY[1]) / 2;
      if (tRight <= moving.x) {
        keep('left', {
          from: { x: tRight, y },
          to: { x: moving.x, y },
          distance: moving.x - tRight,
        });
      } else if (target.x >= right) {
        keep('right', {
          from: { x: right, y },
          to: { x: target.x, y },
          distance: target.x - right,
        });
      }
    }
    if (overlapX[0] < overlapX[1]) {
      const x = (overlapX[0] + overlapX[1]) / 2;
      if (tBottom <= moving.y) {
        keep('top', {
          from: { x, y: tBottom },
          to: { x, y: moving.y },
          distance: moving.y - tBottom,
        });
      } else if (target.y >= bottom) {
        keep('bottom', {
          from: { x, y: bottom },
          to: { x, y: target.y },
          distance: target.y - bottom,
        });
      }
    }
  }
  return Object.values(best).filter((measure): measure is Measure => measure !== undefined);
}
