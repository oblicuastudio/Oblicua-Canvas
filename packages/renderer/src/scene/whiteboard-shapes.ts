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
