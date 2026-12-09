import type { Vec2 } from '@oblicua-canvas/core';
import { fitRadii } from './hit';
import type { PathCommand } from './path';

/**
 * Puntos de un polígono regular de `pointCount` lados, ajustados a la caja `width × height`.
 * El primer vértice queda arriba y se recorre en sentido horario. Como en Figma, la forma
 * se estira para tocar los cuatro bordes de la caja (un triángulo apoya su base abajo).
 */
export function polygonPoints(pointCount: number, width: number, height: number): Vec2[] {
  const count = Math.max(3, Math.floor(pointCount));
  const unit = Array.from({ length: count }, (_, i) => onCircle(i / count, 1));
  return fitToBox(unit, width, height);
}

/**
 * Puntos de una estrella de `pointCount` puntas: alterna una punta (radio 1) y un vértice
 * interior (radio `innerRadius`), empezando por la punta de arriba en sentido horario.
 * Se ajusta a la caja igual que el polígono.
 */
export function starPoints(
  pointCount: number,
  innerRadius: number,
  width: number,
  height: number,
): Vec2[] {
  const count = Math.max(3, Math.floor(pointCount));
  const unit: Vec2[] = [];
  for (let i = 0; i < count * 2; i++) {
    unit.push(onCircle(i / (count * 2), i % 2 === 0 ? 1 : innerRadius));
  }
  return fitToBox(unit, width, height);
}

/** Elipse inscrita en la caja `width × height`, con cuatro cúbicas (error < 0,03 %). */
export function ellipsePath(width: number, height: number): PathCommand[] {
  const rx = width / 2;
  const ry = height / 2;
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return [
    ['M', width, ry],
    ['C', width, ry + ky, rx + kx, height, rx, height],
    ['C', rx - kx, height, 0, ry + ky, 0, ry],
    ['C', 0, ry - ky, rx - kx, 0, rx, 0],
    ['C', rx + kx, 0, width, ry - ky, width, ry],
    ['Z'],
  ];
}

/**
 * Rectángulo `[0, width] × [0, height]` con radios `[arriba-izq, arriba-der, abajo-der,
 * abajo-izq]` (reducidos si no entran), como path cerrado.
 */
export function roundedRectPath(
  width: number,
  height: number,
  radii: readonly [number, number, number, number],
): PathCommand[] {
  const [tl, tr, br, bl] = fitRadii(width, height, radii);
  const k = KAPPA;
  const commands: PathCommand[] = [
    ['M', tl, 0],
    ['L', width - tr, 0],
  ];
  if (tr > 0) commands.push(['C', width - tr + tr * k, 0, width, tr - tr * k, width, tr]);
  commands.push(['L', width, height - br]);
  if (br > 0) {
    commands.push([
      'C',
      width,
      height - br + br * k,
      width - br + br * k,
      height,
      width - br,
      height,
    ]);
  }
  commands.push(['L', bl, height]);
  if (bl > 0) commands.push(['C', bl - bl * k, height, 0, height - bl + bl * k, 0, height - bl]);
  commands.push(['L', 0, tl]);
  if (tl > 0) commands.push(['C', 0, tl - tl * k, tl - tl * k, 0, tl, 0]);
  commands.push(['Z']);
  return commands;
}

/** Largo de la manija de una cúbica que aproxima un cuarto de círculo de radio 1. */
const KAPPA = (4 / 3) * Math.tan(Math.PI / 8);

/** Path cerrado que une los puntos con rectas. */
export function closedPolyline(points: readonly Vec2[]): PathCommand[] {
  const [first, ...rest] = points;
  if (!first) return [];
  return [['M', first.x, first.y], ...rest.map((p): PathCommand => ['L', p.x, p.y]), ['Z']];
}

/**
 * Path cerrado con las esquinas redondeadas: cada vértice se reemplaza por un arco de radio
 * `radius` tangente a sus dos lados (aproximado con una cúbica). Si el radio no entra, se
 * achica hasta la mitad del lado más corto, como en Figma.
 */
export function roundedPolyline(points: readonly Vec2[], radius: number): PathCommand[] {
  if (radius <= 0 || points.length < 3) return closedPolyline(points);
  const commands: PathCommand[] = [];
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const corner = points[i] as Vec2;
    const previous = points[(i + count - 1) % count] as Vec2;
    const next = points[(i + 1) % count] as Vec2;
    const fillet = filletAt(previous, corner, next, radius);
    const entry = fillet?.entry ?? corner;
    commands.push(i === 0 ? ['M', entry.x, entry.y] : ['L', entry.x, entry.y]);
    if (fillet) {
      const { exit, control1, control2 } = fillet;
      commands.push(['C', control1.x, control1.y, control2.x, control2.y, exit.x, exit.y]);
    }
  }
  commands.push(['Z']);
  return commands;
}

interface Fillet {
  entry: Vec2;
  exit: Vec2;
  control1: Vec2;
  control2: Vec2;
}

function filletAt(previous: Vec2, corner: Vec2, next: Vec2, radius: number): Fillet | undefined {
  const toPrevious = { x: previous.x - corner.x, y: previous.y - corner.y };
  const toNext = { x: next.x - corner.x, y: next.y - corner.y };
  const lengthPrevious = Math.hypot(toPrevious.x, toPrevious.y);
  const lengthNext = Math.hypot(toNext.x, toNext.y);
  if (lengthPrevious < 1e-9 || lengthNext < 1e-9) return undefined;
  const u = { x: toPrevious.x / lengthPrevious, y: toPrevious.y / lengthPrevious };
  const v = { x: toNext.x / lengthNext, y: toNext.y / lengthNext };
  // Ángulo interior de la esquina: con 180° no hay esquina que redondear.
  const angle = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return undefined;
  const tangent = Math.tan(angle / 2);
  const distance = Math.min(radius / tangent, lengthPrevious / 2, lengthNext / 2);
  const effectiveRadius = distance * tangent;
  // Largo de las manijas de una cúbica que aproxima un arco de `π − angle` radianes.
  const handle = (4 / 3) * Math.tan((Math.PI - angle) / 4) * effectiveRadius;
  const entry = { x: corner.x + u.x * distance, y: corner.y + u.y * distance };
  const exit = { x: corner.x + v.x * distance, y: corner.y + v.y * distance };
  return {
    entry,
    exit,
    control1: { x: entry.x - u.x * handle, y: entry.y - u.y * handle },
    control2: { x: exit.x - v.x * handle, y: exit.y - v.y * handle },
  };
}

/** Punto en la circunferencia de radio `radius`; `turn` 0 es arriba y crece en sentido horario. */
function onCircle(turn: number, radius: number): Vec2 {
  const angle = turn * 2 * Math.PI - Math.PI / 2;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** Escala y traslada los puntos para que su caja sea exactamente `[0, width] × [0, height]`. */
function fitToBox(points: readonly Vec2[], width: number, height: number): Vec2[] {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  return points.map(({ x, y }) => ({
    x: ((x - minX) / spanX) * width,
    y: ((y - minY) / spanY) * height,
  }));
}
