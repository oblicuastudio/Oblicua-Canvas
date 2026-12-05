import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';

/** Ruta de índices desde la raíz: sirve para ordenar nodos como aparecen en el documento. */
function pathOf(doc: DocumentStore, id: NodeId): number[] {
  const path: number[] = [];
  for (
    let current: NodeId | undefined = id;
    current !== undefined;
    current = doc.parentOf(current)
  ) {
    const index = doc.indexOf(current);
    if (index >= 0) path.push(index);
  }
  return path.reverse();
}

function comparePaths(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const diff = (a[i] as number) - (b[i] as number);
    if (diff !== 0) return diff;
  }
  return a.length - b.length;
}

/** Ordena ids en el orden del documento (de abajo hacia arriba en cada contenedor). */
export function documentOrder(doc: DocumentStore, ids: Iterable<NodeId>): NodeId[] {
  const paths = new Map<NodeId, number[]>();
  for (const id of ids) if (doc.has(id)) paths.set(id, pathOf(doc, id));
  return [...paths.keys()].sort((a, b) => comparePaths(paths.get(a) ?? [], paths.get(b) ?? []));
}

/** Quita los nodos que ya están incluidos por un ancestro de la misma lista. */
export function topLevel(doc: DocumentStore, ids: Iterable<NodeId>): NodeId[] {
  const set = new Set([...ids].filter((id) => doc.has(id)));
  return [...set].filter((id) => !doc.ancestors(id).some((ancestor) => set.has(ancestor)));
}

/** Nodos de escena (ni páginas ni el documento), sin repetidos por ancestro, en orden. */
export function sceneTargets(doc: DocumentStore, ids: Iterable<NodeId>): NodeId[] {
  const scene = [...ids].filter(
    (id) => doc.has(id) && id !== doc.rootId && doc.parentOf(id) !== doc.rootId,
  );
  return documentOrder(doc, topLevel(doc, scene));
}
