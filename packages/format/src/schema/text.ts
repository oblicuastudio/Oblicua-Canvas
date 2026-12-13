import { z } from 'zod';
import { Paint } from './paint';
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

// Campos de estilo sin valor por defecto: los comparten el estilo del texto y los tramos.
const fontFamily = z.string().min(1);
const fontWeight = z.int().min(1).max(1000);
const fontStyle = z.enum(['normal', 'italic']);
const fontSize = z.number().positive();
const textDecoration = z.enum(['none', 'underline', 'strikethrough']);
const textCase = z.enum(['original', 'upper', 'lower', 'title']);
/** Hipervínculo (desde 1.11): una dirección. Vacío o ausente, sin vínculo. */
const link = z.string().max(2048);
/**
 * Lista del párrafo (desde 1.12): con viñetas o numerada. Es del párrafo: vale lo que tiene su
 * primer carácter (un párrafo vacío al final toma lo del salto de línea que lo empieza).
 */
const list = z.enum(['none', 'bullet', 'ordered']);
/** Sangría del párrafo en niveles (desde 1.12); en una lista, el nivel del ítem. */
const indent = z.int().min(0).max(5);

export const TextStyle = z
  .object({
    fontFamily: fontFamily.default('Manrope'),
    fontWeight: fontWeight.default(400),
    fontStyle: fontStyle.default('normal'),
    fontSize: fontSize.default(16),
    lineHeight: LineHeight.default(() => ({ unit: 'auto' as const })),
    letterSpacing: LetterSpacing.default(() => ({ unit: 'px' as const, value: 0 })),
    textAlign: z.enum(['left', 'center', 'right', 'justify']).default('left'),
    verticalAlign: z.enum(['top', 'center', 'bottom']).default('top'),
    textDecoration: textDecoration.default('none'),
    textCase: textCase.default('original'),
    /** Hipervínculo de todo el texto (desde 1.11). */
    link: link.optional(),
    /** Lista y sangría de todos los párrafos (desde 1.12). */
    list: list.default('none'),
    indent: indent.default(0),
  })
  .register(registry, { id: 'TextStyle', description: 'Estilo tipográfico de un texto.' });

/**
 * Lo que un tramo cambia del estilo del texto. Lo que falta se toma de `style` (y los
 * rellenos, de `fills`). La alineación es del párrafo: no va por tramo.
 */
export const TextStyleOverride = z
  .object({
    fontFamily: fontFamily.optional(),
    fontWeight: fontWeight.optional(),
    fontStyle: fontStyle.optional(),
    fontSize: fontSize.optional(),
    lineHeight: LineHeight.optional(),
    letterSpacing: LetterSpacing.optional(),
    textDecoration: textDecoration.optional(),
    textCase: textCase.optional(),
    fills: z.array(Paint).optional(),
    /** Hipervínculo del tramo (desde 1.11). */
    link: link.optional(),
    /** Lista y sangría de los párrafos que empiezan en el tramo (desde 1.12). */
    list: list.optional(),
    indent: indent.optional(),
  })
  .register(registry, {
    id: 'TextStyleOverride',
    description:
      'Campos del estilo que cambia un tramo de texto; el resto sale del estilo del texto.',
  });

export const TextRun = z
  .object({
    /** Primer carácter del tramo (en unidades UTF-16, como `String.length`). */
    start: z.int().min(0),
    /** Fin del tramo, sin incluirlo. */
    end: z.int().min(1),
    style: TextStyleOverride,
  })
  .refine((run) => run.end > run.start, {
    message: 'El tramo tiene que tener al menos un carácter',
  })
  .register(registry, {
    id: 'TextRun',
    description:
      'Tramo de texto con estilo propio: de `start` a `end` (sin incluirlo), en unidades UTF-16.',
  });

export type LineHeight = z.output<typeof LineHeight>;
export type LetterSpacing = z.output<typeof LetterSpacing>;
export type TextStyle = z.output<typeof TextStyle>;
export type TextStyleOverride = z.output<typeof TextStyleOverride>;
export type TextRun = z.output<typeof TextRun>;
