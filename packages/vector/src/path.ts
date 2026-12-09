import { type Matrix, type Rect, rectFromPoints, type Vec2 } from '@oblicua-canvas/core';

/**
 * Comando de un path, en coordenadas locales del nodo. Es la representación neutral que
 * usan el render y la exportación (sin tipos de Skia ni de SVG):
 *
 * - `M x y`: empieza un subpath.
 * - `L x y`: recta hasta (x, y).
 * - `C x1 y1 x2 y2 x y`: curva Bézier cúbica con dos puntos de control.
 * - `Z`: cierra el subpath con una recta hasta su inicio.
 */
export type PathCommand =
  | readonly ['M', number, number]
  | readonly ['L', number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['Z'];

export type FillRule = 'nonzero' | 'evenodd';

/** Path con su regla de relleno. */
export interface PathData {
  readonly commands: readonly PathCommand[];
  readonly fillRule: FillRule;
}

/**
 * Caja que contiene el path, incluidos los puntos de control de las curvas: es conservadora
 * (puede ser un poco más grande que la curva real), que es lo que hace falta para descartar.
 */
export function pathBounds(commands: readonly PathCommand[]): Rect | undefined {
  const points: Vec2[] = [];
  for (const command of commands) {
    switch (command[0]) {
      case 'M':
      case 'L':
        points.push({ x: command[1], y: command[2] });
        break;
      case 'C':
        points.push(
          { x: command[1], y: command[2] },
          { x: command[3], y: command[4] },
          { x: command[5], y: command[6] },
        );
        break;
      case 'Z':
        break;
    }
  }
  return rectFromPoints(points);
}

/** Aplica una matriz a todos los puntos del path. */
export function transformPath(m: Matrix, commands: readonly PathCommand[]): PathCommand[] {
  const x = (px: number, py: number) => m[0] * px + m[2] * py + m[4];
  const y = (px: number, py: number) => m[1] * px + m[3] * py + m[5];
  return commands.map((command): PathCommand => {
    if (command[0] === 'M' || command[0] === 'L') {
      return [command[0], x(command[1], command[2]), y(command[1], command[2])];
    }
    if (command[0] === 'C') {
      return [
        'C',
        x(command[1], command[2]),
        y(command[1], command[2]),
        x(command[3], command[4]),
        y(command[3], command[4]),
        x(command[5], command[6]),
        y(command[5], command[6]),
      ];
    }
    return command;
  });
}

/** Path como texto SVG (`d`), útil para depurar y para la exportación. */
export function pathToSvg(commands: readonly PathCommand[]): string {
  return commands.map((command) => command.join(' ')).join(' ');
}
