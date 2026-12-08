import { z } from 'zod';
import { Effect } from './effect';
import { Paint } from './paint';
import { Color, registry } from './primitives';
import { TextStyleOverride } from './text';

/**
 * Variables y estilos (desde 1.5), como en Figma: colecciones con modos (claro y oscuro),
 * variables de color, número, texto y booleanas que pueden apuntar a otra (alias), y estilos
 * locales de pintura, texto y efectos.
 */

export const VariableAlias = z
  .object({ alias: z.string() })
  .register(registry, { id: 'VariableAlias', description: 'Apunta a otra variable (por id).' });

export const VariableValue = z
  .union([Color, z.number(), z.string(), z.boolean(), VariableAlias])
  .register(registry, {
    id: 'VariableValue',
    description: 'Valor de una variable en un modo: color, número, texto, booleano o alias.',
  });

export const VariableMode = z
  .object({ id: z.string(), name: z.string() })
  .register(registry, { id: 'VariableMode', description: 'Modo de una colección ("Claro").' });

export const VariableCollection = z
  .object({
    id: z.string(),
    name: z.string(),
    modes: z.array(VariableMode).min(1),
    defaultModeId: z.string(),
  })
  .register(registry, {
    id: 'VariableCollection',
    description: 'Colección de variables con sus modos; el primero es el de por defecto.',
  });

export const Variable = z
  .object({
    id: z.string(),
    name: z.string(),
    collectionId: z.string(),
    type: z.enum(['color', 'number', 'string', 'boolean']),
    /** Un valor por modo de la colección (por id de modo). */
    valuesByMode: z.record(z.string(), VariableValue),
    description: z.string().default(''),
  })
  .register(registry, { id: 'Variable', description: 'Variable de diseño.' });

export const PaintStyle = z.object({
  id: z.string(),
  name: z.string(),
  type: z.literal('paint'),
  paints: z.array(Paint),
});

export const TextStyleDefinition = z.object({
  id: z.string(),
  name: z.string(),
  type: z.literal('text'),
  style: TextStyleOverride,
});

export const EffectStyle = z.object({
  id: z.string(),
  name: z.string(),
  type: z.literal('effect'),
  effects: z.array(Effect),
});

export const Style = z
  .discriminatedUnion('type', [PaintStyle, TextStyleDefinition, EffectStyle])
  .register(registry, {
    id: 'Style',
    description: 'Estilo local: pinturas, un estilo de texto o efectos, con nombre.',
  });

export type VariableAlias = z.output<typeof VariableAlias>;
export type VariableValue = z.output<typeof VariableValue>;
export type VariableMode = z.output<typeof VariableMode>;
export type VariableCollection = z.output<typeof VariableCollection>;
export type Variable = z.output<typeof Variable>;
export type Style = z.output<typeof Style>;
