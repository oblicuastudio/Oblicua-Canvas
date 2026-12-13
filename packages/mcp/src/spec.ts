/**
 * Cómo describe una capa el agente: campos simples y legibles (x, y, ancho, color en hex,
 * texto, auto-layout) que se traducen a las propiedades del formato. Para lo que no está acá,
 * `props` deja escribir propiedades del formato tal cual; el núcleo las valida.
 */
import type { CommandContext, NodeId } from '@oblicua-canvas/core';
import type { Paint } from '@oblicua-canvas/format';
import { z } from 'zod';
import { parseHex, readableInk, solid } from './agent';
import { McpToolError } from './tool';

const Hex = z.string().describe('Color en hex: "#RRGGBB" o "#RRGGBBAA" (con transparencia).');

const PaintsInput = z
  .union([Hex, z.array(Hex), z.null()])
  .describe('Uno o varios colores en hex (el último va arriba); null o [] para ninguno.');

const Padding = z.union([
  z.number().min(0),
  z.object({
    top: z.number().min(0).optional(),
    right: z.number().min(0).optional(),
    bottom: z.number().min(0).optional(),
    left: z.number().min(0).optional(),
  }),
]);

const LayoutInput = z
  .object({
    mode: z.enum(['horizontal', 'vertical', 'grid', 'none']),
    gap: z.number().optional(),
    padding: Padding.optional(),
    primaryAlign: z.enum(['start', 'center', 'end', 'space-between']).optional(),
    counterAlign: z.enum(['start', 'center', 'end']).optional(),
    wrap: z.boolean().optional(),
    counterGap: z.number().optional(),
    sizing: z
      .object({
        horizontal: z.enum(['fixed', 'hug']).optional(),
        vertical: z.enum(['fixed', 'hug']).optional(),
      })
      .optional()
      .describe('Tamaño del marco: fijo o ajustado al contenido (hug).'),
  })
  .describe(
    'Auto-layout del marco (como en Figma): los hijos se acomodan solos. mode "none" lo quita.',
  );

/** Campos que se pueden poner al crear y al cambiar. */
const fields = {
  name: z.string().optional(),
  x: z.number().optional().describe('Posición relativa al padre.'),
  y: z.number().optional(),
  width: z.number().min(0).optional(),
  height: z.number().min(0).optional(),
  rotation: z.number().optional().describe('Grados, en sentido horario.'),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  opacity: z.number().min(0).max(1).optional(),
  fill: PaintsInput.optional(),
  stroke: PaintsInput.optional(),
  strokeWeight: z.number().min(0).optional(),
  strokeAlign: z.enum(['inside', 'center', 'outside']).optional(),
  cornerRadius: z
    .union([z.number().min(0), z.tuple([z.number(), z.number(), z.number(), z.number()])])
    .optional(),
  clipsContent: z.boolean().optional(),
  text: z.string().optional().describe('El texto (solo capas de texto).'),
  fontFamily: z.string().optional().describe('Familia de Google Fonts, por ejemplo "Inter".'),
  fontSize: z.number().positive().optional(),
  fontWeight: z.number().int().min(100).max(900).optional(),
  italic: z.boolean().optional(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).optional(),
  lineHeight: z.number().positive().optional().describe('Alto de línea en px.'),
  letterSpacing: z.number().optional().describe('Espaciado entre letras en px.'),
  autoResize: z
    .enum(['width-and-height', 'height', 'none'])
    .optional()
    .describe(
      'Texto: crece a lo ancho y alto, solo a lo alto (con ancho fijo) o tamaño fijo. Con width y sin autoResize, crece a lo alto.',
    ),
  layout: LayoutInput.optional(),
  sizing: z
    .object({
      horizontal: z.enum(['fixed', 'hug', 'fill']).optional(),
      vertical: z.enum(['fixed', 'hug', 'fill']).optional(),
    })
    .optional()
    .describe('Dentro de un auto-layout: tamaño fijo, ajustado al contenido o que llene.'),
  pointCount: z.number().int().min(3).max(60).optional().describe('Polígono y estrella.'),
  innerRadius: z.number().min(0).max(1).optional().describe('Estrella: radio interior (0 a 1).'),
  props: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'Propiedades del formato de Oblicua Canvas, tal cual (como las devuelve get_nodes), para lo que no cubren los otros campos: efectos, degradados, constraints, etc.',
    ),
};

