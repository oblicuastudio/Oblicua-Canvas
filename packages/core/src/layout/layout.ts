import { type Rect, transformRect } from '../geometry/rect';
import type { NodeId, Patch } from '../model/patch';
import { type DocumentStore, transformOf } from '../model/store';
import type { Transaction } from '../model/transaction';

/**
 * Auto-layout (H16, ADR 0033). El núcleo no calcula: le pide las cajas a un motor
 * (`LayoutEngine`, en el editor Taffy vía `@oblicua-canvas/layout`) y las escribe en el documento,
 * en la misma transacción que el cambio que las provocó.
 */
export interface LayoutBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutEngine {
  /** Cajas del marco y de todo lo que acomoda adentro, en el espacio de cada contenedor. */
  compute(doc: DocumentStore, frameId: NodeId): Map<NodeId, LayoutBox>;
}

function hasLayout(doc: DocumentStore, id: NodeId): boolean {
  const node = doc.get(id) as { layout?: unknown } | undefined;
  return node?.layout !== undefined && node.layout !== null;
}

/** Sin girar ni espejar, y con tamaño propio (los grupos no tienen): su origen es su esquina. */
export function isUpright(doc: DocumentStore, id: NodeId): boolean {
  const node = doc.require(id);
  const transform = transformOf(node);
  if (!('size' in node) || !transform) return false;
  const [a, b, c, d] = transform;
  return a > 0 && d > 0 && Math.abs(b) < 1e-9 && Math.abs(c) < 1e-9;
}

/** La caja que ocupa un nodo dentro de su contenedor. */
export function boxInParent(doc: DocumentStore, id: NodeId): Rect | undefined {
  const local = doc.localBounds(id);
  const transform = transformOf(doc.require(id));
  return local && transform ? transformRect(transform, local) : undefined;
}

/** El marco con auto-layout más alto que contiene (o es) el nodo, contando la cadena entera. */
function layoutRoot(doc: DocumentStore, id: NodeId): NodeId | undefined {
  let root: NodeId | undefined;
  for (
    let current: NodeId | undefined = id;
    current !== undefined;
    current = doc.parentOf(current)
  ) {
    if (!doc.has(current)) continue;
    if (hasLayout(doc, current)) root = current;
    else if (root !== undefined) break; // un contenedor sin layout corta la cadena
  }
  return root;
}

/**
 * Después de cada comando (con los textos ya medidos): recalcula los marcos con auto-layout
 * afectados y escribe posición y tamaño de lo que acomodan.
 */
export function applyLayout(tx: Transaction, engine: LayoutEngine, from = 0): void {
  const doc = tx.doc;
  const roots = new Set<NodeId>();
  const touch = (id: NodeId | undefined) => {
    if (id === undefined || !doc.has(id)) return;
    const own = layoutRoot(doc, id);
    if (own !== undefined) roots.add(own);
    const parent = doc.parentOf(id);
    if (parent !== undefined) {
      const viaParent = layoutRoot(doc, parent);
      if (viaParent !== undefined) roots.add(viaParent);
    }
  };
  for (const patch of tx.patches.slice(from) as readonly Patch[]) {
    switch (patch.op) {
      case 'set':
        touch(patch.id);
        break;
      case 'create':
        touch(patch.node.id);
        break;
      case 'move':
        touch(patch.id);
        touch(patch.parent);
        break;
      case 'delete':
        break;
    }
  }
  for (const parent of tx.touchedParents()) touch(parent);
  layoutRoots(tx, engine, roots);
}

/**
 * Acomoda todos los marcos con auto-layout del documento (al abrirlo, cuando llega el motor):
 * lo guardado puede haber quedado viejo si se editó sin el motor o con otra versión.
 */
export function applyLayoutEverywhere(tx: Transaction, engine: LayoutEngine): void {
  const doc = tx.doc;
  const roots = new Set<NodeId>();
  for (const page of doc.pages()) {
    for (const id of doc.descendants(page)) {
      if (!hasLayout(doc, id)) continue;
      const root = layoutRoot(doc, id);
      if (root !== undefined) roots.add(root);
    }
  }
  layoutRoots(tx, engine, roots);
}

function layoutRoots(tx: Transaction, engine: LayoutEngine, roots: Iterable<NodeId>): void {
  const doc = tx.doc;
  for (const root of roots) {
    if (!doc.has(root)) continue;
    const boxes = engine.compute(doc, root);
    for (const [id, box] of boxes) {
      const node = doc.get(id) as
        | {
            size?: { width: number; height: number };
            layoutChild?: { absolute?: boolean };
          }
        | undefined;
      if (!node) continue;
      const round = (value: number) => Math.round(value * 100) / 100;
      const upright = isUpright(doc, id);
      if (node.size && (upright || hasLayout(doc, id))) {
        const width = round(box.width);
        const height = round(box.height);
        if (node.size.width !== width || node.size.height !== height) {
          tx.set(id, 'size', { width, height });
        }
      }
      // La raíz se queda donde está; los hijos absolutos, también.
      if (id === root || node.layoutChild?.absolute) continue;
      const transform = transformOf(doc.require(id));
      const bounds = upright ? undefined : boxInParent(doc, id);
      if (!transform) continue;
      const [a, b, c, d, e, f] = transform;
      // Un grupo o una capa girada se ubican por la caja que ocupan, no por su origen.
      const x = bounds ? e + box.x + (box.width - bounds.width) / 2 - bounds.x : box.x;
      const y = bounds ? f + box.y + (box.height - bounds.height) / 2 - bounds.y : box.y;
      if (round(e) !== round(x) || round(f) !== round(y)) {
        tx.set(id, 'transform', [a, b, c, d, round(x), round(y)]);
      }
    }
  }
}
