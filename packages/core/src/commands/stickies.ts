import type { NodePropsOf, StickyColor } from '@oblicua-canvas/format';
import { ModelError } from '../model/errors';
import type { NodeId, Patch } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';

/**
 * Notas adhesivas de la Pizarra (formato 1.12, ADR 0063), como las de FigJam. Una nota lleva
 * dos textos que maneja el editor: el primero es lo escrito y el segundo, el nombre de quien la
 * hizo. La nota crece con lo escrito (`fitStickies`, en cada cambio).
 */

export type StickyColorName = StickyColor;

/** Colores pastel de las notas. */
export const STICKY_COLORS: Readonly<
  Record<StickyColorName, { r: number; g: number; b: number; a: number }>
> = {
  yellow: { r: 1, g: 0.906, b: 0.584, a: 1 },
  pink: { r: 1, g: 0.78, b: 0.851, a: 1 },
  green: { r: 0.753, g: 0.937, b: 0.808, a: 1 },
  blue: { r: 0.714, g: 0.882, b: 0.988, a: 1 },
  violet: { r: 0.871, g: 0.808, b: 0.992, a: 1 },
  orange: { r: 1, g: 0.82, b: 0.651, a: 1 },
  gray: { r: 0.902, g: 0.898, b: 0.918, a: 1 },
};

/** Lado de una nota nueva. */
export const STICKY_SIZE = 240;
const PAD = 20;
const AUTHOR_GAP = 10;
const INK = { r: 0.11, g: 0.1, b: 0.14, a: 1 };
const AUTHOR_INK = { r: 0.11, g: 0.1, b: 0.14, a: 0.62 };

const solid = (color: { r: number; g: number; b: number; a: number }) => [
  { type: 'solid' as const, color: { ...color } },
];

const SHADOW = [
  {
    type: 'drop-shadow' as const,
    color: { r: 0.11, g: 0.1, b: 0.14, a: 0.16 },
    offset: { x: 0, y: 6 },
    radius: 14,
  },
];

/** El texto escrito y el del autor de una nota (o `undefined` si no los tiene). */
export function stickyParts(
  doc: DocumentStore,
  id: NodeId,
): { content: NodeId; author: NodeId | undefined } | undefined {
  if (doc.typeOf(id) !== 'sticky') return undefined;
  const [content, author] = doc.childrenOf(id);
  if (content === undefined || doc.typeOf(content) !== 'text') return undefined;
  return {
    content,
    author: author !== undefined && doc.typeOf(author) === 'text' ? author : undefined,
  };
}

export interface CreateStickyArgs {
  /** Contenedor; por defecto, la página actual. */
  parent?: NodeId;
  /** Esquina de arriba a la izquierda, en el espacio de `parent`. */
  x: number;
  y: number;
  color?: StickyColorName;
  author?: string;
  text?: string;
  width?: number;
}

/** Crea una nota con su texto (vacío, listo para escribir) y la elige. Devuelve su id. */
export const createSticky = defineCommand<CreateStickyArgs, NodeId>({
  id: 'stickies.create',
  run(ctx, args) {
    const { tx } = ctx;
    const parent = args.parent ?? ctx.currentPage;
    const color = args.color ?? 'yellow';
    const width = Math.max(120, Math.round(args.width ?? STICKY_SIZE));
    const sticky = tx.create(
      'sticky',
      {
        name: args.text?.split('\n')[0]?.slice(0, 40) || 'Nota',
        transform: [1, 0, 0, 1, Math.round(args.x), Math.round(args.y)],
        size: { width, height: width },
        fills: solid(STICKY_COLORS[color]),
        effects: SHADOW,
        color,
        author: args.author ?? '',
      },
      parent,
    );
    tx.create(
      'text',
      {
        name: 'Texto',
        characters: args.text ?? '',
        transform: [1, 0, 0, 1, PAD, PAD],
        size: { width: width - PAD * 2, height: 30 },
        autoResize: 'height',
        fills: solid(INK),
        style: { fontSize: 22, fontWeight: 600, lineHeight: { unit: 'percent', value: 120 } },
      },
      sticky,
    );
    tx.create(
      'text',
      {
        name: 'Autor',
        characters: args.author ?? '',
        locked: true,
        transform: [1, 0, 0, 1, PAD, width - PAD - 16],
        size: { width: 10, height: 16 },
        autoResize: 'width-and-height',
        fills: solid(AUTHOR_INK),
        style: { fontSize: 12, fontWeight: 600 },
      },
      sticky,
    );
    ctx.select([sticky]);
    return sticky;
  },
});