export const CREATABLE = [
  'frame',
  'rectangle',
  'ellipse',
  'line',
  'polygon',
  'star',
  'text',
  'section',
  'component',
] as const;
export type CreatableKind = (typeof CREATABLE)[number];

export interface NodeSpec {
  type: CreatableKind;
  children?: NodeSpec[] | undefined;
  [field: string]: unknown;
}

export const NodeSpecSchema: z.ZodType<NodeSpec> = z.lazy(() =>
  z.object({
    type: z
      .enum(CREATABLE)
      .describe(
        'frame (marco, puede tener auto-layout), rectangle, ellipse, line, polygon, star, text, section o component.',
      ),
    ...fields,
    children: z
      .array(NodeSpecSchema)
      .optional()
      .describe('Hijos (solo frame, section y component), de abajo hacia arriba.'),
  }),
) as z.ZodType<NodeSpec>;

export const UpdateSchema = z.object({
  id: z.string(),
  ...fields,
});
export type UpdateSpec = z.output<typeof UpdateSchema>;

const CONTAINERS = new Set(['frame', 'section', 'component']);

function paints(value: unknown, field: string): Paint[] {
  if (value === null) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((item) => {
    const color = typeof item === 'string' ? parseHex(item) : undefined;
    if (!color) throw new McpToolError(`${field}: "${String(item)}" no es un color en hex.`);
    return solid(color);
  });
}

function padding(value: z.output<typeof Padding>) {
  if (typeof value === 'number') return { top: value, right: value, bottom: value, left: value };
  return { top: 0, right: 0, bottom: 0, left: 0, ...value };
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Ángulo actual de una matriz, en grados. */
const angleOf = (transform: readonly number[]) =>
  (Math.atan2(transform[1] ?? 0, transform[0] ?? 1) * 180) / Math.PI;

type Props = Record<string, unknown>;

/**
 * Traduce los campos simples a propiedades del formato. `current` es el nodo que se cambia
 * (o `undefined` al crear), para mezclar con lo que ya tiene (transformación, tamaño, estilo).
 */
export function toProps(
  type: string,
  spec: Record<string, unknown>,
  current: Props | undefined,
): Props {
  const props: Props = {};
  const s = spec as Partial<Record<keyof typeof fields, never>> & Record<string, unknown>;
  for (const key of ['name', 'visible', 'locked', 'opacity', 'clipsContent'] as const) {
    if (s[key] !== undefined) props[key] = s[key];
  }

  // Posición, giro y tamaño.
  const transform = (current?.transform as number[] | undefined) ?? [1, 0, 0, 1, 0, 0];
  if (s.x !== undefined || s.y !== undefined || s.rotation !== undefined || !current) {
    const angle = radians((s.rotation as number | undefined) ?? angleOf(transform));
    const x = (s.x as number | undefined) ?? transform[4] ?? 0;
    const y = (s.y as number | undefined) ?? transform[5] ?? 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Sin -0 ni restos como cos(90°) = 6e-17.
    const clean = (value: number) => (Math.abs(value) < 1e-12 ? 0 : value);
    props.transform = [clean(cos), clean(sin), clean(-sin), clean(cos), x, y];
  }
  if (s.width !== undefined || s.height !== undefined) {
    const size = (current?.size as { width: number; height: number } | undefined) ?? {
      width: 100,
      height: 100,
    };
    props.size = {
      width: (s.width as number | undefined) ?? size.width,
      height: (s.height as number | undefined) ?? (type === 'line' ? 0 : size.height),
    };
  }

  // Pinturas.
  if (s.fill !== undefined) props.fills = paints(s.fill, 'fill');
  if (s.stroke !== undefined) props.strokes = paints(s.stroke, 'stroke');
  for (const key of ['strokeWeight', 'strokeAlign', 'cornerRadius', 'pointCount'] as const) {
    if (s[key] !== undefined) props[key] = s[key];
  }
  if (s.innerRadius !== undefined) props.innerRadius = s.innerRadius;

  // Texto.
  if (type === 'text') {
    if (s.text !== undefined) props.characters = s.text;
    const style: Props = { ...((current?.style as Props | undefined) ?? {}) };
    let styled = false;
    const setStyle = (key: string, value: unknown) => {
      if (value === undefined) return;
      style[key] = value;
      styled = true;
    };
    setStyle('fontFamily', s.fontFamily);
    setStyle('fontSize', s.fontSize);
    setStyle('fontWeight', s.fontWeight);
    setStyle('textAlign', s.textAlign);
    if (s.italic !== undefined) setStyle('fontStyle', s.italic ? 'italic' : 'normal');
    if (s.lineHeight !== undefined) setStyle('lineHeight', { unit: 'px', value: s.lineHeight });
    if (s.letterSpacing !== undefined) {
      setStyle('letterSpacing', { unit: 'px', value: s.letterSpacing });
    }
    if (styled) props.style = style;
    if (s.autoResize !== undefined) props.autoResize = s.autoResize;
    else if (s.width !== undefined && s.height === undefined) props.autoResize = 'height';
    else if (s.width !== undefined && s.height !== undefined) props.autoResize = 'none';
  } else if (s.text !== undefined) {
    throw new McpToolError(`"text" solo va en capas de texto (esta es ${type}).`);
  }

  // Auto-layout.
  if (s.layout !== undefined) {
    if (!CONTAINERS.has(type) || type === 'section') {
      throw new McpToolError(`El auto-layout va en un frame o un component (no en ${type}).`);
    }
    const layout = s.layout as z.output<typeof LayoutInput>;
    if (layout.mode === 'none') {
      props.layout = undefined;
    } else {
      const previous = (current?.layout as Props | undefined) ?? {};
      const { sizing, padding: pad, ...rest } = layout;
      props.layout = {
        ...previous,
        ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)),
        ...(pad === undefined ? {} : { padding: padding(pad) }),
        ...(sizing === undefined
          ? {}
          : { sizing: { ...((previous.sizing as Props | undefined) ?? {}), ...sizing } }),
      };
    }
  }
  // Como en Figma: dar un ancho o un alto a un auto-layout lo deja fijo en ese eje.
  const layout = (props.layout ?? (s.layout === undefined ? current?.layout : undefined)) as
    | (Props & { sizing?: Props })
    | undefined;
  const asked = s.layout as { sizing?: Props } | undefined;
  if (layout && (s.width !== undefined || s.height !== undefined)) {
    const sizing: Props = { ...(layout.sizing ?? {}) };
    if (s.width !== undefined && asked?.sizing?.horizontal === undefined)
      sizing.horizontal = 'fixed';
    if (s.height !== undefined && asked?.sizing?.vertical === undefined) sizing.vertical = 'fixed';
    props.layout = { ...layout, sizing };
  }
  if (s.sizing !== undefined) {
    props.layoutChild = {
      ...((current?.layoutChild as Props | undefined) ?? {}),
      ...(s.sizing as Props),
    };
  }

  if (s.props !== undefined) Object.assign(props, s.props);
  return props;
}

