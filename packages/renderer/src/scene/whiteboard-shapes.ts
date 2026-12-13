import { arrowHead, cylinderRim, parallelogramSkew, type ShapeKind } from '@oblicua-canvas/core';
import { type PathCommand, pathBounds } from '@oblicua-canvas/vector';
import type { SceneGeometry } from './types';

/** Constante de Bézier para un cuarto de elipse. */
const K = 0.5523;

/**
 * Geometría de una forma con texto de la Pizarra (ADR 0064). El cuadrado y la elipse usan las
 * formas propias del render; las demás son trazados. El cilindro suma el borde de la tapa al
 * contorno (se traza pero no cambia el relleno).
 */
export function shapeWithTextGeometry(
  shape: ShapeKind,
  width: number,
  height: number,
): SceneGeometry {
  switch (shape) {
    case 'square':
      return { kind: 'rect', width, height, radii: [6, 6, 6, 6] };
    case 'ellipse':
      return { kind: 'ellipse', width, height };
    case 'cylinder': {
      const { body, rim } = cylinder(width, height);
      return {
        kind: 'path',
        fill: [{ commands: body, fillRule: 'nonzero' }],
        outline: [...body, ...rim],
      };
    }
    default: {
      const outline = shapeOutline(shape, width, height);
      return { kind: 'path', fill: [{ commands: outline, fillRule: 'nonzero' }], outline };
    }
  }
}

/** Contorno cerrado de las formas que son trazados. */
export function shapeOutline(shape: ShapeKind, w: number, h: number): PathCommand[] {
  switch (shape) {
    case 'square':
      return polygon([
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ]);
    case 'ellipse':
      return ellipse(w / 2, h / 2, w / 2, h / 2);
    case 'diamond':
      return polygon([
        [w / 2, 0],
        [w, h / 2],
        [w / 2, h],
        [0, h / 2],
      ]);
    case 'triangle':
      return polygon([
        [w / 2, 0],
        [w, h],
        [0, h],
      ]);
    case 'parallelogram': {
      const skew = parallelogramSkew(w, h);
      return polygon([
        [skew, 0],
        [w, 0],
        [w - skew, h],
        [0, h],
      ]);
    }
    case 'cylinder':
      return cylinder(w, h).body;
    case 'cloud':
      return cloud(w, h);
    case 'arrow': {
      const head = arrowHead(w, h);
      return polygon([
        [0, h * 0.25],
        [w - head, h * 0.25],
        [w - head, 0],
        [w, h / 2],
        [w - head, h],
        [w - head, h * 0.75],
        [0, h * 0.75],
      ]);
    }
  }
}

function polygon(points: readonly (readonly [number, number])[]): PathCommand[] {
  const commands: PathCommand[] = points.map(([x, y], index) =>
    index === 0 ? ['M', x, y] : ['L', x, y],
  );
  commands.push(['Z']);
  return commands;
}

function ellipse(cx: number, cy: number, rx: number, ry: number): PathCommand[] {
  const ox = rx * K;
  const oy = ry * K;
  return [
    ['M', cx - rx, cy],
    ['C', cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry],
    ['C', cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy],
    ['C', cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry],
    ['C', cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy],
    ['Z'],
  ];
}

/** Cuerpo del cilindro (tapa de arriba, costados y fondo redondeado) y el borde de la tapa. */
function cylinder(w: number, h: number): { body: PathCommand[]; rim: PathCommand[] } {
  const ry = cylinderRim(w, h);
  const cx = w / 2;
  const ox = cx * K;
  const oy = ry * K;
  const body: PathCommand[] = [
    ['M', 0, ry],
    ['C', 0, ry - oy, cx - ox, 0, cx, 0],
    ['C', cx + ox, 0, w, ry - oy, w, ry],
    ['L', w, h - ry],
    ['C', w, h - ry + oy, cx + ox, h, cx, h],
    ['C', cx - ox, h, 0, h - ry + oy, 0, h - ry],
    ['Z'],
  ];
  const rim: PathCommand[] = [
    ['M', 0, ry],
    ['C', 0, ry + oy, cx - ox, ry * 2, cx, ry * 2],
    ['C', cx + ox, ry * 2, w, ry + oy, w, ry],
  ];
  return { body, rim };
}

