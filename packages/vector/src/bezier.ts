import { type Rect, rectFromPoints, type Vec2 } from '@oblicua-canvas/core';
import type { PathCommand } from './path';

/** Curva cúbica: inicio, dos controles y fin. Una recta tiene los controles en sus extremos. */
export type Cubic = readonly [Vec2, Vec2, Vec2, Vec2];

/** Punto de la cúbica en `t` (0 a 1). */
export function cubicPoint([p0, p1, p2, p3]: Cubic, t: number): Vec2 {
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

/** Valores de `t` en (0, 1) donde la derivada de una coordenada se anula (extremos). */
function extremaT(a: number, b: number, c: number, d: number): number[] {
  // Derivada: 3[(b-a)(1-t)² + 2(c-b)(1-t)t + (d-c)t²] → cuadrática A t² + B t + C.
  const A = -a + 3 * b - 3 * c + d;
  const B = 2 * (a - 2 * b + c);
  const C = b - a;
  const result: number[] = [];
  if (Math.abs(A) < 1e-12) {
    if (Math.abs(B) > 1e-12) result.push(-C / B);
  } else {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const root = Math.sqrt(disc);
      result.push((-B + root) / (2 * A), (-B - root) / (2 * A));
    }
  }
  return result.filter((t) => t > 0 && t < 1);
}

/** Caja exacta de una cúbica (no la de sus controles). */
export function cubicBounds(curve: Cubic): Rect {
  const [p0, p1, p2, p3] = curve;
  const ts = [...extremaT(p0.x, p1.x, p2.x, p3.x), ...extremaT(p0.y, p1.y, p2.y, p3.y)];
  return rectFromPoints([p0, p3, ...ts.map((t) => cubicPoint(curve, t))]) as Rect;
}

/** Caja exacta de un path (las curvas por sus extremos reales). */
export function exactPathBounds(commands: readonly PathCommand[]): Rect | undefined {
  const points: Vec2[] = [];
  let current: Vec2 | undefined;
  for (const command of commands) {
    switch (command[0]) {
      case 'M':
      case 'L':
        current = { x: command[1], y: command[2] };
        points.push(current);
        break;
      case 'C': {
        const to = { x: command[5], y: command[6] };
        if (current) {
          const box = cubicBounds([
            current,
            { x: command[1], y: command[2] },
            { x: command[3], y: command[4] },
            to,
          ]);
          points.push({ x: box.x, y: box.y }, { x: box.x + box.width, y: box.y + box.height });
        }
        points.push(to);
        current = to;
        break;
      }
      case 'Z':
        break;
    }
  }
  return rectFromPoints(points);
}

/** Parte una cúbica en `t` (De Casteljau). */
export function splitCubic(curve: Cubic, t: number): [Cubic, Cubic] {
  const [p0, p1, p2, p3] = curve;
  const lerp = (a: Vec2, b: Vec2) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const p01 = lerp(p0, p1);
  const p12 = lerp(p1, p2);
  const p23 = lerp(p2, p3);
  const p012 = lerp(p01, p12);
  const p123 = lerp(p12, p23);
  const mid = lerp(p012, p123);
  return [
    [p0, p01, p012, mid],
    [mid, p123, p23, p3],
  ];
}

/** El punto de la cúbica más cercano a `point`: su `t` y la distancia. */
export function nearestOnCubic(curve: Cubic, point: Vec2): { t: number; distance: number } {
  const distanceAt = (t: number) => {
    const p = cubicPoint(curve, t);
    return Math.hypot(p.x - point.x, p.y - point.y);
  };
  // Muestreo y después refinamiento por búsqueda ternaria alrededor del mejor.
  const samples = 64;
  let bestT = 0;
  let best = distanceAt(0);
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const d = distanceAt(t);
    if (d < best) {
      best = d;
      bestT = t;
    }
  }
  let lo = Math.max(0, bestT - 1 / samples);
  let hi = Math.min(1, bestT + 1 / samples);
  for (let i = 0; i < 40; i++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (distanceAt(a) < distanceAt(b)) hi = b;
    else lo = a;
  }
  const t = (lo + hi) / 2;
  return { t, distance: distanceAt(t) };
}

/** Recta como cúbica (los controles en los extremos). */
export function lineAsCubic(from: Vec2, to: Vec2): Cubic {
  return [from, from, to, to];
}
