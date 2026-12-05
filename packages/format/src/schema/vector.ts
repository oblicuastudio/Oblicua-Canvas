import { z } from 'zod';
import { finite, Point, registry } from './primitives';

const index = z.int().min(0);

export const VectorVertex = z.object({ x: finite, y: finite }).register(registry, {
  id: 'VectorVertex',
  description: 'Vértice de una red vectorial, en coordenadas locales del nodo.',
});

export const VectorSegment = z
  .object({
    start: index,
    end: index,
    /** Tangente de salida desde `start`, relativa a ese vértice. (0, 0) = recta. */
    tangentStart: Point.default(() => ({ x: 0, y: 0 })),
    /** Tangente de llegada a `end`, relativa a ese vértice. */
    tangentEnd: Point.default(() => ({ x: 0, y: 0 })),
  })
  .register(registry, {
    id: 'VectorSegment',
    description:
      'Segmento entre dos vértices (índices). Las tangentes son relativas a cada vértice; (0, 0) es una recta.',
  });

export const VectorRegion = z
  .object({
    windingRule: z.enum(['nonzero', 'evenodd']).default('nonzero'),
    /** Cada bucle es una lista ordenada de índices de segmentos que se cierra sobre sí misma. */
    loops: z.array(z.array(index).min(1)),
  })
  .register(registry, {
    id: 'VectorRegion',
    description: 'Región rellena: uno o más bucles cerrados de segmentos.',
  });

export const VectorNetwork = z
  .object({
    vertices: z.array(VectorVertex).default(() => []),
    segments: z.array(VectorSegment).default(() => []),
    regions: z.array(VectorRegion).default(() => []),
  })
  .register(registry, {
    id: 'VectorNetwork',
    description:
      'Red vectorial: vértices, segmentos y regiones. Un path SVG es una red cuyos vértices tienen como máximo dos segmentos.',
  });

export type VectorVertex = z.output<typeof VectorVertex>;
export type VectorSegment = z.output<typeof VectorSegment>;
export type VectorRegion = z.output<typeof VectorRegion>;
export type VectorNetwork = z.output<typeof VectorNetwork>;
