import { translation } from '../geometry/matrix';
import { type Rect, unionRects } from '../geometry/rect';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';
import { transformNodes } from './transform';

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface AlignNodesArgs {
  /** Por defecto, la selección. */
  ids?: readonly NodeId[];
  edge: AlignEdge;
}

/** Un hijo de un auto-layout no se alinea suelto: su lugar lo decide el auto-layout (Figma). */
function isArranged(doc: DocumentStore, id: NodeId): boolean {
  const parent = doc.parentOf(id);
  const layout =
    parent !== undefined && (doc.get(parent) as { layout?: unknown } | undefined)?.layout;
  const child = (doc.get(id) as { layoutChild?: { absolute?: boolean } } | undefined)?.layoutChild;
  return Boolean(layout) && child?.absolute !== true;
}

/** El contenedor de escena (marco o grupo) al que se alinea un nodo solo; la página no tiene caja. */
function containerOf(doc: DocumentStore, id: NodeId): NodeId | undefined {
  const parent = doc.parentOf(id);
  const inScene =
    parent !== undefined && parent !== doc.rootId && doc.parentOf(parent) !== doc.rootId;
  return inScene ? parent : undefined;
}

const alignable = (doc: DocumentStore, ids: Iterable<NodeId>) =>
  sceneTargets(doc, ids).filter((id) => doc.worldBounds(id) !== undefined && !isArranged(doc, id));

/** ¿Alinear haría algo con esto? Sirve para apagar los botones, como en Figma. */
export function canAlign(doc: DocumentStore, ids: Iterable<NodeId>): boolean {
  const targets = alignable(doc, ids);
  return targets.length > 1 || (targets[0] !== undefined && !!containerOf(doc, targets[0]));
}

/** ¿Hay al menos tres para repartir? */
export function canDistribute(doc: DocumentStore, ids: Iterable<NodeId>): boolean {
  return alignable(doc, ids).length > 2;
}

/** Lo que estaba en un píxel entero sigue en uno: centrar no deja bordes borrosos. */
const toPixel = (position: number, delta: number) =>
  Math.abs(position - Math.round(position)) < 1e-6
    ? Math.round(position + delta) - position
    : delta;

/**
 * Alinea los nodos por sus cajas en la página. Con varios, a la caja que los envuelve; con
 * uno solo, a su contenedor (si es un marco o un grupo; en la página no hace nada).
 */
export const alignNodes = defineCommand<AlignNodesArgs>({
  id: 'nodes.align',
  run(ctx, args) {
    const { doc } = ctx;
    const ids = alignable(doc, args.ids ?? ctx.selection);
    const boxes = ids.map((id) => doc.worldBounds(id) as Rect);
    let reference: Rect | undefined;
    if (ids.length === 1) {
      const parent = containerOf(doc, ids[0] as NodeId);
      reference = parent === undefined ? undefined : doc.worldBounds(parent);
    } else {
      reference = unionRects(boxes);
    }
    if (!reference) return;
    const target = reference;
    ids.forEach((id, i) => {
      const box = boxes[i] as Rect;
      const dx = toPixel(box.x, horizontal(args.edge, box, target));
      const dy = toPixel(box.y, vertical(args.edge, box, target));
      if (dx !== 0 || dy !== 0) {
        transformNodes.run(ctx, { ids: [id], matrix: translation(dx, dy) });
      }
    });
  },
});

function horizontal(edge: AlignEdge, box: Rect, target: Rect): number {
  switch (edge) {
    case 'left':
      return target.x - box.x;
    case 'center':
      return target.x + target.width / 2 - (box.x + box.width / 2);
    case 'right':
      return target.x + target.width - (box.x + box.width);
    default:
      return 0;
  }
}

function vertical(edge: AlignEdge, box: Rect, target: Rect): number {
  switch (edge) {
    case 'top':
      return target.y - box.y;
    case 'middle':
      return target.y + target.height / 2 - (box.y + box.height / 2);
    case 'bottom':
      return target.y + target.height - (box.y + box.height);
    default:
      return 0;
  }
}

export interface DistributeNodesArgs {
  ids?: readonly NodeId[];
  /** `x`: espacios iguales en horizontal; `y`: en vertical. */
  axis: 'x' | 'y';
}

/**
 * Deja el mismo espacio entre nodos consecutivos (al menos tres): los de los extremos no se
 * mueven y los del medio se reparten, en el orden en que están en la página.
 */
export const distributeNodes = defineCommand<DistributeNodesArgs>({
  id: 'nodes.distribute',
  run(ctx, args) {
    const { doc } = ctx;
    const start = (box: Rect) => (args.axis === 'x' ? box.x : box.y);
    const length = (box: Rect) => (args.axis === 'x' ? box.width : box.height);
    const items = alignable(doc, args.ids ?? ctx.selection)
      .map((id) => ({ id, box: doc.worldBounds(id) }))
      .filter((item): item is { id: NodeId; box: Rect } => item.box !== undefined)
      .sort((a, b) => start(a.box) - start(b.box));
    if (items.length < 3) return;
    const first = items[0] as { box: Rect };
    const last = items.at(-1) as { box: Rect };
    const span = start(last.box) + length(last.box) - start(first.box);
    const occupied = items.reduce((sum, item) => sum + length(item.box), 0);
    const gap = (span - occupied) / (items.length - 1);
    let cursor = start(first.box);
    for (const item of items) {
      const delta = toPixel(start(item.box), cursor - start(item.box));
      if (Math.abs(delta) > 1e-9) {
        const matrix = args.axis === 'x' ? translation(delta, 0) : translation(0, delta);
        transformNodes.run(ctx, { ids: [item.id], matrix });
      }
      cursor += length(item.box) + gap;
    }
  },
});
