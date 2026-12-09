import {
  type BooleanOperation,
  isGroupLike,
  type NodeInputOf,
  type SceneNodeType,
} from '@oblicua-canvas/format';
import {
  createComponent,
  createInstance,
  detachInstance,
  resetInstance,
  swapInstance,
} from '../components/commands';
import { instantiate } from '../components/instances';
import {
  addVariant,
  bindComponentProperty,
  combineAsVariants,
  setComponentProperty,
  setInstanceProperty,
} from '../components/variant-commands';
import { applyToVector, invert, type Matrix, multiply, translation } from '../geometry/matrix';
import { type Rect, transformRect, unionRects } from '../geometry/rect';
import { ModelError } from '../model/errors';
import type { NodeId } from '../model/patch';
import { type DocumentStore, transformOf } from '../model/store';
import type { CreateInput, Transaction } from '../model/transaction';
import { type CommandContext, defineCommand } from '../session/command';
import { alignNodes, distributeNodes } from './align';
import { pasteNodes } from './clipboard';
import { documentOrder, sceneTargets, topLevel } from './helpers';
import { replaceText, setTextRangeStyle, setTextStyle } from './text';
import { transformNodes } from './transform';

// ── Crear ──────────────────────────────────────────────────────────────────────

export type CreateNodeArgs = {
  [T in SceneNodeType]: {
    type: T;
    props: CreateInput<T>;
    /** Contenedor; por defecto, la página actual. */
    parent?: NodeId;
    /** Posición; por defecto, arriba de todo. */
    index?: number;
    /** Seleccionar el nodo nuevo (por defecto, sí). */
    select?: boolean;
  };
}[SceneNodeType];

export const createNode = defineCommand<CreateNodeArgs, NodeId>({
  id: 'nodes.create',
  run(ctx, args) {
    const parent = args.parent ?? ctx.currentPage;
    const id = ctx.tx.create(
      args.type,
      args.props as CreateInput<typeof args.type>,
      parent,
      args.index,
    );
    if (args.select !== false) ctx.select([id]);
    return id;
  },
});

// ── Eliminar ───────────────────────────────────────────────────────────────────

export interface DeleteNodesArgs {
  /** Por defecto, la selección. Puede incluir páginas (nunca la última). */
  ids?: readonly NodeId[];
}

export const deleteNodes = defineCommand<DeleteNodesArgs | undefined>({
  id: 'nodes.delete',
  run(ctx, args) {
    const ids = [...(args?.ids ?? ctx.selection)].filter((id) => id !== ctx.doc.rootId);
    for (const id of documentOrder(ctx.doc, topLevel(ctx.doc, ids))) ctx.tx.delete(id);
    if (!ctx.doc.has(ctx.currentPage)) {
      const first = ctx.doc.pages()[0];
      if (first !== undefined) ctx.goToPage(first);
    }
    ctx.select([]);
  },
});

// ── Modificar propiedades ──────────────────────────────────────────────────────

export interface UpdateNodesArgs {
  /** Por defecto, la selección. */
  ids?: readonly NodeId[];
  props: Readonly<Record<string, unknown>>;
  /** Para fusionar cambios seguidos en un solo paso del historial (por ejemplo, un control deslizante). */
  mergeKey?: string;
}

export const updateNodes = defineCommand<UpdateNodesArgs>({
  id: 'nodes.update',
  run(ctx, args) {
    for (const id of args.ids ?? ctx.selection) ctx.tx.update(id, args.props);
  },
  mergeKey: (args) => args.mergeKey,
});

// ── Desplazar ──────────────────────────────────────────────────────────────────

export interface TranslateNodesArgs {
  ids?: readonly NodeId[];
  /** Desplazamiento en coordenadas de la página. */
  dx: number;
  dy: number;
}

export const translateNodes = defineCommand<TranslateNodesArgs>({
  id: 'nodes.translate',
  run(ctx, args) {
    for (const id of sceneTargets(ctx.doc, args.ids ?? ctx.selection)) {
      translate(ctx.tx, id, args.dx, args.dy);
    }
  },
});

function translate(tx: Transaction, id: NodeId, dx: number, dy: number): void {
  const doc = tx.doc;
  const transform = transformOf(doc.require(id));
  const parent = doc.parentOf(id);
  if (!transform || parent === undefined) return;
  const toLocal = invert(doc.worldTransform(parent));
  if (!toLocal) return;
  const delta = applyToVector(toLocal, { x: dx, y: dy });
  const [a, b, c, d, e, f] = transform;
  tx.set(id, 'transform', [a, b, c, d, e + delta.x, f + delta.y]);
}

