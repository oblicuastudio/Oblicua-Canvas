/**
 * Lo que hace falta para que un agente edite (M2, ADR 0072): cada pedido es un solo comando
 * del núcleo (si algo falla, el documento queda igual), los textos se miden de forma
 * aproximada (el servidor no tiene el motor del lienzo) y los colores por defecto se leen sobre
 * lo que tienen detrás.
 */
import {
  type CommandContext,
  type DocumentStore,
  defineCommand,
  type NodeId,
  type TextMeasurer,
} from '@oblicua-canvas/core';
import type { Color, NodePropsOf, Paint } from '@oblicua-canvas/format';

/** Resultado de un pedido del agente: lo que devolvió y las capas que tocó. */
export interface TurnResult<R> {
  readonly result: R;
  /** Capas creadas o cambiadas (sin las borradas), en orden. */
  readonly touched: readonly NodeId[];
  /** Las de más arriba entre las tocadas (sin las que están dentro de otra tocada). */
  readonly top: readonly NodeId[];
  /** Dónde trabajó: la página y un punto (la esquina de la primera capa), para la presencia. */
  readonly focus: { page: NodeId; x: number; y: number } | undefined;
}

/** Un pedido del agente como un solo paso: corre el cuerpo y junta las capas que tocó. */
export const agentTurn = defineCommand<(ctx: CommandContext) => unknown, TurnResult<unknown>>({
  id: 'mcp.turn',
  run(ctx, body) {
    const result = body(ctx);
    const touched = new Set<NodeId>();
    for (const patch of ctx.tx.patches) {
      const id = patch.op === 'create' ? patch.node.id : patch.id;
      if (ctx.doc.has(id) && ctx.doc.get(id)?.type !== 'page') touched.add(id);
    }
    const top = [...touched].filter((id) => {
      for (
        let parent = ctx.doc.parentOf(id);
        parent !== undefined;
        parent = ctx.doc.parentOf(parent)
      ) {
        if (touched.has(parent)) return false;
      }
      return true;
    });
    const [first] = top;
    let focus: TurnResult<unknown>['focus'];
    if (first !== undefined) {
      const page = pageOf(ctx.doc, first);
      const box = ctx.doc.worldBounds(first);
      if (page !== undefined && box) {
        focus = { page, x: box.x + box.width, y: box.y + box.height };
      }
    }
    return { result, touched: [...touched], top, focus };
  },
});

/** La presencia del agente en la sala: aparece donde trabajó, con lo que tocó elegido. */
export const AGENT_PRESENCE_KEY = 'oblicua-canvas:agente-mcp';

export function agentPresence(turn: TurnResult<unknown>): Record<string, unknown> | undefined {
  if (!turn.focus) return undefined;
  return {
    name: 'Agente IA (MCP)',
    color: '#b15cff',
    page: turn.focus.page,
    cursor: { x: turn.focus.x, y: turn.focus.y },
    selection: turn.top.slice(0, 50),
    view: null,
    reaction: null,
    timer: null,
    voting: null,
    votes: null,
    spotlight: false,
  };
}

// ── Textos ─────────────────────────────────────────────────────────────────────

/** Ancho medio de un carácter, en proporción al tamaño (Manrope, Inter y parecidas). */
const AVERAGE_CHAR = 0.55;

function lineHeightOf(style: NodePropsOf<'text'>['style']): number {
  const { lineHeight, fontSize } = style;
  if (lineHeight.unit === 'px') return lineHeight.value;
  if (lineHeight.unit === 'percent') return (fontSize * lineHeight.value) / 100;
  return fontSize * 1.25;
}

/**
 * Medida aproximada de un texto: un ancho medio por carácter (algo más con negrita) y el alto
 * por líneas. El editor lo vuelve a medir con la fuente real cuando abre el archivo.
 */
export const approximateTextMeasurer: TextMeasurer = {
  measure(node) {
    const { style, characters, autoResize, size } = node;
    const weight = 1 + Math.max(0, style.fontWeight - 400) / 2000;
    const spacing = style.letterSpacing.unit === 'px' ? style.letterSpacing.value : 0;
    const charWidth = style.fontSize * AVERAGE_CHAR * weight + spacing;
    const lineHeight = lineHeightOf(style);
    const lines = characters.split('\n');
    if (autoResize === 'width-and-height') {
      const longest = Math.max(1, ...lines.map((line) => line.length));
      return {
        width: Math.ceil(longest * charWidth),
        height: Math.ceil(lines.length * lineHeight),
      };
    }
    const width = Math.max(1, size.width);
    const perLine = Math.max(1, Math.floor(width / charWidth));
    const wrapped = lines.reduce(
      (total, line) => total + Math.max(1, Math.ceil(line.length / perLine)),
      0,
    );
    return { width, height: Math.ceil(wrapped * lineHeight) };
  },
};

// ── Colores ────────────────────────────────────────────────────────────────────

/** `#RGB`, `#RRGGBB` o `#RRGGBBAA` a color del formato. `undefined` si no se entiende. */
export function parseHex(value: string): Color | undefined {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!match) return undefined;
  let hex = match[1] as string;
  if (hex.length === 3) hex = [...hex].map((char) => char + char).join('');
  const channel = (index: number) => Number.parseInt(hex.slice(index, index + 2), 16) / 255;
  return { r: channel(0), g: channel(2), b: channel(4), a: hex.length === 8 ? channel(6) : 1 };
}

export const solid = (color: Color): Paint => ({
  type: 'solid',
  color,
  opacity: 1,
  visible: true,
  blendMode: 'normal',
});

const luminance = ({ r, g, b }: Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** La página de un nodo (o él mismo si es una página). */
export function pageOf(doc: DocumentStore, id: NodeId): NodeId | undefined {
  let current: NodeId | undefined = id;
  while (current !== undefined) {
    if (doc.get(current)?.type === 'page') return current;
    current = doc.parentOf(current);
  }
  return undefined;
}

/**
 * El color que se lee dentro de `parent`: negro sobre claro y blanco sobre oscuro, según el
 * relleno sólido del contenedor más cercano o el fondo de la página.
 */
export function readableInk(doc: DocumentStore, parent: NodeId): Color {
  let current: NodeId | undefined = parent;
  while (current !== undefined) {
    const node = doc.get(current) as
      | { type: string; fills?: readonly Paint[]; background?: Color }
      | undefined;
    if (node?.type === 'page') {
      const background = node.background ?? { r: 0.1, g: 0.09, b: 0.13, a: 1 };
      return luminance(background) > 0.5 ? BLACK : WHITE;
    }
    const fill = node?.fills?.findLast(
      (paint) => paint.visible !== false && paint.type === 'solid',
    );
    if (fill?.type === 'solid' && (fill.color.a ?? 1) > 0.5) {
      return luminance(fill.color) > 0.5 ? BLACK : WHITE;
    }
    current = doc.parentOf(current);
  }
  return WHITE;
}

const BLACK: Color = { r: 0.07, g: 0.07, b: 0.09, a: 1 };
const WHITE: Color = { r: 1, g: 1, b: 1, a: 1 };
