import type { Matrix } from '@oblicua-canvas/core';
import type { BlendMode as OblicuaBlendMode } from '@oblicua-canvas/format';
import type { PathCommand, PathData } from '@oblicua-canvas/vector';
import type { BlendMode, CanvasKit, InputRRect, Path, StrokeCap, StrokeJoin } from 'canvaskit-wasm';
import type { RGBA, SceneGeometry, SceneStroke } from '../scene/types';

/** Matriz afín `[a, b, c, d, e, f]` como matriz 3×3 de Skia (por filas). */
export function toSkMatrix(m: Matrix): number[] {
  return [m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1];
}

export function toSkColor(ck: CanvasKit, color: RGBA, alpha = 1): Float32Array {
  return ck.Color4f(color.r, color.g, color.b, color.a * alpha);
}

/** Modos de fusión que obligan a dibujar en una capa aparte. */
export function isolates(mode: OblicuaBlendMode): boolean {
  return mode !== 'normal' && mode !== 'pass-through';
}

export function toSkBlendMode(ck: CanvasKit, mode: OblicuaBlendMode): BlendMode {
  const modes = ck.BlendMode;
  switch (mode) {
    case 'pass-through':
    case 'normal':
      return modes.SrcOver;
    case 'multiply':
      return modes.Multiply;
    case 'screen':
      return modes.Screen;
    case 'overlay':
      return modes.Overlay;
    case 'darken':
      return modes.Darken;
    case 'lighten':
      return modes.Lighten;
    case 'color-dodge':
      return modes.ColorDodge;
    case 'color-burn':
      return modes.ColorBurn;
    case 'hard-light':
      return modes.HardLight;
    case 'soft-light':
      return modes.SoftLight;
    case 'difference':
      return modes.Difference;
    case 'exclusion':
      return modes.Exclusion;
    case 'hue':
      return modes.Hue;
    case 'saturation':
      return modes.Saturation;
    case 'color':
      return modes.Color;
    case 'luminosity':
      return modes.Luminosity;
  }
}

export function toSkCap(ck: CanvasKit, cap: SceneStroke['cap']): StrokeCap {
  return cap === 'round'
    ? ck.StrokeCap.Round
    : cap === 'square'
      ? ck.StrokeCap.Square
      : ck.StrokeCap.Butt;
}

export function toSkJoin(ck: CanvasKit, join: SceneStroke['join']): StrokeJoin {
  return join === 'round'
    ? ck.StrokeJoin.Round
    : join === 'bevel'
      ? ck.StrokeJoin.Bevel
      : ck.StrokeJoin.Miter;
}

/** Path de Skia a partir de comandos neutrales. Devuelve `undefined` si queda vacío. */
export function toSkPath(
  ck: CanvasKit,
  commands: readonly PathCommand[],
  fillRule: PathData['fillRule'] = 'nonzero',
): Path | undefined {
  if (commands.length === 0) return undefined;
  const flat: number[] = [];
  for (const command of commands) {
    switch (command[0]) {
      case 'M':
        flat.push(ck.MOVE_VERB, command[1], command[2]);
        break;
      case 'L':
        flat.push(ck.LINE_VERB, command[1], command[2]);
        break;
      case 'C':
        flat.push(
          ck.CUBIC_VERB,
          command[1],
          command[2],
          command[3],
          command[4],
          command[5],
          command[6],
        );
        break;
      case 'Z':
        flat.push(ck.CLOSE_VERB);
        break;
    }
  }
  const path = ck.Path.MakeFromCmds(flat);
  if (!path) return undefined;
  path.setFillType(fillRule === 'evenodd' ? ck.FillType.EvenOdd : ck.FillType.Winding);
  return path;
}

/** Rectángulo redondeado de Skia: `[izq, arriba, der, abajo, rx/ry de cada esquina]`. */
export function toSkRRect(geometry: Extract<SceneGeometry, { kind: 'rect' }>): InputRRect {
  const [tl, tr, br, bl] = geometry.radii;
  return new Float32Array([0, 0, geometry.width, geometry.height, tl, tl, tr, tr, br, br, bl, bl]);
}

export function hasRadii(geometry: Extract<SceneGeometry, { kind: 'rect' }>): boolean {
  return geometry.radii.some((radius) => radius > 0);
}
