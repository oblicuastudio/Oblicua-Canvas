import type { DocumentStore, NodeId } from '@oblicua-canvas/core';
import { jsonEqual, type NodeProps, type Paint } from '@oblicua-canvas/format';
import { type Color as CuloriColor, converter, formatHex, parse, toGamut } from 'culori';

/** Marca de "los nodos seleccionados tienen valores distintos". */
export const MIXED = Symbol('mixto');
export type Mixed<T> = T | typeof MIXED;

/**
 * Valor común de una propiedad en varios nodos: el valor si todos coinciden, `MIXED` si
 * no, y `undefined` si ninguno la tiene.
 */
export function commonValue<T>(
  doc: DocumentStore,
  ids: readonly NodeId[],
  read: (node: NodeProps) => T | undefined,
): Mixed<T> | undefined {
  let found: { value: T } | undefined;
  for (const id of ids) {
    const node = doc.get(id);
    if (!node) continue;
    const value = read(node);
    if (value === undefined) continue;
    if (!found) found = { value };
    else if (!jsonEqual(found.value, value)) return MIXED;
  }
  return found?.value;
}

// ── Colores ───────────────────────────────────────────────────────────────────

/** Color del modelo: canales de 0 a 1. */
export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const toOklchMode = converter('oklch');
const toRgb = converter('rgb');
const toRgbGamut = toGamut('rgb', 'oklch');

/**
 * Lleva un color a sRGB. Si ya entra, se convierte tal cual (así un HEX vuelve exacto); si
 * no, se acerca a la gama bajando el croma en OKLCH.
 */
function toSrgb(color: CuloriColor) {
  const rgb = toRgb(color);
  // Los colores del borde de la gama vuelven con restos como -1e-12: siguen adentro.
  const inside = [rgb.r, rgb.g, rgb.b].every((v) => v >= -1e-6 && v <= 1 + 1e-6);
  return inside ? rgb : toRgbGamut(color);
}

/** `#RRGGBB` en mayúsculas (sin alfa: la opacidad va en su propio campo). */
export function toHex(color: RGBA): string {
  return formatHex({ mode: 'rgb', r: color.r, g: color.g, b: color.b }).toUpperCase();
}

/**
 * Lee un color escrito: `#RGB`, `#RRGGBB`, `#RRGGBBAA`, nombres CSS o funciones CSS
 * (`rgb()`, `oklch()`…). Se lleva a la gama sRGB. `undefined` si no se entiende.
 */
export function parseColor(text: string, fallbackAlpha = 1): RGBA | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const bare = /^[0-9a-f]{3,8}$/i.test(trimmed) ? `#${trimmed}` : trimmed;
  const parsed = parse(bare);
  if (!parsed) return undefined;
  const rgb = toSrgb(parsed);
  return {
    r: clamp01(rgb.r),
    g: clamp01(rgb.g),
    b: clamp01(rgb.b),
    a: clamp01(parsed.alpha ?? fallbackAlpha),
  };
}

export interface Oklch {
  /** Luminosidad, de 0 a 1. */
  l: number;
  /** Croma, de 0 a ~0,4. */
  c: number;
  /** Tono en grados (0 a 360). */
  h: number;
}

export function toOklch(color: RGBA): Oklch {
  const value = toOklchMode({ mode: 'rgb', r: color.r, g: color.g, b: color.b });
  return { l: value.l, c: value.c, h: Number.isFinite(value.h) ? (value.h ?? 0) : 0 };
}

/** Color desde OKLCH, llevado a la gama sRGB (los que no entran se acercan bajando el croma). */
export function fromOklch(value: Oklch, alpha: number): RGBA {
  const rgb = toSrgb({ mode: 'oklch', l: value.l, c: value.c, h: value.h });
  return { r: clamp01(rgb.r), g: clamp01(rgb.g), b: clamp01(rgb.b), a: clamp01(alpha) };
}

// ── Pinturas ──────────────────────────────────────────────────────────────────

export type PaintKind = 'solid' | Exclude<Paint['type'], 'solid'>;

export const PAINT_KINDS: readonly PaintKind[] = [
  'solid',
  'linear-gradient',
  'radial-gradient',
  'angular-gradient',
  'diamond-gradient',
  'image',
];

export type GradientPaintValue = Extract<Paint, { stops: unknown }>;

