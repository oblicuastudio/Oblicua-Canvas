import { z } from 'zod';
import { BlendMode, Color, Point, registry } from './primitives';

const shadow = {
  color: Color.default(() => ({ r: 0, g: 0, b: 0, a: 0.25 })),
  offset: Point.default(() => ({ x: 0, y: 4 })),
  /** Radio de desenfoque, en px (como Figma). */
  radius: z.number().min(0).default(4),
  /** Cuánto crece (o se achica) la sombra antes de desenfocarse. */
  spread: z.number().default(0),
  visible: z.boolean().default(true),
  blendMode: BlendMode.default('normal'),
};

export const DropShadowEffect = z
  .object({ type: z.literal('drop-shadow'), ...shadow })
  .register(registry, { id: 'DropShadowEffect', description: 'Sombra exterior.' });

export const InnerShadowEffect = z
  .object({ type: z.literal('inner-shadow'), ...shadow })
  .register(registry, { id: 'InnerShadowEffect', description: 'Sombra interior.' });

export const BlurEffect = z
  .object({
    type: z.enum(['layer-blur', 'background-blur']),
    radius: z.number().min(0).default(4),
    visible: z.boolean().default(true),
  })
  .register(registry, {
    id: 'BlurEffect',
    description:
      'Desenfoque de la capa (`layer-blur`) o de lo que está detrás de ella (`background-blur`).',
  });

export const Effect = z
  .discriminatedUnion('type', [DropShadowEffect, InnerShadowEffect, BlurEffect])
  .register(registry, { id: 'Effect', description: 'Efecto de una capa.' });

export type DropShadowEffect = z.output<typeof DropShadowEffect>;
export type InnerShadowEffect = z.output<typeof InnerShadowEffect>;
export type BlurEffect = z.output<typeof BlurEffect>;
export type Effect = z.output<typeof Effect>;
