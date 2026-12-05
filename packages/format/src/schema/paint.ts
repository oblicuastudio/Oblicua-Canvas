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

export const Paint = z
  .discriminatedUnion('type', [SolidPaint, GradientPaint])
  .register(registry, { id: 'Paint', description: 'Pintura de relleno o de trazo.' });

export type SolidPaint = z.output<typeof SolidPaint>;
export type GradientPaint = z.output<typeof GradientPaint>;
export type Paint = z.output<typeof Paint>;
