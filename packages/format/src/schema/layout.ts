import { z } from 'zod';
import { registry } from './primitives';

const Padding = z.object({
  top: z.number().min(0).default(0),
  right: z.number().min(0).default(0),
  bottom: z.number().min(0).default(0),
  left: z.number().min(0).default(0),
});

export const AutoLayout = z
  .object({
    mode: z.enum(['horizontal', 'vertical']),
    /** Espacio entre hijos en el eje principal. */
    gap: z.number().default(0),
    padding: Padding.prefault({}),
    primaryAlign: z.enum(['start', 'center', 'end', 'space-between']).default('start'),
    counterAlign: z.enum(['start', 'center', 'end']).default('start'),
    wrap: z.boolean().default(false),
    /** Espacio entre filas (o columnas) cuando se acomodan en varias. */
    counterGap: z.number().default(0),
    /** Tamaño del marco: fijo, o ajustado a su contenido. */
    sizing: z
      .object({
        horizontal: z.enum(['fixed', 'hug']).default('fixed'),
        vertical: z.enum(['fixed', 'hug']).default('hug'),
      })
      .prefault({}),
  })
  .register(registry, {
    id: 'AutoLayout',
    description: 'Auto-layout de un marco (desde 1.6), como en Figma.',
  });

export const LayoutChild = z
  .object({
    horizontal: z.enum(['fixed', 'hug', 'fill']).default('fixed'),
    vertical: z.enum(['fixed', 'hug', 'fill']).default('fixed'),
    /** Fuera del flujo: se queda donde está (posición absoluta). */
    absolute: z.boolean().default(false),
  })
  .register(registry, {
    id: 'LayoutChild',
    description: 'Cómo se acomoda un hijo dentro de un auto-layout (desde 1.6).',
  });

export const Constraints = z
  .object({
    horizontal: z.enum(['left', 'right', 'center', 'left-right', 'scale']).default('left'),
    vertical: z.enum(['top', 'bottom', 'center', 'top-bottom', 'scale']).default('top'),
  })
  .register(registry, {
    id: 'Constraints',
    description: 'Cómo sigue un hijo al marco cuando este cambia de tamaño (desde 1.6).',
  });

export type AutoLayout = z.output<typeof AutoLayout>;
export type LayoutChild = z.output<typeof LayoutChild>;
export type Constraints = z.output<typeof Constraints>;
