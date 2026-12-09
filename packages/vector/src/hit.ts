import type { Vec2 } from '@oblicua-canvas/core';
import type { FillRule, PathCommand } from './path';

/** Un tramo del path aplanado en rectas: sus puntos y si se cierra. */
export interface Polyline {
  readonly points: readonly Vec2[];
  readonly closed: boolean;
}

/**
 * Aplana el path en poligonales: cada curva se divide en tramos rectos de largo cercano
 * a `tolerance` (en unidades del path). Sirve para el hit-testing.
 */
export function flattenPath(commands: readonly PathCommand[], tolerance = 0.5): Polyline[] {
  const result: Polyline[] = [];
  let points: Vec2[] = [];
  let start: Vec2 | undefined;
  let current: Vec2 | undefined;
  const finish = (closed: boolean) => {
    if (points.length > 0) result.push({ points, closed });
    points = [];
  };

  for (const command of commands) {
    switch (command[0]) {
      case 'M':
        finish(false);
        current = { x: command[1], y: command[2] };
        start = current;
        points.push(current);
        break;
      case 'L':
        current = { x: command[1], y: command[2] };
        if (points.length === 0 && start) points.push(start);
        points.push(current);
        break;
      case 'C': {
        const from = current ?? { x: command[1], y: command[2] };
        if (points.length === 0) points.push(from);
        const c1 = { x: command[1], y: command[2] };
        const c2 = { x: command[3], y: command[4] };
        const to = { x: command[5], y: command[6] };
        const hull = distance(from, c1) + distance(c1, c2) + distance(c2, to);
        const steps = Math.max(2, Math.min(256, Math.ceil(hull / Math.max(tolerance, 1e-6))));
        for (let i = 1; i <= steps; i++) points.push(cubicAt(from, c1, c2, to, i / steps));
        current = to;
        break;
      }
      case 'Z':
        if (start) {
          finish(true);
          current = start;
        }
        break;
    }
  }
  finish(false);
  return result;
}

/**
 * ¿El punto está dentro del área del path? Para rellenar, todo tramo se considera cerrado
 * (como en SVG). `nonzero` cuenta vueltas; `evenodd`, cruces.
 */
export function pointInPath(
  commands: readonly PathCommand[],
  fillRule: FillRule,
  point: Vec2,
  tolerance = 0.5,
): boolean {
  let winding = 0;
  let crossings = 0;
  for (const { points } of flattenPath(commands, tolerance)) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i] as Vec2;
      const b = points[(i + 1) % points.length] as Vec2;
      if (a.y <= point.y) {
        if (b.y > point.y && cross(a, b, point) > 0) {
          winding++;
          crossings++;
        }
      } else if (b.y <= point.y && cross(a, b, point) < 0) {
        winding--;
        crossings++;
      }
    }
  }
  return fillRule === 'evenodd' ? crossings % 2 === 1 : winding !== 0;
}

/** Distancia del punto al contorno del path (los tramos abiertos no se cierran). */
export function distanceToPath(
  commands: readonly PathCommand[],
  point: Vec2,
  tolerance = 0.5,
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const { points, closed } of flattenPath(commands, tolerance)) {
    if (points.length === 1) best = Math.min(best, distance(points[0] as Vec2, point));
    const last = closed ? points.length : points.length - 1;
    for (let i = 0; i < last; i++) {
      const a = points[i] as Vec2;
      const b = points[(i + 1) % points.length] as Vec2;
      best = Math.min(best, distanceToSegment(point, a, b));
    }
  }
  return best;
}

/** Radios que caben en el rectángulo: si dos vecinos suman más que el lado, se reducen todos. */
export function fitRadii(
  width: number,
  height: number,
  radii: readonly [number, number, number, number],
): [number, number, number, number] {
  const [tl, tr, br, bl] = radii;
  const scale = Math.min(
    1,
    width / Math.max(tl + tr, 1e-9),
    width / Math.max(bl + br, 1e-9),
    height / Math.max(tl + bl, 1e-9),
    height / Math.max(tr + br, 1e-9),
  );
  return [tl * scale, tr * scale, br * scale, bl * scale];
}

/** ¿El punto está dentro del rectángulo `[0, width] × [0, height]` con esquinas redondeadas? */
export function pointInRoundedRect(
  width: number,
  height: number,
  radii: readonly [number, number, number, number],
  point: Vec2,
): boolean {
  const { x, y } = point;
  if (x < 0 || y < 0 || x > width || y > height) return false;
  const [tl, tr, br, bl] = fitRadii(width, height, radii);
  const corners: [number, number, number][] = [
    [tl, tl, tl],
    [width - tr, tr, tr],
    [width - br, height - br, br],
    [bl, height - bl, bl],
  ];
  const quadrants = [
    x < tl && y < tl,
    x > width - tr && y < tr,
    x > width - br && y > height - br,
    x < bl && y > height - bl,
  ];
  for (let i = 0; i < 4; i++) {
    if (!quadrants[i]) continue;
    const [cx, cy, r] = corners[i] as [number, number, number];
    if (Math.hypot(x - cx, y - cy) > r) return false;
  }
  return true;
}

/** ¿El punto está dentro de la elipse inscrita en `[0, width] × [0, height]`? */
export function pointInEllipse(width: number, height: number, point: Vec2): boolean {
  const rx = width / 2;
  const ry = height / 2;
  if (rx <= 0 || ry <= 0) return false;
  const dx = (point.x - rx) / rx;
  const dy = (point.y - ry) / ry;
  return dx * dx + dy * dy <= 1;
}

export function distanceToSegment(point: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const length = abx * abx + aby * aby;
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / length));
  return Math.hypot(point.x - (a.x + abx * t), point.y - (a.y + aby * t));
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Producto vectorial de (b − a) y (p − a): > 0 si p está a la izquierda de a→b. */
function cross(a: Vec2, b: Vec2, p: Vec2): number {
  return (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
}

function cubicAt(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}
