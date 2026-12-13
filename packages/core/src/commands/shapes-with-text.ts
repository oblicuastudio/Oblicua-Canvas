import type { NodePropsOf, ShapeWithTextKind } from '@oblicua-canvas/format';
import { ModelError } from '../model/errors';
import type { NodeId, Patch } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';
import { STICKY_COLORS, type StickyColorName } from './stickies';

/**
 * Formas con texto de la Pizarra (formato 1.12, ADR 0064), como las de FigJam: una forma con un
 * texto centrado adentro que maneja el editor. La forma crece para que entre lo escrito
 * (`fitShapesWithText`, en cada cambio) y se puede cambiar de forma sin perder el texto.
 */

export type ShapeKind = ShapeWithTextKind;

/** Las ocho formas, en el orden en que se ofrecen. */
export const SHAPE_KINDS: readonly ShapeKind[] = [
  'square',
  'ellipse',
  'diamond',
  'triangle',
  'parallelogram',
  'cylinder',
  'cloud',
  'arrow',
];

/** Colores de relleno de las formas: los pastel de las notas y el blanco. */
export type ShapeFillName = StickyColorName | 'white';

export const SHAPE_FILLS: Readonly<
  Record<ShapeFillName, { r: number; g: number; b: number; a: number }>
> = {
  white: { r: 1, g: 1, b: 1, a: 1 },
  ...STICKY_COLORS,
};

/** Lado de una forma nueva. */
export const SHAPE_SIZE = 160;
const PAD = 12;
const MIN_TEXT_WIDTH = 24;
const INK = { r: 0.11, g: 0.1, b: 0.14, a: 1 };

const solid = (color: { r: number; g: number; b: number; a: number }) => [
  { type: 'solid' as const, color: { ...color } },
];

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Dónde va el texto dentro de cada forma: la parte de adentro donde entra sin tocar el borde.
 * Las proporciones siguen el dibujo del render (`whiteboard-shapes.ts`).
 */
export function shapeTextArea(shape: ShapeKind, width: number, height: number): Area {
  const box = (left: number, top: number, right: number, bottom: number): Area => ({
    x: left,
    y: top,
    width: Math.max(MIN_TEXT_WIDTH, width - left - right),
    height: Math.max(1, height - top - bottom),
  });
  switch (shape) {
    case 'square':
      return box(PAD, PAD, PAD, PAD);
    case 'ellipse':
      return box(width * 0.15 + 4, height * 0.15 + 4, width * 0.15 + 4, height * 0.15 + 4);
    case 'diamond':
      return box(width * 0.22 + 2, height * 0.25 + 2, width * 0.22 + 2, height * 0.25 + 2);
    case 'triangle':
      return box(width * 0.2 + 4, height * 0.42, width * 0.2 + 4, PAD);
    case 'parallelogram': {
      // El texto va centrado: a media altura el paralelogramo pierde medio corrimiento por lado.
      const skew = parallelogramSkew(width, height) / 2;
      return box(skew + PAD, PAD, skew + PAD, PAD);
    }
    case 'cylinder': {
      const rim = cylinderRim(width, height);
      return box(PAD, rim * 2 + PAD, PAD, rim + PAD);
    }
    case 'cloud':
      return box(width * 0.18 + 4, height * 0.2 + 4, width * 0.18 + 4, height * 0.2 + 4);
    case 'arrow': {
      const head = arrowHead(width, height);
      return box(PAD, height * 0.25 + 2, head + 4, height * 0.25 + 2);
    }
  }
}

/** Corrimiento del paralelogramo (lo usan el texto y el render). */
export function parallelogramSkew(width: number, height: number): number {
  return Math.min(width * 0.25, height * 0.5);
}

/** Alto de media tapa del cilindro. */
export function cylinderRim(width: number, height: number): number {
  return Math.min(height * 0.12, width * 0.2);
}

/** Largo de la punta de la flecha. */
export function arrowHead(width: number, height: number): number {
  return Math.min(width * 0.4, height * 0.6);
}

/** El texto de una forma (o `undefined` si no es una forma con texto o le falta). */
export function shapeTextOf(doc: DocumentStore, id: NodeId): NodeId | undefined {
  if (doc.typeOf(id) !== 'shapeWithText') return undefined;
  const [text] = doc.childrenOf(id);
  return text !== undefined && doc.typeOf(text) === 'text' ? text : undefined;
}

export interface CreateShapeWithTextArgs {
  /** Contenedor; por defecto, la página actual. */
  parent?: NodeId;
  /** Esquina de arriba a la izquierda, en el espacio de `parent`. */
  x: number;
  y: number;
  width?: number;
  height?: number;
  shape?: ShapeKind;
  fill?: ShapeFillName;
  text?: string;
}

/** Crea una forma con su texto (vacío, listo para escribir) y la elige. Devuelve su id. */
export const createShapeWithText = defineCommand<CreateShapeWithTextArgs, NodeId>({
  id: 'shapesWithText.create',
  run(ctx, args) {
    const { tx } = ctx;
    const parent = args.parent ?? ctx.currentPage;
    const shape = args.shape ?? 'square';
    const width = Math.max(40, Math.round(args.width ?? SHAPE_SIZE));
    const height = Math.max(40, Math.round(args.height ?? SHAPE_SIZE));
    const node = tx.create(
      'shapeWithText',
      {
        name: args.text?.split('\n')[0]?.slice(0, 40) || 'Forma',
        transform: [1, 0, 0, 1, Math.round(args.x), Math.round(args.y)],
        size: { width, height },
        fills: solid(SHAPE_FILLS[args.fill ?? 'violet']),
        strokes: solid(INK),
        strokeWeight: 2,
        strokeAlign: 'center',
        strokeJoin: 'round',
        shape,
      },
      parent,
    );
    const area = shapeTextArea(shape, width, height);
    tx.create(
      'text',
      {
        name: 'Texto',
        characters: args.text ?? '',
        transform: [1, 0, 0, 1, area.x, area.y],
        size: { width: area.width, height: 22 },
        autoResize: 'height',
        fills: solid(INK),
        style: {
          fontSize: 18,
          fontWeight: 500,
          textAlign: 'center',
          lineHeight: { unit: 'percent', value: 120 },
        },
      },
      node,
    );
    ctx.select([node]);
    return node;
  },
});

