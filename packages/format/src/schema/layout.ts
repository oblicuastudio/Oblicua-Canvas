import { z } from 'zod';
import { registry } from './primitives';

const Padding = z.object({
  top: z.number().min(0).default(0),
  right: z.number().min(0).default(0),
  bottom: z.number().min(0).default(0),
  left: z.number().min(0).default(0),
});

/**
 * Pista de una grilla (desde 1.7): un ancho fijo en px, `auto` (lo que pide su contenido) o
 * una fracción del espacio que sobra (`"1fr"`), como en CSS.
 */
export const GridTrack = z
  .union([z.number().min(0), z.literal('auto'), z.string().regex(/^\d+(\.\d+)?fr$/)])
  .register(registry, { id: 'GridTrack', description: 'Pista de grilla: px, "auto" o "Nfr".' });

/** Lugar de un hijo en la grilla: línea de inicio (desde 1) y cuántas pistas ocupa. */
export const GridPlacement = z
  .object({ start: z.int().min(1), span: z.int().min(1).default(1) })
  .register(registry, {
    id: 'GridPlacement',
    description: 'Línea de inicio y cantidad de pistas.',
  });

export const AutoLayout = z
  .object({
    /** `grid` desde 1.7: los hijos van en las celdas de `columns` × `rows`. */
    mode: z.enum(['horizontal', 'vertical', 'grid']),
    /** Espacio entre hijos en el eje principal. */
    gap: z.number().default(0),
    padding: Padding.prefault({}),
    primaryAlign: z.enum(['start', 'center', 'end', 'space-between']).default('start'),
    counterAlign: z.enum(['start', 'center', 'end']).default('start'),
    wrap: z.boolean().default(false),
    /** Espacio entre filas (o columnas) cuando se acomodan en varias. */
    counterGap: z.number().default(0),
    /** Grilla (desde 1.7): columnas y filas. Las filas que falten se agregan en `auto`. */
    columns: z.array(GridTrack).default(() => []),
    rows: z.array(GridTrack).default(() => []),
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
    /** En una grilla (desde 1.7): columna y fila; sin ellas, el siguiente lugar libre. */
    gridColumn: GridPlacement.optional(),
    gridRow: GridPlacement.optional(),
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
export type GridTrack = z.output<typeof GridTrack>;
export type GridPlacement = z.output<typeof GridPlacement>;
export type LayoutChild = z.output<typeof LayoutChild>;
export type Constraints = z.output<typeof Constraints>;
