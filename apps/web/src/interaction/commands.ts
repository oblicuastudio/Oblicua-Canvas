import {
  applyToPoint,
  type CommandContext,
  defineCommand,
  duplicateNodes,
  ModelError,
  moveNodes,
  multiply,
  type NodeId,
  rotation,
  sceneTargets,
  transformNodes,
  transformOf,
  transformRect,
  translation,
  unionRects,
} from '@oblicua-canvas/core';
import {
  AutoLayout,
  Constraints,
  isFrameLike,
  isGroupLike,
  LayoutChild,
} from '@oblicua-canvas/format';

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
    if (!args.duplicate && (args.dx !== 0 || args.dy !== 0)) {
      const current = doc.parentOf(ids[0] as NodeId);
      if (parent === undefined || parent === current) reorderInLayout(ctx, ids);
    }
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

/**
 * Arrastrar dentro de un auto-layout reordena (como Figma): el nodo queda en el lugar que
 * le toca por donde lo soltaron sobre el eje principal, y el auto-layout lo acomoda. Solo
 * con nodos del mismo contenedor en fila o columna sin saltos de línea.
 */
function reorderInLayout(ctx: CommandContext, ids: readonly NodeId[]): void {
  const { doc, tx } = ctx;
  const parent = doc.parentOf(ids[0] as NodeId);
  if (parent === undefined || ids.some((id) => doc.parentOf(id) !== parent)) return;
  const layout = (doc.get(parent) as { layout?: { mode: string; wrap: boolean } }).layout;
  if (!layout || layout.mode === 'grid' || layout.wrap) return;
  const vertical = layout.mode === 'vertical';
  const centerOf = (id: NodeId): number | undefined => {
    const local = doc.localBounds(id);
    const transform = transformOf(doc.require(id));
    if (!local || !transform) return undefined;
    const box = transformRect(transform, local);
    return vertical ? box.y + box.height / 2 : box.x + box.width / 2;
  };
  const absolute = (id: NodeId) =>
    (doc.get(id) as { layoutChild?: { absolute?: boolean } }).layoutChild?.absolute === true;
  const moving = new Set(ids);
  if (ids.some(absolute)) return;
  const dropped = ids.map(centerOf).filter((center) => center !== undefined);
  if (dropped.length === 0) return;
  const center = dropped.reduce((sum, value) => sum + value, 0) / dropped.length;
  const remaining = doc.childrenOf(parent).filter((id) => !moving.has(id));
  let index = 0;
  remaining.forEach((sibling, i) => {
    const siblingCenter = absolute(sibling) ? undefined : centerOf(sibling);
    if (siblingCenter !== undefined && siblingCenter < center) index = i + 1;
  });
  const ordered = doc.childrenOf(parent).filter((id) => moving.has(id));
  ordered.forEach((id, k) => {
    tx.move(id, parent, index + k);
  });
}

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

/** Espacio entre elementos de un auto-layout nuevo (Figma usa 10). */
export const DEFAULT_LAYOUT_GAP = 10;

/**
 * Auto-layout inicial de un marco (vertical, espacio de 10, sin márgenes). Un marco vacío
 * conserva su tamaño: ajustarlo a nada lo dejaría en cero.
 */
function defaultLayout(hasChildren: boolean): AutoLayout {
  return AutoLayout.parse({
    mode: 'vertical',
    gap: DEFAULT_LAYOUT_GAP,
    sizing: hasChildren ? { horizontal: 'fixed', vertical: 'hug' } : { vertical: 'fixed' },
  });
}

export interface AddAutoLayoutArgs {
  ids?: readonly NodeId[];
  /** Nombre del marco que envuelve ("Marco 2"). */
  name: string;
}

/**
 * Agregar auto-layout (Mayús+A, como Figma). Con un solo marco sin auto-layout, se lo agrega
 * (vertical). Con otra selección (formas, grupos, varios nodos del mismo contenedor) los
 * envuelve en un marco nuevo, sin relleno y ajustado a su contenido, en horizontal si la
 * selección es más ancha que alta, con los nodos en el orden en que están sobre ese eje.
 * Devuelve el marco con auto-layout.
 */