export interface SetShapeKindArgs {
  ids?: readonly NodeId[];
  shape: ShapeKind;
}

/** Cambia la forma (el texto se queda). Lo que no es forma con texto se ignora. */
export const setShapeKind = defineCommand<SetShapeKindArgs>({
  id: 'shapesWithText.shape',
  run(ctx, args) {
    const ids = shapeTargets(ctx.doc, args.ids ?? ctx.selection);
    for (const id of ids) ctx.tx.set(id, 'shape', args.shape);
  },
});

export interface SetShapeFillArgs {
  ids?: readonly NodeId[];
  fill: ShapeFillName;
}

/** Cambia el relleno de formas con texto. */
export const setShapeFill = defineCommand<SetShapeFillArgs>({
  id: 'shapesWithText.fill',
  run(ctx, args) {
    const ids = shapeTargets(ctx.doc, args.ids ?? ctx.selection);
    for (const id of ids) ctx.tx.set(id, 'fills', solid(SHAPE_FILLS[args.fill]));
  },
});

/** El nombre del relleno de una forma, si es uno de los de la Pizarra. */
export function shapeFillName(node: NodePropsOf<'shapeWithText'>): ShapeFillName | undefined {
  const [paint] = node.fills;
  if (node.fills.length !== 1 || paint?.type !== 'solid') return undefined;
  const { r, g, b } = paint.color;
  return (Object.keys(SHAPE_FILLS) as ShapeFillName[]).find((name) => {
    const color = SHAPE_FILLS[name];
    return near(color.r, r) && near(color.g, g) && near(color.b, b);
  });
}

function shapeTargets(doc: DocumentStore, ids: readonly NodeId[]): NodeId[] {
  const result = sceneTargets(doc, ids).filter((id) => doc.typeOf(id) === 'shapeWithText');
  if (result.length === 0) throw new ModelError('invalid-operation', 'No hay formas elegidas');
  return result;
}

/** Formas que tocó la transacción: la forma misma o su texto. */
function touchedShapes(tx: Transaction): Set<NodeId> {
  const doc = tx.doc;
  const result = new Set<NodeId>();
  const consider = (id: NodeId | undefined) => {
    if (id === undefined || !doc.has(id)) return;
    if (doc.typeOf(id) === 'shapeWithText') result.add(id);
    const parent = doc.parentOf(id);
    if (parent !== undefined && doc.typeOf(parent) === 'shapeWithText') result.add(parent);
  };
  for (const patch of tx.patches as readonly Patch[]) {
    if (patch.op === 'create') consider(patch.node.id);
    else if (patch.op === 'set' || patch.op === 'move') consider(patch.id);
  }
  return result;
}

function allShapes(doc: DocumentStore): Set<NodeId> {
  const result = new Set<NodeId>();
  for (const page of doc.pages()) {
    for (const id of doc.descendants(page)) if (doc.typeOf(id) === 'shapeWithText') result.add(id);
  }
  return result;
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.01;
}

/**
 * Acomoda las formas tocadas: el texto del ancho de la parte de adentro, centrado, y la forma
 * más alta si lo escrito no entra (como en FigJam, no se achica sola). La sesión la llama antes
 * de medir los textos (anchos) y después (alturas).
 */
export function fitShapesWithText(tx: Transaction, everywhere = false): void {
  const doc = tx.doc;
  const ids = everywhere ? allShapes(doc) : touchedShapes(tx);
  for (const id of ids) {
    const textId = shapeTextOf(doc, id);
    if (textId === undefined) continue;
    const node = doc.require(id) as NodePropsOf<'shapeWithText'>;
    const { width } = node.size;
    let { height } = node.size;
    let area = shapeTextArea(node.shape, width, height);
    const text = doc.require(textId) as NodePropsOf<'text'>;
    if (text.autoResize !== 'height') tx.set(textId, 'autoResize', 'height');
    if (!near(text.size.width, area.width)) {
      tx.set(textId, 'size', { width: area.width, height: text.size.height });
    }
    const textHeight = (doc.require(textId) as NodePropsOf<'text'>).size.height;
    if (textHeight > area.height + 0.01) {
      // El alto de la parte de adentro crece en línea recta con el de la forma.
      const growth = shapeTextArea(node.shape, width, height + 100).height - area.height;
      const rate = growth > 0 ? growth / 100 : 1;
      height = Math.ceil(height + (textHeight - area.height) / rate);
      tx.set(id, 'size', { width, height });
      area = shapeTextArea(node.shape, width, height);
    }
    const x = area.x;
    const y = area.y + (area.height - textHeight) / 2;
    const [, , , , tx0, ty0] = text.transform;
    if (!near(tx0, x) || !near(ty0, y)) tx.set(textId, 'transform', [1, 0, 0, 1, x, y]);
  }
}