export interface SetStickyColorArgs {
  ids?: readonly NodeId[];
  color: StickyColorName;
}

/** Cambia el color de notas (lo que no es nota se ignora). */
export const setStickyColor = defineCommand<SetStickyColorArgs>({
  id: 'stickies.color',
  run(ctx, args) {
    const ids = sceneTargets(ctx.doc, args.ids ?? ctx.selection).filter(
      (id) => ctx.doc.typeOf(id) === 'sticky',
    );
    if (ids.length === 0) throw new ModelError('invalid-operation', 'No hay notas elegidas');
    for (const id of ids) {
      ctx.tx.set(id, 'color', args.color);
      ctx.tx.set(id, 'fills', solid(STICKY_COLORS[args.color]));
    }
  },
});

/** Notas que tocó la transacción: la nota misma o alguno de sus textos. */
function touchedStickies(tx: Transaction): Set<NodeId> {
  const doc = tx.doc;
  const result = new Set<NodeId>();
  const consider = (id: NodeId | undefined) => {
    if (id === undefined || !doc.has(id)) return;
    if (doc.typeOf(id) === 'sticky') result.add(id);
    const parent = doc.parentOf(id);
    if (parent !== undefined && doc.typeOf(parent) === 'sticky') result.add(parent);
  };
  for (const patch of tx.patches as readonly Patch[]) {
    if (patch.op === 'create') consider(patch.node.id);
    else if (patch.op === 'set' || patch.op === 'move') consider(patch.id);
  }
  return result;
}

function allStickies(doc: DocumentStore): Set<NodeId> {
  const result = new Set<NodeId>();
  for (const page of doc.pages()) {
    for (const id of doc.descendants(page)) if (doc.typeOf(id) === 'sticky') result.add(id);
  }
  return result;
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/**
 * Acomoda las notas tocadas: lo escrito arriba con margen y del ancho de la nota, el autor
 * abajo, y la nota tan alta como haga falta (nunca menos que cuadrada). La sesión la llama
 * antes de medir los textos (anchos) y después (alturas).
 */
export function fitStickies(tx: Transaction, everywhere = false): void {
  const doc = tx.doc;
  const ids = everywhere ? allStickies(doc) : touchedStickies(tx);
  for (const id of ids) {
    const parts = stickyParts(doc, id);
    if (!parts) continue;
    const sticky = doc.require(id) as NodePropsOf<'sticky'>;
    const width = sticky.size.width;
    const content = doc.require(parts.content) as NodePropsOf<'text'>;
    const contentWidth = Math.max(10, width - PAD * 2);
    if (content.autoResize !== 'height') tx.set(parts.content, 'autoResize', 'height');
    if (!near(content.size.width, contentWidth)) {
      tx.set(parts.content, 'size', { width: contentWidth, height: content.size.height });
    }
    const [, , , , cx, cy] = content.transform;
    if (!near(cx, PAD) || !near(cy, PAD))
      tx.set(parts.content, 'transform', [1, 0, 0, 1, PAD, PAD]);

    const author = parts.author ? (doc.require(parts.author) as NodePropsOf<'text'>) : undefined;
    if (author && parts.author && author.characters !== sticky.author) {
      tx.set(parts.author, 'characters', sticky.author);
    }
    const authorHeight = author && sticky.author ? author.size.height : 0;
    const contentHeight = (doc.require(parts.content) as NodePropsOf<'text'>).size.height;
    const needed = PAD * 2 + contentHeight + (authorHeight ? AUTHOR_GAP + authorHeight : 0);
    const height = Math.max(width, Math.ceil(needed));
    if (!near(sticky.size.height, height)) tx.set(id, 'size', { width, height });
    if (author && parts.author) {
      const y = height - PAD - author.size.height;
      const [, , , , ax, ay] = author.transform;
      if (!near(ax, PAD) || !near(ay, y)) tx.set(parts.author, 'transform', [1, 0, 0, 1, PAD, y]);
    }
  }
}
