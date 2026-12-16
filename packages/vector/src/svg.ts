import { exactPathBounds } from './bezier';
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
  /** Puntas y esquinas del trazo (`butt` y `miter` si no hay dato, como en SVG). */
  readonly strokeCap?: 'round' | 'square';
  readonly strokeJoin?: 'round' | 'bevel';
  /** De 0 a 1; sin dato, 1. */
  readonly opacity?: number;
  readonly fillOpacity?: number;
  readonly strokeOpacity?: number;
  /** Degradados; `fill` y `stroke` traen su primer color, por si no se pueden ubicar. */
  readonly fillGradient?: SvgGradient;
  readonly strokeGradient?: SvgGradient;
}

export interface SvgGradient {
  readonly kind: 'linear' | 'radial';
  readonly stops: readonly {
    readonly position: number;
    readonly color: { r: number; g: number; b: number; a: number };
  }[];
  /**
   * Del espacio del formato `.ocanvas` (lineal de (0, 0,5) a (1, 0,5); radial centrado en
   * (0,5, 0,5) con radio 0,5) a las coordenadas de la figura.
   */
  readonly matrix: Affine;
}

/**
 * Figuras de un texto SVG: `<path>`, `<rect>`, `<circle>`, `<ellipse>`, `<line>`,
 * `<polyline>` y `<polygon>`. También acepta un `d` suelto. El estilo y las
 * transformaciones de los grupos llegan a sus figuras, con sus degradados (ADR 0081). Ignora
 * hojas de estilo, máscaras y recortes.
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
  const gradients = readGradients(source);
  const stack: Inherited[] = [{ style: {}, matrix: IDENTITY, opacity: 1 }];
  /** Profundidad dentro de `<defs>`, máscaras y demás: lo de adentro no se dibuja. */
  let hidden = 0;
  for (const match of source
    .replace(/<!--[\s\S]*?-->/g, '')
    .matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g)) {
    const closing = match[1] === '/';
    const tag = (match[2] as string).toLowerCase();
    const selfClosing = (match[3] ?? '').trimEnd().endsWith('/');
    if (HIDDEN_TAGS.has(tag)) {
      if (closing) hidden = Math.max(0, hidden - 1);
      else if (!selfClosing) hidden++;
      continue;
    }
    if (hidden > 0) continue;
    const isGroup = tag === 'g' || tag === 'svg' || tag === 'a';
    if (closing) {
      if (isGroup && stack.length > 1) stack.pop();
      continue;
    }
    if (!isGroup && !SHAPE_TAGS.has(tag)) continue;
    const attrs = attributes(match[3] ?? '');
    const current = inherit(stack.at(-1) as Inherited, attrs);
    if (isGroup) {
      if (!selfClosing) stack.push(current);
      continue;
    }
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
          const given = attrs.rx ?? attrs.ry;
          const rx = Math.min(given === undefined ? 0 : num('rx', num('ry')), w / 2);
          const ry = Math.min(given === undefined ? 0 : num('ry', num('rx')), h / 2);
          commands = rx > 0 && ry > 0 ? roundedRect(x, y, w, h, rx, ry) : rect(x, y, w, h);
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
    const { style, matrix, opacity } = current;
    const read = (value: string | undefined) => {
      const id = /^url\(\s*['"]?#([^'")\s]+)/.exec(value ?? '')?.[1];
      const source = id === undefined ? undefined : gradients.get(id);
      if (!source) return { color: id === undefined ? value : 'none', gradient: undefined };
      return { color: source.color, gradient: placeGradient(source, commands, matrix) };
    };
    const alpha = (key: string) => {
      const value = Number.parseFloat(style[key] ?? '');
      return Number.isFinite(value) && value < 1 ? Math.max(0, value) : undefined;
    };
    const [fillPaint, strokePaint] = [read(style.fill), read(style.stroke)];
    const [fillOpacity, strokeOpacity] = [alpha('fill-opacity'), alpha('stroke-opacity')];
    const fill = fillPaint.color;
    const width = Number.parseFloat(style['stroke-width'] ?? '');
    const cap = style['stroke-linecap'];
    const join = style['stroke-linejoin'];
    const [m11, m12, m21, m22] = matrix;
    const scale = Math.sqrt(Math.abs(m11 * m22 - m12 * m21));
    const stroke = strokePaint.color;
    shapes.push({
      commands: matrix === IDENTITY ? commands : transformCommands(commands, matrix),
      fillRule: style['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero',
      fill: tag === 'line' || (tag === 'polyline' && fill === undefined) ? 'none' : fill,
      stroke,
      // Sin dato, un trazo mide 1; en una figura sin trazo no importa.
      strokeWidth: Number.isFinite(width)
        ? width * scale || undefined
        : stroke === undefined || scale === 1
          ? undefined
          : scale,
      ...(cap === 'round' || cap === 'square' ? { strokeCap: cap } : {}),
      ...(join === 'round' || join === 'bevel' ? { strokeJoin: join } : {}),
      ...(opacity < 1 ? { opacity } : {}),
      ...(fillOpacity !== undefined ? { fillOpacity } : {}),
      ...(strokeOpacity !== undefined ? { strokeOpacity } : {}),
      ...(fillPaint.gradient ? { fillGradient: fillPaint.gradient } : {}),
      ...(strokePaint.gradient ? { strokeGradient: strokePaint.gradient } : {}),
    });
  }
  return shapes;
}

/** Agranda o achica figuras: los puntos y el grosor del trazo. */
export function scaleSvgShapes(shapes: readonly SvgShape[], scale: number): SvgShape[] {
  const scaled = (gradient: SvgGradient): SvgGradient => ({
    ...gradient,
    matrix: multiplyAffine([scale, 0, 0, scale, 0, 0], gradient.matrix),
  });
  return shapes.map((shape) => ({
    ...shape,
    commands: transformCommands(shape.commands, [scale, 0, 0, scale, 0, 0]),
    strokeWidth:
      shape.stroke === undefined || shape.stroke === 'none'
        ? shape.strokeWidth
        : (shape.strokeWidth ?? 1) * scale,
    ...(shape.fillGradient ? { fillGradient: scaled(shape.fillGradient) } : {}),
    ...(shape.strokeGradient ? { strokeGradient: scaled(shape.strokeGradient) } : {}),
  }));
}

export type Affine = readonly [number, number, number, number, number, number];
const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

interface Inherited {
  readonly style: Readonly<Record<string, string>>;
  readonly matrix: Affine;
  readonly opacity: number;
}

const SHAPE_TAGS = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const HIDDEN_TAGS = new Set([
  'defs',
  'clippath',
  'mask',
  'symbol',
  'pattern',
  'marker',
  'lineargradient',
  'radialgradient',
]);
/** Propiedades que un grupo les pasa a sus figuras. */
const INHERITED = [
  'fill',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-opacity',
  'stroke-opacity',
];

function inherit(parent: Inherited, attrs: Record<string, string>): Inherited {
  const own = styleAttributes(attrs.style ?? '');
  const style: Record<string, string> = { ...parent.style };
  for (const key of INHERITED) {
    const value = own[key] ?? attrs[key];
    if (value !== undefined && value !== 'inherit') style[key] = value;
  }
  const opacity = Number.parseFloat(own.opacity ?? attrs.opacity ?? '');
  return {
    style,
    matrix: attrs.transform
      ? multiplyAffine(parent.matrix, parseTransform(attrs.transform))
      : parent.matrix,
    opacity: Number.isFinite(opacity)
      ? parent.opacity * Math.min(1, Math.max(0, opacity))
      : parent.opacity,
  };
}

function multiplyAffine(m: Affine, n: Affine): Affine {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Atributo `transform`: matrix, translate, scale, rotate, skewX y skewY, en orden. */
function parseTransform(text: string): Affine {
  let result = IDENTITY;
  for (const match of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const values = (match[2]?.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(
      Number,
    );
    const at = (index: number, fallback = 0) => values[index] ?? fallback;
    let next = IDENTITY;
    switch (match[1]?.toLowerCase()) {
      case 'matrix':
        if (values.length === 6) next = values as unknown as Affine;
        break;
      case 'translate':
        next = [1, 0, 0, 1, at(0), at(1)];
        break;
      case 'scale':
        next = [at(0, 1), 0, 0, at(1, at(0, 1)), 0, 0];
        break;
      case 'rotate': {
        const angle = (at(0) * Math.PI) / 180;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const [cx, cy] = [at(1), at(2)];
        next = [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
        break;
      }
      case 'skewx':
        next = [1, 0, Math.tan((at(0) * Math.PI) / 180), 1, 0, 0];
        break;
      case 'skewy':
        next = [1, Math.tan((at(0) * Math.PI) / 180), 0, 1, 0, 0];
        break;
    }
    result = multiplyAffine(result, next);
  }
  return result;
}

/** Los comandos solo traen pares de coordenadas (M, L, C) o nada (Z). */
function transformCommands(commands: readonly PathCommand[], matrix: Affine): PathCommand[] {
  const [a, b, c, d, e, f] = matrix;
  return commands.map((command) => {
    const result: (string | number)[] = [command[0]];
    for (let i = 1; i + 1 < command.length; i += 2) {
      const [x, y] = [command[i] as number, command[i + 1] as number];
      result.push(a * x + c * y + e, b * x + d * y + f);
    }
    return result as unknown as PathCommand;
  });
}

interface GradientSource {
  readonly kind: SvgGradient['kind'];
  readonly attrs: Readonly<Record<string, string>>;
  readonly stops: SvgGradient['stops'];
  readonly color: string;
}

/** Los degradados del documento, por id (completados con el que apunte su `href`). */
function readGradients(source: string): Map<string, GradientSource> {
  const raw = new Map<
    string,
    { kind: SvgGradient['kind']; attrs: Record<string, string>; stops: SvgGradient['stops'] }
  >();
  for (const match of source.matchAll(
    /<(linearGradient|radialGradient)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi,
  )) {
    const attrs = attributes(match[2] ?? '');
    if (!attrs.id) continue;
    let last = 0;
    const stops = [...(match[3] ?? '').matchAll(/<stop\b([^>]*)>/gi)].map((stop) => {
      const own = attributes(stop[1] ?? '');
      const style = styleAttributes(own.style ?? '');
      const color = style['stop-color'] ?? own['stop-color'];
      const opacity = Number.parseFloat(style['stop-opacity'] ?? own['stop-opacity'] ?? '1');
      // Las paradas no pueden ir para atrás.
      last = Math.max(last, Math.min(1, ratio(own.offset, 0)));
      const value = parseSvgColor(color) ?? { r: 0, g: 0, b: 0 };
      return {
        position: last,
        color: { ...value, a: colorAlpha(color) * (Number.isFinite(opacity) ? opacity : 1) },
      };
    });
    raw.set(attrs.id, {
      kind: (match[1] as string).toLowerCase() === 'lineargradient' ? 'linear' : 'radial',
      attrs,
      stops,
    });
  }
  const result = new Map<string, GradientSource>();
  for (const [id, own] of raw) {
    let { attrs, stops } = own;
    let link = attrs.href ?? attrs['xlink:href'];
    for (let depth = 0; link && depth < 5; depth++) {
      const target = raw.get(link.replace('#', ''));
      if (!target) break;
      attrs = { ...target.attrs, ...attrs };
      if (stops.length === 0) stops = target.stops;
      link = target.attrs.href ?? target.attrs['xlink:href'];
    }
    const first = stops[0];
    const color = first ? toHexColor(first.color) : 'none';
    result.set(id, { kind: own.kind, attrs, stops, color });
  }
  return result;
}

/** Un número o un porcentaje. */
function ratio(text: string | undefined, fallback: number): number {
  const value = Number.parseFloat(text ?? '');
  if (!Number.isFinite(value)) return fallback;
  return text?.trim().endsWith('%') ? value / 100 : value;
}

function toHexColor(color: { r: number; g: number; b: number }): string {
  const hex = (value: number) =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
}

/** Ubica un degradado sobre una figura. `undefined` si tiene un solo color o no se puede. */
function placeGradient(
  source: GradientSource,
  commands: readonly PathCommand[],
  shapeMatrix: Affine,
): SvgGradient | undefined {
  const { attrs, stops, kind } = source;
  if (stops.length < 2) return undefined;
  let space = attrs.gradienttransform ? parseTransform(attrs.gradienttransform) : IDENTITY;
  if (attrs.gradientunits !== 'userSpaceOnUse') {
    const box = exactPathBounds(commands as PathCommand[]);
    if (!box || box.width === 0 || box.height === 0) return undefined;
    space = multiplyAffine([box.width, 0, 0, box.height, box.x, box.y], space);
  }
  const at = (key: string, fallback: number) => ratio(attrs[key], fallback);
  let unit: Affine;
  if (kind === 'linear') {
    const [x1, y1, x2, y2] = [at('x1', 0), at('y1', 0), at('x2', 1), at('y2', 0)];
    const [dx, dy] = [x2 - x1, y2 - y1];
    if (dx === 0 && dy === 0) return undefined;
    unit = [dx, dy, -dy, dx, x1 + dy / 2, y1 - dx / 2];
  } else {
    const radius = at('r', 0.5);
    if (radius <= 0) return undefined;
    unit = [2 * radius, 0, 0, 2 * radius, at('cx', 0.5) - radius, at('cy', 0.5) - radius];
  }
  return { kind, stops, matrix: multiplyAffine(shapeMatrix, multiplyAffine(space, unit)) };
}

function rect(x: number, y: number, w: number, h: number): PathCommand[] {
  return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
}

function roundedRect(
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  ry: number,
): PathCommand[] {
  const corner = (x1: number, y1: number, x2: number, y2: number) =>
    arcToCubics(x1, y1, rx, ry, 0, false, true, x2, y2);
  return [
    ['M', x + rx, y],
    ['L', x + w - rx, y],
    ...corner(x + w - rx, y, x + w, y + ry),
    ['L', x + w, y + h - ry],
    ...corner(x + w, y + h - ry, x + w - rx, y + h),
    ['L', x + rx, y + h],
    ...corner(x + rx, y + h, x, y + h - ry),
    ['L', x, y + ry],
    ...corner(x, y + ry, x + rx, y),
    ['Z'],
  ];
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

const NAMED: Readonly<Record<string, string>> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  lime: '#00ff00',
  blue: '#0000ff',
  yellow: '#ffff00',
  orange: '#ffa500',
  purple: '#800080',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  navy: '#000080',
  teal: '#008080',
  cyan: '#00ffff',
  aqua: '#00ffff',
  magenta: '#ff00ff',
  gold: '#ffd700',
};

/** Transparencia escrita en el color (`rgba(…)`, `#rrggbbaa` o `#rgba`); si no hay, 1. */
export function colorAlpha(value: string | undefined): number {
  const text = (value ?? '').trim().toLowerCase();
  if (text === 'transparent') return 0;
  const hex = /^#(?:[0-9a-f]{6}([0-9a-f]{2})|[0-9a-f]{3}([0-9a-f]))$/.exec(text);
  if (hex) return Number.parseInt(hex[1] ?? `${hex[2]}${hex[2]}`, 16) / 255;
  const parts = /^rgba?\(([^)]*)\)$/
    .exec(text)?.[1]
    ?.split(/[\s,/]+/)
    .filter(Boolean);
  return parts?.[3] === undefined ? 1 : Math.min(1, Math.max(0, ratio(parts[3], 1)));
}

/**
 * Color de SVG (`#rgb`, `#rrggbb`, con o sin transparencia, `rgb(…)`, los nombres más usados y
 * `currentColor`) a canales de 0 a 1. Lo que no se entiende queda negro.
 */
export function parseSvgColor(
  value: string | undefined,
): { r: number; g: number; b: number } | undefined {
  const black = { r: 0, g: 0, b: 0 };
  if (value === undefined) return black;
  const given = value.trim().toLowerCase();
  if (given === 'none' || given === 'transparent') return undefined;
  const text = NAMED[given] ?? given;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(text);
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(text);
  const hex = short ? short.slice(1).map((digit) => digit + digit) : long?.slice(1);
  if (hex) {
    const [r, g, b] = hex.map((pair) => Number.parseInt(pair, 16) / 255);
    return { r: r as number, g: g as number, b: b as number };
  }
  const parts = /^rgba?\(([^)]*)\)$/
    .exec(text)?.[1]
    ?.split(/[\s,/]+/)
    .filter(Boolean);
  if (parts && parts.length >= 3) {
    const [r, g, b] = parts.map((part) => {
      const channel = part.endsWith('%') ? ratio(part, 0) : Number.parseFloat(part) / 255;
      return Number.isFinite(channel) ? Math.min(1, Math.max(0, channel)) : 0;
    });
    return { r: r as number, g: g as number, b: b as number };
  }
  return black;
}
