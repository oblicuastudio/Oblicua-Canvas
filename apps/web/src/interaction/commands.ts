import {
  defineCommand,
  duplicateNodes,
  moveNodes,
  type NodeId,
  transformNodes,
  translation,
} from '@oblik/core';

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
          doc.typeOf(current) !== 'group' &&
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