/**
 * Nube: nueve bultos alrededor de una elipse, dibujada en un cuadrado de 100 y llevada a la caja
 * para que la toque en los cuatro lados.
 */
function cloud(w: number, h: number): PathCommand[] {
  const bumps = 9;
  const points: [number, number][] = [];
  for (let i = 0; i < bumps; i++) {
    const angle = Math.PI + (i / bumps) * Math.PI * 2;
    points.push([50 + 38 * Math.cos(angle), 50 + 30 * Math.sin(angle)]);
  }
  const unit: PathCommand[] = [['M', points[0]?.[0] ?? 0, points[0]?.[1] ?? 0]];
  for (let i = 0; i < bumps; i++) {
    const [x0, y0] = points[i] as [number, number];
    const [x1, y1] = points[(i + 1) % bumps] as [number, number];
    // Cada bulto sale hacia afuera desde el centro de su tramo.
    const mx = (x0 + x1) / 2 - 50;
    const my = (y0 + y1) / 2 - 50;
    const length = Math.hypot(mx, my) || 1;
    const push = 20;
    const nx = (mx / length) * push;
    const ny = (my / length) * push;
    unit.push(['C', x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1, y1]);
  }
  unit.push(['Z']);
  const box = pathBounds(unit) ?? { x: 0, y: 0, width: 100, height: 100 };
  const sx = w / box.width;
  const sy = h / box.height;
  const map = (x: number, y: number): [number, number] => [(x - box.x) * sx, (y - box.y) * sy];
  return unit.map((command): PathCommand => {
    if (command[0] === 'Z') return ['Z'];
    if (command[0] === 'C') {
      return [
        'C',
        ...map(command[1], command[2]),
        ...map(command[3], command[4]),
        ...map(command[5], command[6]),
      ];
    }
    return [command[0], ...map(command[1], command[2])];
  });
}

// ── Conectores (ADR 0065) ─────────────────────────────────────────────────────

interface Point {
  x: number;
  y: number;
}

interface ConnectorShape {
  points: readonly Point[];
  lineType: 'straight' | 'elbowed' | 'curved';
  startCap: 'none' | 'arrow' | 'triangle' | 'circle';
  endCap: 'none' | 'arrow' | 'triangle' | 'circle';
  strokeWeight: number;
  textBox?: { x: number; y: number; width: number; height: number } | undefined;
}

/** Radio de los codos de la línea en codo. */
const ELBOW_RADIUS = 10;

/**
 * Geometría de un conector: la línea (con los codos redondeados o la curva), cortada detrás de
 * su texto, y las puntas. Las flechas abiertas se trazan; triángulos y círculos se rellenan con
 * el color de la línea.
 */
export function connectorGeometry(node: ConnectorShape): SceneGeometry {
  const line = connectorPolyline(node);
  if (line.length < 2) return { kind: 'path', fill: [], outline: [] };
  const runs = node.textBox ? cutOut(line, node.textBox) : [line];
  const outline: PathCommand[] = [];
  for (const run of runs) {
    for (const [index, point] of run.entries()) {
      outline.push(index === 0 ? ['M', point.x, point.y] : ['L', point.x, point.y]);
    }
  }
  const fill: { commands: PathCommand[]; fillRule: 'nonzero' }[] = [];
  const size = Math.max(10, node.strokeWeight * 5);
  const cap = (kind: ConnectorShape['endCap'], tip: Point, from: Point) => {
    if (kind === 'none') return;
    const length = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
    const ux = (tip.x - from.x) / length;
    const uy = (tip.y - from.y) / length;
    const back = (distance: number, spread: number): Point => ({
      x: tip.x - ux * distance - uy * spread,
      y: tip.y - uy * distance + ux * spread,
    });
    if (kind === 'arrow') {
      const a = back(size, size * 0.6);
      const b = back(size, -size * 0.6);
      outline.push(['M', a.x, a.y], ['L', tip.x, tip.y], ['L', b.x, b.y]);
    } else if (kind === 'triangle') {
      const a = back(size, size * 0.55);
      const b = back(size, -size * 0.55);
      const commands: PathCommand[] = [
        ['M', tip.x, tip.y],
        ['L', a.x, a.y],
        ['L', b.x, b.y],
        ['Z'],
      ];
      fill.push({ commands, fillRule: 'nonzero' });
      outline.push(...commands);
    } else {
      const r = size * 0.4;
      const commands = ellipse(tip.x, tip.y, r, r);
      fill.push({ commands, fillRule: 'nonzero' });
      outline.push(...commands);
    }
  };
  const first = line[0] as Point;
  const last = line[line.length - 1] as Point;
  cap(node.startCap, first, pointAway(line, 0));
  cap(node.endCap, last, pointAway(line, line.length - 1));
  return { kind: 'path', fill, outline };
}

