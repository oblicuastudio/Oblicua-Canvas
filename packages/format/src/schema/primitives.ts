import { z } from 'zod';

/**
 * Registro de metadatos del esquema (nombres y descripciones para el JSON Schema).
 * Es propio del paquete para no tocar el registro global de Zod de quien nos use.
 */
export const registry = z.registry<{ id?: string; title?: string; description: string }>();

/** Número finito (JSON no admite infinitos ni NaN; Zod 4 ya los rechaza). */
export const finite = z.number();

/** Valor entre 0 y 1. */
export const unit = z.number().min(0).max(1);

/** Identificador de nodo. Oblicua Canvas genera 12 caracteres base62; se aceptan otros para importar. */
export const Id = z
  .string()
  .regex(/^[0-9A-Za-z_-]{1,64}$/, 'Identificador inválido: de 1 a 64 caracteres [0-9A-Za-z_-]')
  .register(registry, {
    id: 'Id',
    description: 'Identificador único del nodo dentro del documento.',
  });

/** Color con canales entre 0 y 1, en el espacio de color del documento. */
export const Color = z
  .object({
    r: unit,
    g: unit,
    b: unit,
    a: unit.default(1),
  })
  .register(registry, {
    id: 'Color',
    description: 'Color RGBA con canales de 0 a 1, en el espacio de color del documento.',
  });

export const Point = z.object({ x: finite, y: finite }).register(registry, {
  id: 'Point',
  description: 'Punto o vector 2D.',
});

/**
 * Matriz afín 2×3 `[a, b, c, d, e, f]`, con la misma convención que SVG y Canvas:
 * x' = a·x + c·y + e, y' = b·x + d·y + f.
 */
export const Transform = z
  .tuple([finite, finite, finite, finite, finite, finite])
  .register(registry, {
    id: 'Transform',
    description:
      'Matriz afín [a, b, c, d, e, f] relativa al padre: x′ = a·x + c·y + e, y′ = b·x + d·y + f.',
  });

/** Matriz identidad nueva (cada llamada devuelve una copia). */
export function identity(): z.output<typeof Transform> {
  return [1, 0, 0, 1, 0, 0];
}

export const Size = z
  .object({
    width: z.number().min(0),
    height: z.number().min(0),
  })
  .register(registry, { id: 'Size', description: 'Tamaño en unidades del documento (px).' });

export const BlendMode = z
  .enum([
    'pass-through',
    'normal',
    'multiply',
    'screen',
    'overlay',
    'darken',
    'lighten',
    'color-dodge',
    'color-burn',
    'hard-light',
    'soft-light',
    'difference',
    'exclusion',
    'hue',
    'saturation',
    'color',
    'luminosity',
  ])
  .register(registry, { id: 'BlendMode', description: 'Modo de fusión.' });

export type Color = z.output<typeof Color>;
export type Point = z.output<typeof Point>;
export type Transform = z.output<typeof Transform>;
export type Size = z.output<typeof Size>;
export type BlendMode = z.output<typeof BlendMode>;