export const addAutoLayout = defineCommand<AddAutoLayoutArgs, NodeId>({
  id: 'layout.add',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection);
    const first = ids[0];
    if (first === undefined) throw new ModelError('invalid-operation', 'No hay nada para acomodar');
    const only = ids.length === 1 ? doc.get(first) : undefined;
    if (only && isFrameLike(only.type) && (only as { layout?: unknown }).layout === undefined) {
      tx.set(first, 'layout', defaultLayout(doc.childrenOf(first).length > 0));
      ctx.select([first]);
      return first;
    }

    const parent = doc.parentOf(first) as NodeId;
    if (ids.some((id) => doc.parentOf(id) !== parent)) {
      throw new ModelError(
        'invalid-operation',
        'Para acomodar, las capas tienen que estar en el mismo contenedor',
      );
    }
    const boxes = ids.map((id) => {
      const local = doc.localBounds(id);
      const transform = transformOf(doc.require(id));
      return local && transform ? transformRect(transform, local) : undefined;
    });
    const bounds = unionRects(boxes.filter((box) => box !== undefined)) ?? {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };
    const horizontal = bounds.width > bounds.height;
    const origin = (id: NodeId) => {
      const box = boxes[ids.indexOf(id)];
      return box ? (horizontal ? box.x : box.y) : 0;
    };
    const ordered = [...ids].sort((a, b) => origin(a) - origin(b));
    const topIndex = Math.max(...ids.map((id) => doc.indexOf(id)));
    const frame = tx.create(
      'frame',
      {
        name: args.name,
        transform: [1, 0, 0, 1, bounds.x, bounds.y],
        size: { width: bounds.width, height: bounds.height },
        fills: [],
        clipsContent: false,
        layout: AutoLayout.parse({
          mode: horizontal ? 'horizontal' : 'vertical',
          gap: DEFAULT_LAYOUT_GAP,
          sizing: { horizontal: 'hug', vertical: 'hug' },
        }),
      },
      parent,
      topIndex + 1,
    );
    const shift = translation(-bounds.x, -bounds.y);
    ordered.forEach((id, i) => {
      const transform = transformOf(doc.require(id));
      tx.move(id, frame, i);
      if (transform) tx.set(id, 'transform', multiply(shift, transform));
    });
    ctx.select([frame]);
    return frame;
  },
});

export interface AddLayoutToFramesArgs {
  ids: readonly NodeId[];
}

/** Botón "+" del panel: agrega auto-layout a cada marco que todavía no tiene (sin envolver). */
export const addLayoutToFrames = defineCommand<AddLayoutToFramesArgs>({
  id: 'layout.add-to-frames',
  run(ctx, args) {
    for (const id of args.ids) {
      const node = ctx.doc.get(id) as { layout?: unknown } | undefined;
      if (!node || !isFrameLike(ctx.doc.typeOf(id)) || node.layout !== undefined) continue;
      ctx.tx.set(id, 'layout', defaultLayout(ctx.doc.childrenOf(id).length > 0));
    }
  },
});

const LAYOUT_SCHEMAS = { layout: AutoLayout, layoutChild: LayoutChild, constraints: Constraints };

export interface PatchLayoutArgs {
  ids: readonly NodeId[];
  key: keyof typeof LAYOUT_SCHEMAS;
  /** Campos a cambiar; `padding` y `sizing` se mezclan con lo que ya tienen. `undefined` quita. */
  patch: Readonly<Record<string, unknown>>;
  mergeKey?: string;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Cambia campos del auto-layout, de cómo se acomoda un hijo o de sus constraints, nodo por
 * nodo (cada uno conserva lo suyo). Un auto-layout se cambia solo donde ya existe; los demás
 * se crean con sus valores por defecto.
 */
export const patchLayout = defineCommand<PatchLayoutArgs>({
  id: 'layout.patch',
  run(ctx, args) {
    const schema = LAYOUT_SCHEMAS[args.key];
    for (const id of args.ids) {
      const node = ctx.doc.get(id) as Record<string, unknown> | undefined;
      if (!node) continue;
      const current = node[args.key];
      if (args.key === 'layout' && current === undefined) continue;
      const base = isPlain(current) ? current : {};
      const next: Record<string, unknown> = { ...base };
      for (const [field, value] of Object.entries(args.patch)) {
        const before = next[field];
        next[field] =
          (field === 'padding' || field === 'sizing') && isPlain(before) && isPlain(value)
            ? { ...before, ...value }
            : value;
        if (next[field] === undefined) delete next[field];
      }
      ctx.tx.set(id, args.key, schema.parse(next));
    }
  },
  mergeKey: (args) => args.mergeKey,
});

export interface SetResizingArgs {
  ids: readonly NodeId[];
  axis: 'horizontal' | 'vertical';
  value: 'fixed' | 'hug' | 'fill';
}

/**
 * Ancho o alto de un nodo como en Figma: fijo, ajustado al contenido o que llena el
 * contenedor. Un marco con auto-layout guarda "ajustar" en su `sizing`; un hijo de un
 * auto-layout (o un texto), en su `layoutChild`. Es un solo paso del historial.
 */
export const setResizing = defineCommand<SetResizingArgs>({
  id: 'layout.resizing',
  run(ctx, args) {
    const withLayout = args.ids.filter(
      (id) => (ctx.doc.get(id) as { layout?: unknown } | undefined)?.layout !== undefined,
    );
    if (withLayout.length > 0) {
      patchLayout.run(ctx, {
        ids: withLayout,
        key: 'layout',
        patch: { sizing: { [args.axis]: args.value === 'hug' ? 'hug' : 'fixed' } },
      });
    }
    const children = args.ids.filter((id) => {
      const parent = ctx.doc.parentOf(id);
      const inLayout =
        parent !== undefined &&
        (ctx.doc.get(parent) as { layout?: unknown } | undefined)?.layout !== undefined;
      return inLayout || ctx.doc.typeOf(id) === 'text';
    });
    if (children.length > 0) {
      patchLayout.run(ctx, {
        ids: children,
        key: 'layoutChild',
        patch: { [args.axis]: args.value },
      });
    }
  },
});
