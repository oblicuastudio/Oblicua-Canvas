import { defineCommand, type NodeId, type Vec2 } from '@oblicua-canvas/core';
import type { NodePropsOf, VectorNetwork } from '@oblicua-canvas/format';
import { normalizeNetwork } from './edit';

/**
 * Trazos a mano alzada de la Pizarra (ADR 0066), como la lapicera y el resaltador de FigJam:
 * vectores comunes (se editan, exportan y colaboran como cualquier vector) con una marca en
 * `pluginData` para que el borrador los reconozca.
 */

/** Clave de `pluginData` de las piezas de la Pizarra que no tienen tipo propio. */
export const WHITEBOARD_DATA = 'oblicua.pizarra';

export type FreehandKind = 'marker' | 'highlighter';

/** ¿Es un trazo de la lapicera o el resaltador? */
export function freehandKind(node: { pluginData?: Record<string, Record<string, string>> }) {
  const kind = node.pluginData?.[WHITEBOARD_DATA]?.trazo;
  return kind === 'marker' || kind === 'highlighter' ? kind : undefined;
}

/**
 * Simplifica lo dibujado (Ramer–Douglas–Peucker): saca los puntos que se apartan menos que
 * `tolerance` de la línea entre sus vecinos. Conserva el primero y el último.
 */
export function simplifyStroke(points: readonly Vec2[], tolerance: number): Vec2[] {
  if (points.length <= 2) return [...points];
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop() as [number, number];
    const a = points[from] as Vec2;
    const b = points[to] as Vec2;
    let worst = -1;
    let index = -1;
    for (let i = from + 1; i < to; i++) {
      const d = distanceToSegment(points[i] as Vec2, a, b);
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (index !== -1 && worst > tolerance) {
      keep[index] = true;
      stack.push([from, index], [index, to]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Red suave que pasa por los puntos (Catmull-Rom llevada a Bézier): cada tramo sale y llega
 * con la dirección que marcan los vecinos. Un solo punto queda como un tramo de largo cero
 * (con la punta redonda se ve como un punto).
 */
export function smoothNetwork(points: readonly Vec2[]): VectorNetwork {
  const list = points.length === 1 ? [points[0] as Vec2, points[0] as Vec2] : [...points];
  const segments: VectorNetwork['segments'] = [];
  for (let i = 0; i < list.length - 1; i++) {
    const p0 = list[i - 1] ?? (list[i] as Vec2);
    const p1 = list[i] as Vec2;
    const p2 = list[i + 1] as Vec2;
    const p3 = list[i + 2] ?? p2;
    segments.push({
      start: i,
      end: i + 1,
      tangentStart: { x: (p2.x - p0.x) / 6, y: (p2.y - p0.y) / 6 },
      tangentEnd: { x: -(p3.x - p1.x) / 6, y: -(p3.y - p1.y) / 6 },
    });
  }
  return { vertices: list.map((p) => ({ x: p.x, y: p.y })), segments, regions: [] };
}

export interface CreateFreehandArgs {
  /** Contenedor; por defecto, la página actual. */
  parent?: NodeId;
  /** Lo dibujado, en el espacio de `parent`. */
  points: readonly Vec2[];
  kind: FreehandKind;
  color: { r: number; g: number; b: number; a: number };
  weight: number;
  /** Tolerancia de la simplificación, en el espacio de `parent` (por defecto 1). */
  tolerance?: number;
  name?: string;
}

/** Crea un trazo a mano alzada suavizado. Devuelve su id (no cambia la selección). */
export const createFreehand = defineCommand<CreateFreehandArgs, NodeId>({
  id: 'vector.freehand',
  run(ctx, args) {
    const points = simplifyStroke(args.points, args.tolerance ?? 1);
    const normal = normalizeNetwork(smoothNetwork(points));
    const highlighter = args.kind === 'highlighter';
    const props: Partial<NodePropsOf<'vector'>> = {
      name: args.name ?? (highlighter ? 'Resaltado' : 'Trazo'),
      transform: [1, 0, 0, 1, normal.offset.x, normal.offset.y],
      size: {
        width: Math.max(normal.size.width, 0.01),
        height: Math.max(normal.size.height, 0.01),
      },
      network: normal.network,
      fills: [],
      strokes: [
        {
          type: 'solid',
          color: { ...args.color, a: 1 },
          opacity: highlighter ? 0.45 : 1,
          visible: true,
          blendMode: 'normal',
        },
      ],
      strokeWeight: args.weight,
      strokeCap: 'round',
      strokeJoin: 'round',
      // El resaltador se mezcla con lo de abajo, como un marcador sobre papel.
      blendMode: highlighter ? 'multiply' : 'normal',
      pluginData: { [WHITEBOARD_DATA]: { trazo: args.kind } },
    };
    return ctx.tx.create('vector', props as never, args.parent ?? ctx.currentPage);
  },
});