// ── Mover a otro contenedor o reordenar ────────────────────────────────────────

export interface MoveNodesArgs {
  ids: readonly NodeId[];
  parent: NodeId;
  /**
   * Posición en el contenedor, contada sin los nodos que se mueven. Por defecto, arriba
   * de todo. Los nodos quedan juntos y en su orden original.
   */
  index?: number;
  /** Mantener la posición visual al cambiar de contenedor (por defecto, sí). */
  keepPosition?: boolean;
}

export const moveNodes = defineCommand<MoveNodesArgs>({
  id: 'nodes.move',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = documentOrder(doc, topLevel(doc, args.ids));
    const moving = new Set(ids);
    const remaining = doc.childrenOf(args.parent).filter((child) => !moving.has(child));
    const anchor = args.index === undefined ? undefined : remaining[args.index];

    for (const id of ids) {
      const world = doc.worldTransform(id);
      tx.move(id, args.parent, anchor === undefined ? undefined : indexBefore(doc, anchor, id));
      if (args.keepPosition !== false && transformOf(doc.require(id))) {
        const toLocal = invert(doc.worldTransform(args.parent));
        if (toLocal) tx.set(id, 'transform', multiply(toLocal, world));
      }
    }
  },
});

/** Posición que deja a `id` justo debajo de `anchor`, contada después de quitar `id`. */
function indexBefore(doc: DocumentStore, anchor: NodeId, id: NodeId): number {
  const parent = doc.parentOf(anchor);
  const siblings = parent === undefined ? [] : doc.childrenOf(parent);
  const anchorIndex = siblings.indexOf(anchor);
  const ownIndex = siblings.indexOf(id);
  return ownIndex >= 0 && ownIndex < anchorIndex ? anchorIndex - 1 : anchorIndex;
}

// ── Reordenar ──────────────────────────────────────────────────────────────────

export interface ReorderNodesArgs {
  ids?: readonly NodeId[];
  direction: 'forward' | 'backward' | 'front' | 'back';
}

export const reorderNodes = defineCommand<ReorderNodesArgs>({
  id: 'nodes.reorder',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = (args.ids ?? ctx.selection).filter((id) => doc.has(id) && id !== doc.rootId);
    const byParent = new Map<NodeId, Set<NodeId>>();
    for (const id of ids) {
      const parent = doc.parentOf(id);
      if (parent === undefined) continue;
      const group = byParent.get(parent) ?? new Set<NodeId>();
      group.add(id);
      byParent.set(parent, group);
    }

    for (const [parent, chosen] of byParent) {
      const ordered = doc.childrenOf(parent).filter((child) => chosen.has(child));
      switch (args.direction) {
        case 'front':
          for (const id of ordered) tx.move(id, parent);
          break;
        case 'back':
          ordered.forEach((id, i) => {
            tx.move(id, parent, i);
          });
          break;
        case 'forward':
          for (const id of [...ordered].reverse()) {
            const siblings = doc.childrenOf(parent);
            const index = siblings.indexOf(id);
            const above = siblings[index + 1];
            if (above !== undefined && !chosen.has(above)) tx.move(id, parent, index + 1);
          }
          break;
        case 'backward':
          for (const id of ordered) {
            const siblings = doc.childrenOf(parent);
            const index = siblings.indexOf(id);
            const below = siblings[index - 1];
            if (below !== undefined && !chosen.has(below)) tx.move(id, parent, index - 1);
          }
          break;
      }
    }
  },
});

// ── Duplicar ───────────────────────────────────────────────────────────────────

export interface DuplicateNodesArgs {
  ids?: readonly NodeId[];
}

/** Duplica en el lugar (cada copia queda justo arriba de su original) y selecciona las copias. */
export const duplicateNodes = defineCommand<DuplicateNodesArgs | undefined, NodeId[]>({
  id: 'nodes.duplicate',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const copies: NodeId[] = [];
    for (const id of sceneTargets(doc, args?.ids ?? ctx.selection)) {
      const parent = doc.parentOf(id);
      if (parent === undefined) continue;
      copies.push(cloneSubtree(tx, id, parent, doc.indexOf(id) + 1));
    }
    ctx.select(copies);
    return copies;
  },
});

