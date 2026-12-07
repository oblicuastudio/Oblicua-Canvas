import { cloneJson, type NodeProps } from '@oblik/format';
import { sceneTargets } from '../commands/helpers';
import { type Matrix, multiply, translation } from '../geometry/matrix';
import { type Rect, transformRect, unionRects } from '../geometry/rect';
import { ModelError } from '../model/errors';
import type { NodeId } from '../model/patch';
import { type DocumentStore, transformOf } from '../model/store';
import type { CreateInput, Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { instantiate, isInstanceCopy, syncInstance } from './instances';

export interface CreateComponentArgs {
  ids?: readonly NodeId[];
  /** Nombre si se arma un componente nuevo alrededor de varias capas ("Componente 1"). */
  name: string;
}

/**
 * Crear componente (Ctrl/⌘+Alt+K, como Figma): un marco elegido pasa a ser componente, con sus
 * hijos; cualquier otra selección (del mismo contenedor) queda dentro de un componente nuevo
 * del tamaño de lo elegido. Devuelve el componente, que queda elegido.
 */
export const createComponent = defineCommand<CreateComponentArgs, NodeId>({
  id: 'components.create',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection);
    const [first] = ids;
    if (first === undefined) throw new ModelError('invalid-operation', 'No hay nada elegido');
    if (ids.some((id) => isInstanceCopy(doc.get(id)))) {
      throw new ModelError(
        'invalid-operation',
        'Las capas de una instancia no pueden ser componentes',
      );
    }
    const parent = doc.parentOf(first) as NodeId;
    if (ids.some((id) => doc.parentOf(id) !== parent)) {
      throw new ModelError(
        'invalid-operation',
        'Para crear un componente, las capas tienen que estar en el mismo contenedor',
      );
    }
    const node = doc.require(first);
    if (ids.length === 1 && node.type === 'frame') {
      const component = replaceType(tx, first, 'component', { description: '' });
      ctx.select([component]);
      return component;
    }

    const boxes = ids
      .map((id) => boxInParent(doc, id))
      .filter((box): box is Rect => box !== undefined);
    const bounds = unionRects(boxes) ?? { x: 0, y: 0, width: 0, height: 0 };
    const index = Math.max(...ids.map((id) => doc.indexOf(id))) + 1;
    const component = tx.create(
      'component',
      {
        name: ids.length === 1 ? node.name || args.name : args.name,
        transform: [1, 0, 0, 1, bounds.x, bounds.y],
        size: { width: bounds.width, height: bounds.height },
        fills: [],
        clipsContent: false,
      },
      parent,
      index,
    );
    const shift = translation(-bounds.x, -bounds.y);
    ids.forEach((id, i) => {
      const transform = transformOf(doc.require(id)) as Matrix;
      tx.move(id, component, i);
      tx.set(id, 'transform', multiply(shift, transform));
    });
    ctx.select([component]);
    return component;
  },
});

export interface CreateInstanceArgs {
  componentId: NodeId;
  /** Contenedor (por defecto, la página actual). */
  parent?: NodeId;
  /** Esquina superior izquierda en el contenedor (por defecto, a la derecha del componente). */
  position?: { x: number; y: number };
}

/** Crea una instancia de un componente y la elige. */
export const createInstance = defineCommand<CreateInstanceArgs, NodeId>({
  id: 'components.instance',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const component = doc.get(args.componentId);
    if (component?.type !== 'component') {
      throw new ModelError('invalid-operation', 'No es un componente');
    }
    const parent = args.parent ?? ctx.currentPage;
    let position = args.position;
    if (!position) {
      const box = doc.worldBounds(args.componentId);
      position = box ? { x: box.x + box.width + 40, y: box.y } : { x: 0, y: 0 };
    }
    const id = instantiate(tx, args.componentId, parent, undefined, [
      1,
      0,
      0,
      1,
      position.x,
      position.y,
    ]);
    ctx.select([id]);
    return id;
  },
});

export interface InstanceArgs {
  ids?: readonly NodeId[];
}

/**
 * Desacoplar instancia (Ctrl/⌘+Alt+B): pasa a ser un marco común, con sus capas como están y
 * sin vínculo con el componente. Devuelve los marcos.
 */
