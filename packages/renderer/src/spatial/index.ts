import type { NodeId, Rect, Vec2 } from '@oblicua-canvas/core';
import RBush from 'rbush';

interface Entry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  id: NodeId;
}

/** Con más cambios que esta fracción de las entradas, conviene reconstruir el árbol entero. */
const REBUILD_RATIO = 0.25;

/**
 * Índice espacial de una página (R-tree con `rbush`): encuentra rápido los nodos cuya caja
 * toca un rectángulo o un punto. Lo usan el descarte por vista y, desde H4, el hit-testing.
 */
export class SpatialIndex {
  private readonly tree = new RBush<Entry>();
  private readonly entries = new Map<NodeId, Entry>();

  get size(): number {
    return this.entries.size;
  }

  has(id: NodeId): boolean {
    return this.entries.has(id);
  }

  /** Carga muchas cajas de una vez (mucho más rápido que agregarlas de a una). */
  load(boxes: Iterable<readonly [NodeId, Rect]>): void {
    const fresh: Entry[] = [];
    for (const [id, rect] of boxes) {
      const entry = toEntry(id, rect);
      if (this.entries.has(id)) this.delete(id);
      this.entries.set(id, entry);
      fresh.push(entry);
    }
    this.tree.load(fresh);
  }

  /** Agrega, mueve o (con `undefined`) quita la caja de un nodo. */
  set(id: NodeId, rect: Rect | undefined): void {
    this.delete(id);
    if (!rect) return;
    const entry = toEntry(id, rect);
    this.entries.set(id, entry);
    this.tree.insert(entry);
  }

  delete(id: NodeId): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.tree.remove(entry);
    this.entries.delete(id);
  }

  /**
   * Aplica muchos cambios. Si son muchos respecto del tamaño del índice, reconstruye el
   * árbol con carga masiva en lugar de insertar de a uno.
   */
  update(changes: Iterable<readonly [NodeId, Rect | undefined]>): void {
    const list = [...changes];
    if (list.length < Math.max(64, this.entries.size * REBUILD_RATIO)) {
      for (const [id, rect] of list) this.set(id, rect);
      return;
    }
    for (const [id, rect] of list) {
      if (rect) this.entries.set(id, toEntry(id, rect));
      else this.entries.delete(id);
    }
    this.tree.clear();
    this.tree.load([...this.entries.values()]);
  }

  clear(): void {
    this.tree.clear();
    this.entries.clear();
  }

  /** Nodos cuya caja toca el rectángulo (incluido el borde). Sin orden definido. */
  search(rect: Rect): NodeId[] {
    return this.tree.search(toBox(rect)).map((entry) => entry.id);
  }

  /** Nodos cuya caja contiene el punto, con una tolerancia opcional. */
  searchPoint(point: Vec2, tolerance = 0): NodeId[] {
    return this.search({
      x: point.x - tolerance,
      y: point.y - tolerance,
      width: tolerance * 2,
      height: tolerance * 2,
    });
  }

  /** Caja que envuelve todas las entradas, o `undefined` si el índice está vacío. */
  bounds(): Rect | undefined {
    if (this.entries.size === 0) return undefined;
    const root = this.tree.toJSON() as { minX: number; minY: number; maxX: number; maxY: number };
    return {
      x: root.minX,
      y: root.minY,
      width: root.maxX - root.minX,
      height: root.maxY - root.minY,
    };
  }

  /** Caja guardada para un nodo. */
  get(id: NodeId): Rect | undefined {
    const entry = this.entries.get(id);
    return entry
      ? {
          x: entry.minX,
          y: entry.minY,
          width: entry.maxX - entry.minX,
          height: entry.maxY - entry.minY,
        }
      : undefined;
  }
}

function toBox(rect: Rect) {
  return { minX: rect.x, minY: rect.y, maxX: rect.x + rect.width, maxY: rect.y + rect.height };
}

function toEntry(id: NodeId, rect: Rect): Entry {
  return { ...toBox(rect), id };
}
