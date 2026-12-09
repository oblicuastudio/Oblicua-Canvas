import {
  type NodeId,
  type Rect,
  rectContainsPoint,
  type Session,
  type Vec2,
} from '@oblicua-canvas/core';

/**
 * Medidas entre capas (H22, ADR 0039), como en Figma: con una capa elegida y el puntero sobre
 * otra (en el modo desarrollador, o con Alt), las distancias entre las dos.
 */
export interface Measurement {
  readonly from: Vec2;
  readonly to: Vec2;
  /** Distancia en unidades de la página. */
  readonly distance: number;
  readonly axis: 'x' | 'y';
}

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  right(inner) <= right(outer) &&
  bottom(inner) <= bottom(outer);

/** Centro del tramo en común de dos intervalos, o el centro del primero si no se tocan. */
function sharedCenter(a0: number, a1: number, b0: number, b1: number): number {
  const start = Math.max(a0, b0);
  const end = Math.min(a1, b1);
  return start <= end ? (start + end) / 2 : (a0 + a1) / 2;
}

/**
 * Distancias de `a` (la selección) a `b` (lo que está bajo el puntero):
 * - si una contiene a la otra, de cada borde de la de adentro al de afuera;
 * - si no, el espacio entre las dos en cada eje en el que no se superponen.
 * Las distancias cero no se muestran.
 */
export function measureBetween(a: Rect, b: Rect): Measurement[] {
  const result: Measurement[] = [];
  const push = (from: Vec2, to: Vec2, axis: 'x' | 'y') => {
    const distance = axis === 'x' ? Math.abs(to.x - from.x) : Math.abs(to.y - from.y);
    if (distance > 1e-6) result.push({ from, to, distance, axis });
  };

  const inner = contains(b, a) ? a : contains(a, b) ? b : undefined;
  if (inner) {
    const outer = inner === a ? b : a;
    const cy = inner.y + inner.height / 2;
    const cx = inner.x + inner.width / 2;
    push({ x: outer.x, y: cy }, { x: inner.x, y: cy }, 'x');
    push({ x: right(inner), y: cy }, { x: right(outer), y: cy }, 'x');
    push({ x: cx, y: outer.y }, { x: cx, y: inner.y }, 'y');
    push({ x: cx, y: bottom(inner) }, { x: cx, y: bottom(outer) }, 'y');
    return result;
  }

  const y = sharedCenter(a.y, bottom(a), b.y, bottom(b));
  if (b.x >= right(a)) push({ x: right(a), y }, { x: b.x, y }, 'x');
  else if (right(b) <= a.x) push({ x: right(b), y }, { x: a.x, y }, 'x');

  const x = sharedCenter(a.x, right(a), b.x, right(b));
  if (b.y >= bottom(a)) push({ x, y: bottom(a) }, { x, y: b.y }, 'y');
  else if (bottom(b) <= a.y) push({ x, y: bottom(b) }, { x, y: a.y }, 'y');
  return result;
}

/** La capa visible más profunda de la página en ese punto (a la que se mide). */
export function deepestNodeAt(session: Session, page: NodeId, point: Vec2): NodeId | undefined {
  const doc = session.doc;
  const visit = (parent: NodeId): NodeId | undefined => {
    const children = doc.childrenOf(parent);
    for (let i = children.length - 1; i >= 0; i--) {
      const id = children[i] as NodeId;
      if ((doc.require(id) as { visible?: boolean }).visible === false) continue;
      const box = doc.worldBounds(id);
      if (!box || !rectContainsPoint(box, point)) continue;
      return visit(id) ?? id;
    }
    return undefined;
  };
  return visit(page);
}
