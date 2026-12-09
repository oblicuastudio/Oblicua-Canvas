import type { DocumentStore, MoveNodesArgs, NodeId } from '@oblicua-canvas/core';

/** Una fila del panel de capas. Los hijos van solo si el contenedor está desplegado. */
export interface LayerItem {
  readonly id: NodeId;
  readonly hasChildren: boolean;
  readonly children: readonly LayerItem[];
}

/**
 * Filas del panel de capas para una página. Como en todo editor, lo de más arriba en el
 * lienzo va primero: es el orden de pintado al revés. Solo se arman los hijos de lo
 * desplegado, así un documento grande no recorre todos sus nodos.
 */
export function layerItems(
  doc: DocumentStore,
  page: NodeId,
  expanded: ReadonlySet<NodeId>,
): LayerItem[] {
  const build = (id: NodeId): LayerItem => {
    const children = doc.childrenOf(id);
    return {
      id,
      hasChildren: children.length > 0,
      children: expanded.has(id) ? [...children].reverse().map(build) : [],
    };
  };
  return [...doc.childrenOf(page)].reverse().map(build);
}

/** Contenedores que hay que desplegar para que se vea la selección. */
export function ancestorsToExpand(
  doc: DocumentStore,
  page: NodeId,
  selection: readonly NodeId[],
): NodeId[] {
  const result = new Set<NodeId>();
  for (const id of selection) {
    if (!doc.has(id)) continue;
    for (const ancestor of doc.ancestors(id)) {
      if (ancestor === page || ancestor === doc.rootId) break;
      result.add(ancestor);
    }
  }
  return [...result];
}

export type DropPosition = 'before' | 'after' | 'on';

/**
 * Qué mover y a dónde al soltar capas en el panel. `before` es arriba de la fila (en el
 * lienzo, delante), `after` abajo (detrás) y `on` adentro de un marco o grupo (arriba de
 * todo). `undefined` si no se puede soltar ahí.
 */
export function dropMove(
  doc: DocumentStore,
  keys: readonly NodeId[],
  target: NodeId,
  position: DropPosition,
): MoveNodesArgs | undefined {
  const ids = keys.filter((id) => doc.has(id));
  if (ids.length === 0 || !doc.has(target)) return undefined;
  const parent = position === 'on' ? target : doc.parentOf(target);
  if (parent === undefined) return undefined;
  const type = doc.typeOf(parent);
  if (
    position === 'on' &&
    type !== 'frame' &&
    type !== 'component' &&
    type !== 'componentSet' &&
    type !== 'group' &&
    type !== 'boolean'
  ) {
    return undefined;
  }
  // Nada puede quedar dentro de sí mismo.
  if (ids.some((id) => id === parent || doc.isAncestorOf(id, parent))) return undefined;
  if (position === 'on') return { ids, parent };
  if (ids.includes(target)) return undefined;
  const moving = new Set(ids);
  const remaining = doc.childrenOf(parent).filter((child) => !moving.has(child));
  const at = remaining.indexOf(target);
  const index = position === 'before' ? at + 1 : at;
  return index >= remaining.length ? { ids, parent } : { ids, parent, index };
}