/** Un punto de la línea a cierta distancia del extremo, para orientar su punta. */
function pointAway(line: readonly Point[], index: number): Point {
  const tip = line[index] as Point;
  const step = index === 0 ? 1 : -1;
  for (let i = index + step; i >= 0 && i < line.length; i += step) {
    const point = line[i] as Point;
    if (Math.hypot(point.x - tip.x, point.y - tip.y) > 4) return point;
  }
  return line[index + step] ?? tip;
}

/** La línea como polilínea: los codos redondeados y la curva aplanada. */
export function connectorPolyline(node: Pick<ConnectorShape, 'points' | 'lineType'>): Point[] {
  const points = node.points;
  if (node.lineType === 'curved' && points.length === 4) {
    const [p0, p1, p2, p3] = points as [Point, Point, Point, Point];
    const result: Point[] = [];
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      result.push({
        x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
        y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
      });
    }
    return result;
  }
  if (node.lineType !== 'elbowed' || points.length < 3) return [...points];
  const result: Point[] = [points[0] as Point];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const c = points[i + 1] as Point;
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(ELBOW_RADIUS, ab / 2, bc / 2);
    if (r < 0.5) {
      result.push(b);
      continue;
    }
    const p = { x: b.x - ((b.x - a.x) / ab) * r, y: b.y - ((b.y - a.y) / ab) * r };
    const q = { x: b.x + ((c.x - b.x) / bc) * r, y: b.y + ((c.y - b.y) / bc) * r };
    // Un cuarto de vuelta, en seis tramos.
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const u = 1 - t;
      result.push({
        x: u * u * p.x + 2 * u * t * b.x + t * t * q.x,
        y: u * u * p.y + 2 * u * t * b.y + t * t * q.y,
      });
    }
  }
  result.push(points[points.length - 1] as Point);
  return result;
}

/** Corta la polilínea donde pasa por el rectángulo (el texto del medio). */
function cutOut(
  line: readonly Point[],
  box: { x: number; y: number; width: number; height: number },
): Point[][] {
  const runs: Point[][] = [];
  let current: Point[] = [];
  const inside = (p: Point) =>
    p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    const clip = clipSegment(a, b, box);
    if (!clip) {
      if (current.length === 0) current.push(a);
      current.push(b);
      continue;
    }
    const [t0, t1] = clip;
    const at = (t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (t0 > 0) {
      if (current.length === 0) current.push(a);
      current.push(at(t0));
    }
    if (current.length > 1) runs.push(current);
    current = [];
    if (t1 < 1 && !inside(b)) current.push(at(t1), b);
  }
  if (current.length > 1) runs.push(current);
  return runs;
}

/** Liang–Barsky: el tramo del segmento que cae dentro del rectángulo, como [t0, t1]. */
function clipSegment(
  a: Point,
  b: Point,
  box: { x: number; y: number; width: number; height: number },
): [number, number] | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, a.x - box.x],
    [dx, box.x + box.width - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.height - a.y],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return undefined;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return undefined;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return undefined;
      if (r < t1) t1 = r;
    }
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : undefined;
}
