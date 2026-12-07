import type { FillRule, PathCommand } from './path';

/**
 * Lector de SVG propio, sin dependencias ni DOM: lo usa pegar SVG en el lienzo.
 *
 * `parseSvgPath` entiende todos los comandos del atributo `d` (M, L, H, V, C, S, Q, T, A, Z, en
 * absoluto y relativo) y los lleva a M, L, C y Z. `parseSvg` saca los `<path>` y las formas
 * básicas de un documento, con su relleno y su trazo.
 */

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

/** Lee un `d`. Si encuentra algo que no entiende, devuelve lo leído hasta ahí. */
export function parseSvgPath(d: string): PathCommand[] {
  const commands: PathCommand[] = [];
  let i = 0;
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i] as string)) i++;
  };
  const number = (): number | undefined => {
    skip();
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(d);
    if (!match) return undefined;
    i = NUMBER.lastIndex;
    return Number(match[0]);
  };
  /** Las banderas de un arco pueden ir pegadas ("a1 1 0 011 1"). */
  const flag = (): number | undefined => {
    skip();
    const char = d[i];
    if (char !== '0' && char !== '1') return undefined;
    i++;
    return Number(char);
  };

  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  /** Último control (para S y T). */
  let lastCubic: [number, number] | undefined;
  let lastQuad: [number, number] | undefined;
  let command = '';

  while (true) {
    skip();
    if (i >= d.length) break;
    const char = d[i] as string;
    if (/[a-zA-Z]/.test(char)) {
      command = char;
      i++;
    } else if (!command || command === 'z' || command === 'Z') {
      break;
    }
    const relative = command === command.toLowerCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    let cubic: [number, number] | undefined;
    let quad: [number, number] | undefined;

    switch (command.toUpperCase()) {
      case 'M': {
        const nx = number();
        const ny = number();
        if (nx === undefined || ny === undefined) return commands;
        x = ox + nx;
        y = oy + ny;
        startX = x;
        startY = y;
        commands.push(['M', x, y]);
        // Los pares que siguen a un M son rectas.
        command = relative ? 'l' : 'L';
        break;
      }
      case 'L': {
        const nx = number();
        const ny = number();
        if (nx === undefined || ny === undefined) return commands;
        x = ox + nx;
        y = oy + ny;
        commands.push(['L', x, y]);
        break;
      }
      case 'H': {
        const nx = number();
        if (nx === undefined) return commands;
        x = ox + nx;
        commands.push(['L', x, y]);
        break;
      }
      case 'V': {
        const ny = number();
        if (ny === undefined) return commands;
        y = oy + ny;
        commands.push(['L', x, y]);
        break;
      }
      case 'C': {
        const v = [number(), number(), number(), number(), number(), number()];
        if (v.some((n) => n === undefined)) return commands;
        const [x1, y1, x2, y2, ex, ey] = v as unknown as [
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        commands.push(['C', ox + x1, oy + y1, ox + x2, oy + y2, ox + ex, oy + ey]);
        cubic = [ox + x2, oy + y2];
        x = ox + ex;
        y = oy + ey;
        break;
      }
      case 'S': {
        const v = [number(), number(), number(), number()];
        if (v.some((n) => n === undefined)) return commands;
        const [x2, y2, ex, ey] = v as unknown as [number, number, number, number, number, number];
        const [rx, ry] = lastCubic ? [2 * x - lastCubic[0], 2 * y - lastCubic[1]] : [x, y];
        commands.push(['C', rx, ry, ox + x2, oy + y2, ox + ex, oy + ey]);
        cubic = [ox + x2, oy + y2];
        x = ox + ex;
        y = oy + ey;
        break;
      }
      case 'Q': {
        const v = [number(), number(), number(), number()];
        if (v.some((n) => n === undefined)) return commands;
        const [qx, qy, ex, ey] = v as unknown as [number, number, number, number, number, number];
        commands.push(quadToCubic(x, y, ox + qx, oy + qy, ox + ex, oy + ey));
        quad = [ox + qx, oy + qy];
        x = ox + ex;
        y = oy + ey;
        break;
      }
      case 'T': {
        const ex = number();
        const ey = number();
        if (ex === undefined || ey === undefined) return commands;
        const [qx, qy] = lastQuad ? [2 * x - lastQuad[0], 2 * y - lastQuad[1]] : [x, y];
        commands.push(quadToCubic(x, y, qx, qy, ox + ex, oy + ey));
        quad = [qx, qy];
        x = ox + ex;
        y = oy + ey;
        break;
      }
      case 'A': {
        const rx = number();
        const ry = number();
        const rotation = number();
        const large = flag();
        const sweep = flag();
        const ex = number();
        const ey = number();
        if ([rx, ry, rotation, large, sweep, ex, ey].some((n) => n === undefined)) return commands;
        const tx = ox + (ex as number);
        const ty = oy + (ey as number);
        commands.push(
          ...arcToCubics(
            x,
            y,
            rx as number,
            ry as number,
            rotation as number,
            large === 1,
            sweep === 1,
            tx,
            ty,
          ),
        );
        x = tx;
        y = ty;
        break;
      }
      case 'Z':
        commands.push(['Z']);
        x = startX;
        y = startY;
        break;
      default:
        return commands;
    }
    lastCubic = cubic;
    lastQuad = quad;
  }
  return commands;
}

