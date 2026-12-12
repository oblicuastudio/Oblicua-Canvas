import type { DocumentStore, NodeId } from '@oblicua-canvas/core';

/**
 * Qué se elige al hacer clic sobre un nodo (ADR 0021):
 *
 * - Por defecto, el nodo de primer nivel que lo contiene (un hijo directo de la página).
 * - Si ya "se entró" a un contenedor (hay seleccionado algo dentro de él), se elige entre
 *   sus hijos: así se pasa de un hermano a otro dentro de un grupo.
 * - Con `deep` (Ctrl/⌘+clic), el nodo mismo, por profundo que esté.
 */
export function clickTarget(
  doc: DocumentStore,
  hit: NodeId,
  selection: readonly NodeId[],
  deep: boolean,
): NodeId {
  if (deep) return hit;
  const chain = chainFromTop(doc, hit);
  const entered = new Set<NodeId>();
  for (const id of selection) for (const ancestor of doc.ancestors(id)) entered.add(ancestor);
  let target = chain[0] ?? hit;
  for (const next of chain.slice(1)) {
    if (!entered.has(target)) break;
    target = next;
  }
  return target;
}

/**
 * Doble clic: baja un nivel desde lo seleccionado hacia el nodo bajo el puntero. Si no hay
 * nada seleccionado en ese camino, elige como un clic. `undefined` si ya no se puede bajar.
 */
export function enterTarget(
  doc: DocumentStore,
  hit: NodeId,
  selection: readonly NodeId[],
): NodeId | undefined {
  const chain = chainFromTop(doc, hit);
  const selected = chain.findIndex((id) => selection.includes(id));
  if (selected === -1) return clickTarget(doc, hit, selection, false);
  return chain[selected + 1];
}

/** Ancestros del nodo desde el hijo de la página hasta él mismo. */
export function chainFromTop(doc: DocumentStore, id: NodeId): NodeId[] {
  const page = doc.pageOf(id);
  // Las secciones no cuentan: lo de adentro se elige como si estuviera en la página (Figma).
  const chain = [id, ...doc.ancestors(id)].filter(
    (node) =>
      node !== doc.rootId && node !== page && (node === id || doc.typeOf(node) !== 'section'),
  );
  return chain.reverse();
}

/**
 * Nodos del mismo nivel que se pueden elegir con el rectángulo de selección: los hijos del
 * contenedor en el que se está trabajando (el de la selección, o la página).
 */
export function marqueeScope(
  doc: DocumentStore,
  page: NodeId,
  selection: readonly NodeId[],
): NodeId {
  const parent = selection[0] === undefined ? undefined : doc.parentOf(selection[0]);
  if (parent === undefined || parent === page) return page;
  return selection.every((id) => doc.parentOf(id) === parent) ? parent : page;
}
