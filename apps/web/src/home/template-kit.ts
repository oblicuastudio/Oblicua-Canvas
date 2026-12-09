/**
 * Piezas para armar plantillas en código (rectángulos, elipses, textos, marcos y el archivo).
 */
import { createId } from '@oblicua-canvas/core';
import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';

export type Json = Record<string, unknown>;
export type Rgb = { r: number; g: number; b: number; a: number };

export const hex = (value: string, a = 1): Rgb => {
  const n = Number.parseInt(value.replace('#', ''), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a };
};
const solid = (color: Rgb) => [{ type: 'solid', color }];
const at = (x: number, y: number) => [1, 0, 0, 1, x, y];

export function rect(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Rgb,
  radius = 0,
): Json {
  return {
    id: createId(),
    type: 'rectangle',
    name,
    transform: at(x, y),
    size: { width: w, height: h },
    fills: solid(color),
    cornerRadius: radius,
  };
}

export function ellipse(name: string, x: number, y: number, d: number, color: Rgb): Json {
  return {
    id: createId(),
    type: 'ellipse',
    name,
    transform: at(x, y),
    size: { width: d, height: d },
    fills: solid(color),
  };
}

export function text(
  characters: string,
  x: number,
  y: number,
  width: number,
  options: { size?: number; weight?: number; color?: Rgb; align?: string; family?: string } = {},
): Json {
  const size = options.size ?? 16;
  return {
    id: createId(),
    type: 'text',
    name: characters.split('\n')[0]?.slice(0, 40) ?? '',
    transform: at(x, y),
    size: { width, height: Math.ceil(size * 1.3) * characters.split('\n').length },
    fills: solid(options.color ?? hex('#16131c')),
    characters,
    style: {
      fontFamily: options.family ?? 'Manrope',
      fontWeight: options.weight ?? 400,
      fontSize: size,
      textAlign: options.align ?? 'left',
    },
    autoResize: 'height',
  };
}

export function frame(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: Rgb,
  children: Json[],
): Json {
  return {
    id: createId(),
    type: 'frame',
    name,
    transform: at(x, y),
    size: { width: w, height: h },
    fills: solid(fill),
    clipsContent: true,
    children,
  };
}

export function file(
  name: string,
  pageName: string,
  frames: Json[],
  background = hex('#1a1820'),
): OblicuaFile {
  return OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    generator: 'Oblicua Canvas (plantilla)',
    document: {
      id: createId(),
      type: 'document',
      name,
      children: [{ id: createId(), type: 'page', name: pageName, background, children: frames }],
    },
  });
}