export const detachInstance = defineCommand<InstanceArgs | undefined, NodeId[]>({
  id: 'components.detach',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const result: NodeId[] = [];
    for (const id of sceneTargets(doc, args?.ids ?? ctx.selection)) {
      const node = doc.get(id);
      if (node?.type !== 'instance' || isInstanceCopy(node)) {
        result.push(id);
        continue;
      }
      for (const descendant of doc.descendants(id)) unlink(tx, descendant);
      result.push(replaceType(tx, id, 'frame', {}));
    }
    ctx.select(result);
    return result;
  },
});

/** Restablecer cambios: las instancias vuelven a ser iguales a su componente. */
export const resetInstance = defineCommand<InstanceArgs | undefined, NodeId[]>({
  id: 'components.reset',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args?.ids ?? ctx.selection).filter(
      (id) => doc.get(id)?.type === 'instance' && !isInstanceCopy(doc.get(id)),
    );
    for (const id of ids) {
      for (const node of [id, ...doc.descendants(id)]) {
        const props = doc.get(node);
        if (props && 'overrides' in props && props.overrides && props.overrides.length > 0) {
          tx.set(node, 'overrides', []);
        }
      }
      syncInstance(tx, id);
    }
    return ids;
  },
});

export interface SwapInstanceArgs {
  ids?: readonly NodeId[];
  componentId: NodeId;
}

/**
 * Intercambiar instancia: la instancia pasa a ser de otro componente, en su lugar y con su
 * tamaño. Sus capas se rehacen desde el componente nuevo (los cambios propios se pierden).
 */
export const swapInstance = defineCommand<SwapInstanceArgs, NodeId[]>({
  id: 'components.swap',
  run(ctx, args) {
    const { doc, tx } = ctx;
    if (doc.get(args.componentId)?.type !== 'component') {
      throw new ModelError('invalid-operation', 'No es un componente');
    }
    const result: NodeId[] = [];
    for (const id of sceneTargets(doc, args.ids ?? ctx.selection)) {
      const node = doc.get(id);
      if (node?.type !== 'instance' || isInstanceCopy(node)) continue;
      const parent = doc.parentOf(id) as NodeId;
      const index = doc.indexOf(id);
      const transform = node.transform;
      tx.delete(id);
      result.push(instantiate(tx, args.componentId, parent, index, transform));
    }
    ctx.select(result);
    return result;
  },
});

// ── Internos ───────────────────────────────────────────────────────────────────

/** Saca el vínculo con un componente de una copia (queda como un nodo común). */
function unlink(tx: Transaction, id: NodeId): void {
  const node = tx.doc.get(id) as { componentRef?: string; overrides?: string[] } | undefined;
  if (node?.componentRef) tx.set(id, 'componentRef', '');
  if (node?.overrides && node.overrides.length > 0) tx.set(id, 'overrides', []);
}

/**
 * Cambia el tipo de un contenedor con forma (marco, componente o instancia): crea el nuevo en
 * su lugar con las mismas propiedades y le pasa los hijos.
 */
function replaceType(
  tx: Transaction,
  id: NodeId,
  type: 'frame' | 'component',
  extra: Record<string, unknown>,
): NodeId {
  const doc = tx.doc;
  const node = doc.require(id);
  const parent = doc.parentOf(id) as NodeId;
  const index = doc.indexOf(id);
  const props: Record<string, unknown> = {};
  const skip = new Set(['id', 'type', 'componentId', 'componentRef', 'overrides', 'description']);
  for (const [key, value] of Object.entries(node as NodeProps)) {
    if (!skip.has(key) && value !== undefined) props[key] = cloneJson(value);
  }
  const replacement = tx.create(
    type,
    { ...props, ...extra } as CreateInput<'frame'>,
    parent,
    index + 1,
  );
  for (const [i, child] of [...doc.childrenOf(id)].entries()) tx.move(child, replacement, i);
  tx.delete(id);
  return replacement;
}

function boxInParent(doc: DocumentStore, id: NodeId): Rect | undefined {
  const local = doc.localBounds(id);
  const transform = transformOf(doc.require(id));
  return local && transform ? transformRect(transform, local) : undefined;
}
