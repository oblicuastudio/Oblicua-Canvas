import { z } from 'zod';
import { registry } from './primitives';

export const LineHeight = z
  .discriminatedUnion('unit', [
    z.object({ unit: z.literal('auto') }),
    z.object({ unit: z.literal('px'), value: z.number().positive() }),
    z.object({ unit: z.literal('percent'), value: z.number().positive() }),
  ])
  .register(registry, { id: 'LineHeight', description: 'Interlineado.' });

export const LetterSpacing = z
  .object({
    unit: z.enum(['px', 'percent']),
    value: z.number(),
  })
  .register(registry, { id: 'LetterSpacing', description: 'Espaciado entre letras.' });

export const TextStyle = z
  .object({
    fontFamily: z.string().min(1).default('Manrope'),
    fontWeight: z.int().min(1).max(1000).default(400),
    fontStyle: z.enum(['normal', 'italic']).default('normal'),
    fontSize: z.number().positive().default(16),
    lineHeight: LineHeight.default(() => ({ unit: 'auto' as const })),
    letterSpacing: LetterSpacing.default(() => ({ unit: 'px' as const, value: 0 })),
    textAlign: z.enum(['left', 'center', 'right', 'justify']).default('left'),
    verticalAlign: z.enum(['top', 'center', 'bottom']).default('top'),
    textDecoration: z.enum(['none', 'underline', 'strikethrough']).default('none'),
    textCase: z.enum(['original', 'upper', 'lower', 'title']).default('original'),
  })
  .register(registry, { id: 'TextStyle', description: 'Estilo tipográfico de un texto.' });

export type LineHeight = z.output<typeof LineHeight>;
export type LetterSpacing = z.output<typeof LetterSpacing>;
export type TextStyle = z.output<typeof TextStyle>;
