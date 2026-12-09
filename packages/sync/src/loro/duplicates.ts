import type { LoroTree, LoroTreeNode } from 'loro-crdt';
import { aliveChildren } from './document';

/**
 * Ids repetidos (ADR 0019).
 *
 * Deshacer un borrado recrea los nodos con el mismo id de Oblicua Canvas, pero como nodos nuevos de
 * Loro (Loro no permite mover un nodo borrado). Si dos personas deshacen el mismo borrado a
 * la vez, al juntarse quedan dos nodos vivos con el mismo id. Regla determinista: queda el
 * que aparece primero en el orden del documento (preorden) y los demás se borran con su
 * subárbol. Toda persona que ve las dos copias ve el mismo orden, así que todas eligen igual.
 */

/** Ruta de índices desde la raíz: ordenarlas da el orden del documento (preorden). */
export function documentPath(node: LoroTreeNode): number[] {
  const path: number[] = [];
  for (let current: LoroTreeNode | undefined = node; current; current = current.parent()) {
    path.push(current.index() ?? 0);
  }
  return path.reverse();
}

export function comparePaths(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const diff = (a[i] as number) - (b[i] as number);
    if (diff !== 0) return diff;
  }
  return a.length - b.length;
}

/** Entre varias copias vivas de un mismo id, la que se conserva. */
export function pickSurvivor(copies: readonly LoroTreeNode[]): LoroTreeNode | undefined {
  return [...copies].sort((a, b) => comparePaths(documentPath(a), documentPath(b)))[0];
}

/**
 * Recorre todo el árbol en orden del documento y borra las copias posteriores de cada id.
 * Devuelve cuántas copias borró. No confirma el cambio: eso lo hace quien llama.
 */
export function removeAllDuplicates(tree: LoroTree, root: LoroTreeNode): number {
  const seen = new Set<string>();
  const losers: LoroTreeNode[] = [];
  const visit = (node: LoroTreeNode): void => {
    const id = node.data.get('id');
    if (typeof id === 'string') {
      if (seen.has(id)) {
        losers.push(node);
        return; // su subárbol se va con él
      }
      seen.add(id);
    }
    for (const child of aliveChildren(node)) visit(child);
  };
  visit(root);
  for (const loser of losers) if (!loser.isDeleted()) tree.delete(loser.id);
  return losers.length;
}