/** Valores por defecto al crear, como el editor: formas grises, marcos blancos, texto legible. */
export function defaults(type: CreatableKind, ctx: CommandContext, parent: NodeId): Props {
  switch (type) {
    case 'frame':
    case 'component':
      return { size: { width: 100, height: 100 }, fills: [solid({ r: 1, g: 1, b: 1, a: 1 })] };
    case 'section':
      return { size: { width: 400, height: 300 } };
    case 'text':
      // El tamaño lo calcula la medida del texto (por defecto crece con lo escrito).
      return {
        characters: '',
        size: { width: 1, height: 1 },
        fills: [solid(readableInk(ctx.doc, parent))],
      };
    case 'line':
      return {
        size: { width: 100, height: 0 },
        strokes: [solid(readableInk(ctx.doc, parent))],
      };
    default:
      return {
        size: { width: 100, height: 100 },
        fills: [solid({ r: 0.85, g: 0.85, b: 0.85, a: 1 })],
      };
  }
}

/** Nombre por defecto, como en el editor ("Rectángulo", "Texto"). */
export const DEFAULT_NAMES: Record<CreatableKind, string> = {
  frame: 'Marco',
  rectangle: 'Rectángulo',
  ellipse: 'Elipse',
  line: 'Línea',
  polygon: 'Polígono',
  star: 'Estrella',
  text: 'Texto',
  section: 'Sección',
  component: 'Componente',
};

export const isContainerType = (type: string) => CONTAINERS.has(type);