function cloneSubtree(tx: Transaction, sourceId: NodeId, parent: NodeId, index: number): NodeId {
  const source = tx.doc.require(sourceId);
  // Duplicar un componente principal crea una instancia (como copiar y pegar en Figma).
  if (source.type === 'component') {
    return instantiate(tx, sourceId, parent, index, source.transform);
  }
  const { id: _source, ...props } = source;
  const copyId = tx.create(
    props.type as SceneNodeType,
    props as CreateInput<SceneNodeType>,
    parent,
    index,
  );
  tx.doc.childrenOf(sourceId).forEach((child, i) => {
    cloneSubtree(tx, child, copyId, i);
  });
  return copyId;
}

// ── Agrupar y desagrupar ───────────────────────────────────────────────────────

export interface GroupNodesArgs {
  ids?: readonly NodeId[];
  name?: string;
}

/** Agrupa nodos del mismo contenedor sin moverlos visualmente. Devuelve el id del grupo. */
export const groupNodes = defineCommand<GroupNodesArgs | undefined, NodeId>({
  id: 'nodes.group',
  run(ctx, args) {
    return wrapNodes(ctx, sceneTargets(ctx.doc, args?.ids ?? ctx.selection), {
      type: 'group',
      name: args?.name ?? '',
    });
  },
});

/**
 * Mete nodos del mismo contenedor en un grupo o en una operación booleana nueva, en el
 * lugar del de más arriba y sin moverlos visualmente.
 */
function wrapNodes(
  ctx: CommandContext,
  ids: readonly NodeId[],
  wrapper:
    | { type: 'group'; name: string }
    | { type: 'boolean'; name: string; props: Partial<NodeInputOf<'boolean'>> },
): NodeId {
  {
    const { doc, tx } = ctx;
    const first = ids[0];
    if (first === undefined) throw new ModelError('invalid-operation', 'No hay nada para agrupar');
    const parent = doc.parentOf(first) as NodeId;
    if (ids.some((id) => doc.parentOf(id) !== parent)) {
      throw new ModelError(
        'invalid-operation',
        'Para agrupar, las capas tienen que estar en el mismo contenedor',
      );
    }

    const boxes = ids
      .map((id) => boxInParent(doc, id))
      .filter((box): box is Rect => box !== undefined);
    const bounds = unionRects(boxes) ?? { x: 0, y: 0, width: 0, height: 0 };
    const topIndex = Math.max(...ids.map((id) => doc.indexOf(id)));
    const transform: [number, number, number, number, number, number] = [
      1,
      0,
      0,
      1,
      bounds.x,
      bounds.y,
    ];
    const groupId =
      wrapper.type === 'group'
        ? tx.create('group', { name: wrapper.name, transform }, parent, topIndex + 1)
        : tx.create(
            'boolean',
            { ...wrapper.props, name: wrapper.name, transform },
            parent,
            topIndex + 1,
          );
    const shift = translation(-bounds.x, -bounds.y);
    ids.forEach((id, i) => {
      const transform = transformOf(doc.require(id)) as Matrix;
      tx.move(id, groupId, i);
      tx.set(id, 'transform', multiply(shift, transform));
    });
    ctx.select([groupId]);
    return groupId;
  }
}

export interface BooleanNodesArgs {
  ids?: readonly NodeId[];
  operation: BooleanOperation;
  /** Nombre de la capa nueva ("Unión", "Resta"…). */
  name: string;
}

/**
 * Operación booleana viva (como en Figma): con una operación booleana elegida, le cambia la
 * operación; con varias capas del mismo contenedor, las mete en una nueva, que toma los
 * rellenos y trazos de la de más abajo. Devuelve la operación booleana.
 */
