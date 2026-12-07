import { translation } from '../geometry/matrix';
import { type Rect, unionRects } from '../geometry/rect';
import type { NodeId } from '../model/patch';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';
import { transformNodes } from './transform';

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface AlignNodesArgs {
  /** Por defecto, la selección. */
  ids?: readonly NodeId[];
  edge: AlignEdge;
}

/**
 * Alinea los nodos por sus cajas en la página. Con varios, a la caja que los envuelve; con
 * uno solo, a su contenedor (si es un marco o un grupo; en la página no hace nada).
 */
export const alignNodes = defineCommand<AlignNodesArgs>({
  id: 'nodes.align',
  run(ctx, args) {
    const { doc } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection).filter(
      (id) => doc.worldBounds(id) !== undefined,
    );
    const boxes = ids.map((id) => doc.worldBounds(id) as Rect);
    let reference: Rect | undefined;
    if (ids.length === 1) {
      const parent = doc.parentOf(ids[0] as NodeId);
      // Un contenedor de escena (marco o grupo); la página no tiene caja.
      const inScene =
        parent !== undefined && parent !== doc.rootId && doc.parentOf(parent) !== doc.rootId;
      reference = inScene ? doc.worldBounds(parent) : undefined;
    } else {
      reference = unionRects(boxes);
    }
    if (!reference) return;
    const target = reference;
    ids.forEach((id, i) => {
      const box = boxes[i] as Rect;
      const dx = horizontal(args.edge, box, target);
      const dy = vertical(args.edge, box, target);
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
    const items = sceneTargets(doc, args.ids ?? ctx.selection)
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
      const delta = cursor - start(item.box);
      if (Math.abs(delta) > 1e-9) {
        const matrix = args.axis === 'x' ? translation(delta, 0) : translation(0, delta);
        transformNodes.run(ctx, { ids: [item.id], matrix });
      }
      cursor += length(item.box) + gap;
    }
  },
});