/** Gris de una imagen cuando se la convierte a color (como Figma). */
const IMAGE_GRAY: RGBA = { r: 0.851, g: 0.851, b: 0.851, a: 1 };

/**
 * Color representativo de una pintura (el de un sólido; la primera parada de un gradiente;
 * un gris para una imagen).
 */
export function paintColor(paint: Paint): RGBA {
  if (paint.type === 'image') return { ...IMAGE_GRAY };
  const color =
    paint.type === 'solid' ? paint.color : (paint.stops[0]?.color ?? paint.stops[1]?.color);
  return { r: color?.r ?? 0, g: color?.g ?? 0, b: color?.b ?? 0, a: color?.a ?? 1 };
}

/**
 * Cambia el tipo de una pintura conservando lo que se pueda: de sólido a gradiente, del
 * color a su versión transparente; de gradiente a sólido, el color de la primera parada.
 */
export function convertPaint(paint: Paint, kind: PaintKind): Paint {
  const common = { opacity: paint.opacity, visible: paint.visible, blendMode: paint.blendMode };
  // A imagen se pasa eligiendo una (ver `toImagePaint`): sin ella no hay qué mostrar.
  if (kind === paint.type || kind === 'image') return paint;
  if (kind === 'solid') return { type: 'solid', color: paintColor(paint), ...common };
  const color = paintColor(paint);
  const stops =
    paint.type === 'solid' || paint.type === 'image'
      ? [
          { position: 0, color: { ...color } },
          { position: 1, color: { ...color, a: 0 } },
        ]
      : paint.stops;
  const transform = paint.type === 'solid' ? ([1, 0, 0, 1, 0, 0] as const) : paint.transform;
  return { type: kind, stops, transform: [...transform], ...common };
}

/** Pasa una pintura a imagen (o cambia su imagen), conservando opacidad, fusión y ajustes. */
export function toImagePaint(
  paint: Paint,
  image: { asset: string; width: number; height: number },
): Paint {
  return {
    type: 'image',
    asset: image.asset,
    imageSize: { width: image.width, height: image.height },
    scaleMode: paint.type === 'image' ? paint.scaleMode : 'fill',
    transform: paint.type === 'image' ? paint.transform : [1, 0, 0, 1, 0, 0],
    scale: paint.type === 'image' ? paint.scale : 1,
    filters: paint.type === 'image' ? paint.filters : { exposure: 0, contrast: 0, saturation: 0 },
    opacity: paint.opacity,
    visible: paint.visible,
    blendMode: paint.blendMode,
  };
}

/** Pintura sólida nueva, como la que agrega el botón "+". */
export function defaultPaint(color: RGBA = { r: 0.851, g: 0.851, b: 0.851, a: 1 }): Paint {
  return { type: 'solid', color, opacity: 1, visible: true, blendMode: 'normal' };
}

/** Agrega una parada al gradiente, en el medio del tramo más largo. */
export function addStop(paint: GradientPaintValue): typeof paint {
  const stops = [...paint.stops].sort((a, b) => a.position - b.position);
  let best = 0;
  for (let i = 1; i < stops.length - 1; i++) {
    const gap = (stops[i + 1]?.position ?? 1) - (stops[i]?.position ?? 0);
    const bestGap = (stops[best + 1]?.position ?? 1) - (stops[best]?.position ?? 0);
    if (gap > bestGap) best = i;
  }
  const left = stops[best];
  const right = stops[best + 1] ?? left;
  if (!left || !right) return paint;
  const t = 0.5;
  const mix = (a: number, b: number) => a + (b - a) * t;
  const stop = {
    position: mix(left.position, right.position),
    color: {
      r: mix(left.color.r, right.color.r),
      g: mix(left.color.g, right.color.g),
      b: mix(left.color.b, right.color.b),
      a: mix(left.color.a, right.color.a),
    },
  };
  return { ...paint, stops: [...stops.slice(0, best + 1), stop, ...stops.slice(best + 1)] };
}

/** Quita una parada (un gradiente necesita al menos dos). */
export function removeStop(paint: GradientPaintValue, index: number): typeof paint {
  if (paint.stops.length <= 2) return paint;
  return { ...paint, stops: paint.stops.filter((_, i) => i !== index) };
}