export const booleanNodes = defineCommand<BooleanNodesArgs, NodeId>({
  id: 'nodes.boolean',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection);
    const [only] = ids;
    if (ids.length === 1 && only !== undefined && doc.typeOf(only) === 'boolean') {
      tx.set(only, 'booleanOperation', args.operation);
      ctx.select([only]);
      return only;
    }
    if (ids.length < 2) {
      throw new ModelError('invalid-operation', 'Hacen falta al menos dos capas');
    }
    const bottom = [...ids].sort((a, b) => doc.indexOf(a) - doc.indexOf(b))[0] as NodeId;
    const base = doc.require(bottom);
    const style: Partial<NodeInputOf<'boolean'>> =
      'fills' in base && 'strokes' in base
        ? {
            fills: base.fills,
            strokes: base.strokes,
            strokeWeight: base.strokeWeight,
            strokeAlign: base.strokeAlign,
            strokeDashes: base.strokeDashes,
            strokeCap: base.strokeCap,
            strokeJoin: base.strokeJoin,
            strokeMiterLimit: base.strokeMiterLimit,
          }
        : {};
    return wrapNodes(ctx, ids, {
      type: 'boolean',
      name: args.name,
      props: { ...style, booleanOperation: args.operation },
    });
  },
});

export interface UseAsMaskArgs {
  ids?: readonly NodeId[];
  /** Nombre del grupo que se crea con varias capas ("Grupo de máscara"). */
  groupName: string;
}

/**
 * Usar como máscara (Ctrl/⌘+Alt+M, como Figma). Con una capa, la vuelve máscara (o deja de
 * serlo). Con varias del mismo contenedor, las agrupa y la de más abajo pasa a ser la
 * máscara de las demás. Devuelve lo que queda elegido.
 */
export const useAsMask = defineCommand<UseAsMaskArgs, NodeId[]>({
  id: 'nodes.useAsMask',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection);
    const [only] = ids;
    if (only === undefined) throw new ModelError('invalid-operation', 'No hay nada elegido');
    if (ids.length === 1) {
      const node = doc.require(only);
      tx.set(only, 'isMask', !('isMask' in node && node.isMask));
      return [only];
    }
    const bottom = [...ids].sort((a, b) => doc.indexOf(a) - doc.indexOf(b))[0] as NodeId;
    const group = wrapNodes(ctx, ids, { type: 'group', name: args.groupName });
    tx.set(bottom, 'isMask', true);
    return [group];
  },
});

/** Caja de un nodo en el espacio de su contenedor. */
function boxInParent(doc: DocumentStore, id: NodeId): Rect | undefined {
  const local = doc.localBounds(id);
  const transform = transformOf(doc.require(id));
  return local && transform ? transformRect(transform, local) : undefined;
}

export interface UngroupNodesArgs {
  ids?: readonly NodeId[];
}

/** Disuelve grupos: sus hijos pasan al contenedor del grupo, en su lugar y sin moverse. */
export const ungroupNodes = defineCommand<UngroupNodesArgs | undefined, NodeId[]>({
  id: 'nodes.ungroup',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const released: NodeId[] = [];
    for (const groupId of sceneTargets(doc, args?.ids ?? ctx.selection)) {
      if (!isGroupLike(doc.typeOf(groupId))) continue;
      const parent = doc.parentOf(groupId) as NodeId;
      const index = doc.indexOf(groupId);
      const groupTransform = transformOf(doc.require(groupId)) as Matrix;
      [...doc.childrenOf(groupId)].forEach((child, i) => {
        const transform = transformOf(doc.require(child)) as Matrix;
        tx.move(child, parent, index + i);
        tx.set(child, 'transform', multiply(groupTransform, transform));
        released.push(child);
      });
      if (doc.has(groupId)) tx.delete(groupId);
    }
    ctx.select(released);
    return released;
  },
});

// ── Páginas ────────────────────────────────────────────────────────────────────

export interface CreatePageArgs {
  name?: string;
}

export const createPage = defineCommand<CreatePageArgs | undefined, NodeId>({
  id: 'pages.create',
  run(ctx, args) {
    const id = ctx.tx.create('page', { name: args?.name ?? '' }, ctx.doc.rootId);
    ctx.goToPage(id);
    ctx.select([]);
    return id;
  },
});

/** Todos los comandos incluidos, por id. */
export const builtinCommands = {
  createNode,
  deleteNodes,
  updateNodes,
  translateNodes,
  moveNodes,
  reorderNodes,
  duplicateNodes,
  groupNodes,
  ungroupNodes,
  booleanNodes,
  useAsMask,
  createComponent,
  createInstance,
  detachInstance,
  resetInstance,
  swapInstance,
  combineAsVariants,
  addVariant,
  setInstanceProperty,
  setComponentProperty,
  bindComponentProperty,
  createPage,
  transformNodes,
  pasteNodes,
  alignNodes,
  distributeNodes,
  setTextStyle,
  replaceText,
  setTextRangeStyle,
} as const;
