import {
  applyToPoint,
  defineCommand,
  duplicateNodes,
  moveNodes,
  multiply,
  type NodeId,
  rotation,
  transformNodes,
  translation,
} from '@oblik/core';
import { isGroupLike } from '@oblik/format';

export interface DragNodesArgs {
  ids: readonly NodeId[];
  dx: number;
  dy: number;
  /** Arrastrar una copia y dejar el original en su lugar (Alt). */
  duplicate: boolean;
  /**
   * Contenedor donde soltar: el marco bajo el puntero o la página. `undefined` no cambia
   * de contenedor (por ejemplo, dentro de un grupo).
   */
  parent?: NodeId | undefined;
}

/**
 * Arrastre de la herramienta Mover: desplaza (o duplica y desplaza) y, al soltar sobre otro
 * marco, pasa los nodos a ese marco sin moverlos en pantalla. Es un solo comando para que
 * el gesto quede como un solo paso del historial.
 */
export const dragNodes = defineCommand<DragNodesArgs, NodeId[]>({
  id: 'nodes.drag',
  run(ctx, args) {
    const { doc } = ctx;
    let ids = args.ids.filter((id) => doc.has(id));
    if (args.duplicate) ids = duplicateNodes.run(ctx, { ids });
    if (args.dx !== 0 || args.dy !== 0) {
      transformNodes.run(ctx, { ids, matrix: translation(args.dx, args.dy) });
    }
    const parent = args.parent;
    if (parent !== undefined) {
      const moving = ids.filter((id) => {
        const current = doc.parentOf(id);
        return (
          current !== parent &&
          current !== undefined &&
          !isGroupLike(doc.typeOf(current)) &&
          id !== parent &&
          !doc.isAncestorOf(id, parent)
        );
      });
      if (moving.length > 0) moveNodes.run(ctx, { ids: moving, parent });
    }
    ctx.select(ids);
    return ids;
  },
});

export interface RotateEachArgs {
  ids: readonly NodeId[];
  /** Ángulo final de cada nodo, en radianes (sentido horario en pantalla). */
  angle: number;
}

/**
 * Lleva cada nodo al mismo ángulo, girándolo alrededor de su propio centro. Es el campo
 * "Rotación" del panel de propiedades; con un solo nodo equivale a rotarlo.
 */
export const rotateEach = defineCommand<RotateEachArgs>({
  id: 'nodes.rotate',
  run(ctx, args) {
    for (const id of args.ids) {
      if (!ctx.doc.has(id)) continue;
      const box = ctx.doc.localBounds(id);
      if (!box) continue;
      const world = ctx.doc.worldTransform(id);
      const center = applyToPoint(world, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      const current = Math.atan2(world[1], world[0]);
      const matrix = multiply(
        translation(center.x, center.y),
        multiply(rotation(args.angle - current), translation(-center.x, -center.y)),
      );
      transformNodes.run(ctx, { ids: [id], matrix });
    }
  },
});