function quadToCubic(
  x0: number,
  y0: number,
  qx: number,
  qy: number,
  x: number,
  y: number,
): PathCommand {
  return [
    'C',
    x0 + (2 / 3) * (qx - x0),
    y0 + (2 / 3) * (qy - y0),
    x + (2 / 3) * (qx - x),
    y + (2 / 3) * (qy - y),
    x,
    y,
  ];
}

/** Arco elíptico de SVG como cúbicas (hasta 90° cada una), según el apéndice F.6 de SVG. */
export function arcToCubics(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): PathCommand[] {
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [['L', x2, y2]];
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  // Radios demasiado chicos: se agrandan lo justo.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (factor * rx * y1p) / ry;
  const cyp = (-factor * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const vectorAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta1 = vectorAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = vectorAngle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;

  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / parts;
  const k = (4 / 3) * Math.tan(step / 4);
  const point = (t: number) => ({
    x: cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    y: cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  });
  const derivative = (t: number) => ({
    x: -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    y: -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  });
  const result: PathCommand[] = [];
  for (let n = 0; n < parts; n++) {
    const a = theta1 + n * step;
    const b = a + step;
    const p0 = point(a);
    const p3 = n === parts - 1 ? { x: x2, y: y2 } : point(b);
    const d0 = derivative(a);
    const d3 = derivative(b);
    result.push([
      'C',
      p0.x + k * d0.x,
      p0.y + k * d0.y,
      p3.x - k * d3.x,
      p3.y - k * d3.y,
      p3.x,
      p3.y,
    ]);
  }
  return result;
}

/** Una figura leída de un SVG: su path y cómo se pinta. */
export interface SvgShape {
  readonly commands: PathCommand[];
  readonly fillRule: FillRule;
  /** Color de relleno (`#rrggbb` o `#rgb`), `none` o sin dato (negro, como en SVG). */
  readonly fill: string | undefined;
  readonly stroke: string | undefined;
  readonly strokeWidth: number | undefined;
}

/**
 * Figuras de un texto SVG: `<path>`, `<rect>`, `<circle>`, `<ellipse>`, `<line>`,
 * `<polyline>` y `<polygon>`. También acepta un `d` suelto. Ignora transformaciones y
 * estilos CSS (se pega la forma; el estilo se puede rehacer en el panel).
 */
export function parseSvg(text: string): SvgShape[] {
  const source = text.trim();
  if (!source.includes('<')) {
    const commands = parseSvgPath(source);
    return commands.length > 1
      ? [
          {
            commands,
            fillRule: 'nonzero',
            fill: undefined,
            stroke: undefined,
            strokeWidth: undefined,
          },
        ]
      : [];
  }
  const shapes: SvgShape[] = [];
  for (const match of source.matchAll(
    /<(path|rect|circle|ellipse|line|polyline|polygon)\b([^>]*)>/gi,
  )) {
    const tag = (match[1] as string).toLowerCase();
    const attrs = attributes(match[2] ?? '');
    const num = (name: string, fallback = 0) => {
      const value = Number.parseFloat(attrs[name] ?? '');
      return Number.isFinite(value) ? value : fallback;
    };
    let commands: PathCommand[] = [];
    switch (tag) {
      case 'path':
        commands = parseSvgPath(attrs.d ?? '');
        break;
      case 'rect': {
        const [x, y, w, h] = [num('x'), num('y'), num('width'), num('height')];
        if (w > 0 && h > 0) {
          commands = [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
        }
        break;
      }
      case 'circle':
      case 'ellipse': {
        const rx = tag === 'circle' ? num('r') : num('rx');
        const ry = tag === 'circle' ? num('r') : num('ry');
        const [cx, cy] = [num('cx'), num('cy')];
        if (rx > 0 && ry > 0) {
          commands = [
            ['M', cx + rx, cy],
            ...arcToCubics(cx + rx, cy, rx, ry, 0, false, true, cx - rx, cy),
            ...arcToCubics(cx - rx, cy, rx, ry, 0, false, true, cx + rx, cy),
            ['Z'],
          ];
        }
        break;
      }
      case 'line':
        commands = [
          ['M', num('x1'), num('y1')],
          ['L', num('x2'), num('y2')],
        ];
        break;
      case 'polyline':
      case 'polygon': {
        const values = (attrs.points ?? '')
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        for (let k = 0; k + 1 < values.length; k += 2) {
          commands.push([k === 0 ? 'M' : 'L', values[k] as number, values[k + 1] as number]);
        }
        if (tag === 'polygon' && commands.length > 0) commands.push(['Z']);
        break;
      }
    }
    if (commands.length < 2) continue;
    const style = styleAttributes(attrs.style ?? '');
    const fill = style.fill ?? attrs.fill;
    shapes.push({
      commands,
      fillRule: (style['fill-rule'] ?? attrs['fill-rule']) === 'evenodd' ? 'evenodd' : 'nonzero',
      fill: tag === 'line' || tag === 'polyline' ? (fill ?? 'none') : fill,
      stroke: style.stroke ?? attrs.stroke,
      strokeWidth:
        Number.parseFloat(style['stroke-width'] ?? attrs['stroke-width'] ?? '') || undefined,
    });
  }
  return shapes;
}

function attributes(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of text.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    result[(match[1] as string).toLowerCase()] = match[2] ?? match[3] ?? '';
  }
  return result;
}

function styleAttributes(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of text.split(';')) {
    const [key, value] = part.split(':');
    if (key && value) result[key.trim().toLowerCase()] = value.trim();
  }
  return result;
}

/** Color de SVG (`#rgb`, `#rrggbb`, `black`, `white`, `currentColor`) a canales de 0 a 1. */
export function parseSvgColor(
  value: string | undefined,
): { r: number; g: number; b: number } | undefined {
  if (value === undefined) return { r: 0, g: 0, b: 0 };
  const text = value.trim().toLowerCase();
  if (text === 'none' || text === 'transparent') return undefined;
  if (text === 'black' || text === 'currentcolor') return { r: 0, g: 0, b: 0 };
  if (text === 'white') return { r: 1, g: 1, b: 1 };
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) {
    const [r, g, b] = short.slice(1).map((h) => Number.parseInt(`${h}${h}`, 16) / 255) as [
      number,
      number,
      number,
    ];
    return { r, g, b };
  }
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(text);
  if (long) {
    const [r, g, b] = long.slice(1).map((h) => Number.parseInt(h, 16) / 255) as [
      number,
      number,
      number,
    ];
    return { r, g, b };
  }
  return { r: 0, g: 0, b: 0 };
}
