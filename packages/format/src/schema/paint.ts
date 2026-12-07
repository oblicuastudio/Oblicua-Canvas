import { z } from 'zod';
import { BlendMode, Color, identity, registry, Transform, unit } from './primitives';

const paintBase = {
  opacity: unit.default(1),
  visible: z.boolean().default(true),
  blendMode: BlendMode.default('normal'),
};

export const SolidPaint = z
  .object({
    type: z.literal('solid'),
    color: Color,
    ...paintBase,
  })
  .register(registry, { id: 'SolidPaint', description: 'Relleno o trazo de color sólido.' });

export const ColorStop = z
  .object({
    position: unit,
    color: Color,
  })
  .register(registry, { id: 'ColorStop', description: 'Parada de color de un gradiente.' });

export const GradientPaint = z
  .object({
    type: z.enum(['linear-gradient', 'radial-gradient', 'angular-gradient', 'diamond-gradient']),
    stops: z.array(ColorStop).min(2),
    /**
     * Ubica el gradiente en el espacio normalizado del nodo (0..1). Con la identidad,
     * un gradiente lineal va de (0, 0,5) a (1, 0,5).
     */
    transform: Transform.default(identity),
    ...paintBase,
  })
  .register(registry, {
    id: 'GradientPaint',
    description:
      'Gradiente. `transform` lo ubica en el espacio normalizado del nodo (0..1); con la identidad, un gradiente lineal va de (0, 0,5) a (1, 0,5).',
  });

/**
 * Clave de un asset: el SHA-256 de sus bytes en hexadecimal (64 caracteres). Es la misma en
 * todos los documentos: una imagen pegada dos veces se guarda una sola vez.
 */
export const AssetKey = z
  .string()
  .regex(/^[0-9a-f]{64}$/, 'La clave de un asset es su SHA-256 en hexadecimal')
  .register(registry, {
    id: 'AssetKey',
    description: 'SHA-256 (hexadecimal) de los bytes del asset.',
  });

export const ImageFilters = z
  .object({
    /** De -1 a 1; 0 no cambia nada. */
    exposure: z.number().min(-1).max(1).default(0),
    contrast: z.number().min(-1).max(1).default(0),
    saturation: z.number().min(-1).max(1).default(0),
  })
  .register(registry, {
    id: 'ImageFilters',
    description: 'Ajustes de una imagen, de -1 a 1 (0 = sin cambios).',
  });

export const ImagePaint = z
  .object({
    type: z.literal('image'),
    asset: AssetKey,
    /** Ancho y alto de la imagen en píxeles (para ubicarla sin decodificarla). */
    imageSize: z.object({ width: z.number().positive(), height: z.number().positive() }),
    /**
     * Cómo ocupa la imagen al nodo, como en Figma: `fill` lo cubre (recortando), `fit` entra
     * entera, `crop` usa `transform` y `tile` la repite a la escala `scale`.
     */
    scaleMode: z.enum(['fill', 'fit', 'crop', 'tile']).default('fill'),
    /** Con `crop`: ubica la imagen en el espacio normalizado del nodo (0..1). */
    transform: Transform.default(identity),
    /** Con `tile`: tamaño de cada copia respecto del tamaño de la imagen. */
    scale: z.number().positive().default(1),
    filters: ImageFilters.prefault({}),
    ...paintBase,
  })
  .register(registry, {
    id: 'ImagePaint',
    description: 'Imagen como relleno. Los bytes están en los assets del archivo, por su SHA-256.',
  });

export const Paint = z
  .discriminatedUnion('type', [SolidPaint, GradientPaint, ImagePaint])
  .register(registry, { id: 'Paint', description: 'Pintura de relleno o de trazo.' });

export type SolidPaint = z.output<typeof SolidPaint>;
export type GradientPaint = z.output<typeof GradientPaint>;
export type ImagePaint = z.output<typeof ImagePaint>;
export type ImageFilters = z.output<typeof ImageFilters>;
export type Paint = z.output<typeof Paint>;
