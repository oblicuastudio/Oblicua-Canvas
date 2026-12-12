import {
  type DocumentStore,
  type NodeId,
  type Patch,
  type Rect,
  unionRects,
} from '@oblicua-canvas/core';
import type { PathBoolean } from '@oblicua-canvas/vector';
import { SpatialIndex } from '../spatial/index';
import type { TextLayouter } from '../text/engine';
import { buildItem } from './build';
import type { SceneChanges, SceneItem, ScenePage, ScenePaint } from './types';

/**
 * Escena derivada del documento: un `SceneItem` por nodo de escena, las páginas y un índice
 * espacial por página. Se arma una vez y después se actualiza solo con lo que tocan los
 * parches de cada cambio (el documento sigue siendo la única verdad).
 */
export interface SceneOptions {
  /** Para saber cuánto ocupa cada texto (puede salirse de su caja). Sin él, su caja. */
  text?: TextLayouter | undefined;
  /**
   * Operaciones booleanas (PathOps), para la forma de los nodos booleanos. Sin ellas se
   * aproximan con la unión de sus hijos.
   */
  pathOps?: PathBoolean | undefined;
}

export class Scene {
  private readonly text: TextLayouter | undefined;
  private readonly pathOps: PathBoolean | undefined;
  private readonly items = new Map<NodeId, SceneItem>();
  private readonly pageEntries = new Map<NodeId, ScenePage>();
  private readonly indexes = new Map<NodeId, SpatialIndex>();
  private pageOrder: NodeId[] = [];

  private constructor(options: SceneOptions) {
    this.text = options.text;
    this.pathOps = options.pathOps;
  }

  static fromDocument(doc: DocumentStore, options: SceneOptions = {}): Scene {
    const scene = new Scene(options);
    scene.pageOrder = [...doc.pages()];
    for (const page of scene.pageOrder) {
      scene.pageEntries.set(page, pageOf(doc, page));
      const boxes: [NodeId, Rect][] = [];
      for (const id of doc.descendants(page)) {
        const item = buildItem(doc, id, page, scene.text, scene.pathOps);
        scene.items.set(id, item);
        if (item.bounds) boxes.push([id, item.bounds]);
      }
      scene.indexOf(page).load(boxes);
    }
    return scene;
  }

  // ── Lectura ──────────────────────────────────────────────────────────────────

  get size(): number {
    return this.items.size;
  }

  ids(): IterableIterator<NodeId> {
    return this.items.keys();
  }

  get(id: NodeId): SceneItem | undefined {
    return this.items.get(id);
  }

  page(id: NodeId): ScenePage | undefined {
    return this.pageEntries.get(id);
  }

  pages(): readonly NodeId[] {
    return this.pageOrder;
  }

  /** Nodos de la página cuya caja visual toca el rectángulo (en coordenadas de la página). */
  query(page: NodeId, rect: Rect): NodeId[] {
    return this.indexes.get(page)?.search(rect) ?? [];
  }

  /** Caja de todo lo que dibuja la página, o `undefined` si está vacía. */
  contentBounds(page: NodeId): Rect | undefined {
    return this.indexes.get(page)?.bounds();
  }

  /**
   * Caja de lo que se ve en la página: lo que un marco recorta (`clipsContent`) no cuenta, y
   * lo oculto tampoco. Es la que usa "Ver todo" (como en Figma) y la miniatura.
   */
  visibleBounds(page: NodeId): Rect | undefined {
    const entry = this.pageEntries.get(page);
    if (!entry) return undefined;
    const of = (id: NodeId): Rect | undefined => {
      const item = this.items.get(id);
      if (!item?.visible) return undefined;
      let children = unionRects(item.children.map(of).filter((rect) => rect !== undefined));
      if (children && item.clipsContent) {
        children = item.bounds ? intersectRects(children, item.bounds) : undefined;
      }
      return unionRects([item.bounds, children].filter((rect) => rect !== undefined));
    };
    return unionRects(entry.children.map(of).filter((rect) => rect !== undefined));
  }

  // ── Cambios ──────────────────────────────────────────────────────────────────

  /**
   * Actualiza la escena con los parches de un cambio, que ya están aplicados en `doc`.
   * Reconstruye los nodos tocados (y los subárboles cuya posición cambió), quita lo borrado
   * y rehace las páginas afectadas.
   */
  apply(doc: DocumentStore, patches: readonly Patch[]): SceneChanges {
    const rebuild = new Set<NodeId>();
    const subtrees = new Set<NodeId>();
    const deleted = new Set<NodeId>();
    const dirtyPages = new Set<NodeId>();
    let pageListChanged = false;

    const touchContainer = (id: NodeId | undefined) => {
      if (id === undefined) return;
      if (id === doc.rootId) pageListChanged = true;
      else if (this.pageEntries.has(id) || doc.parentOf(id) === doc.rootId) dirtyPages.add(id);
      else rebuild.add(id);
    };

    for (const patch of patches) {
      switch (patch.op) {
        case 'create':
          touchContainer(patch.parent);
          if (patch.parent === doc.rootId) dirtyPages.add(patch.node.id);
          else rebuild.add(patch.node.id);
          break;
        case 'delete':
          deleted.add(patch.id);
          touchContainer(this.items.get(patch.id)?.parent);
          if (this.pageEntries.has(patch.id)) pageListChanged = true;
          break;
        case 'set':
          if (this.pageEntries.has(patch.id) || doc.parentOf(patch.id) === doc.rootId) {
            dirtyPages.add(patch.id);
          } else if (patch.id !== doc.rootId) {
            rebuild.add(patch.id);
            if (patch.key === 'transform') subtrees.add(patch.id);
          }
          break;
        case 'move':
          if (patch.parent === doc.rootId || this.pageEntries.has(patch.id)) {
            pageListChanged = true;
            break;
          }
          touchContainer(this.items.get(patch.id)?.parent);
          touchContainer(patch.parent);
          rebuild.add(patch.id);
          subtrees.add(patch.id);
          break;
      }
    }

    const updated = new Set<NodeId>();
    const removed = new Set<NodeId>();

    // 1. Lo borrado (y lo que quedó colgando de ello) sale de la escena.
    for (const id of deleted) {
      if (this.pageEntries.has(id) && !doc.has(id)) this.removePage(id, doc, removed);
      else this.prune(id, doc, removed);
    }

    // 2. Si cambió la posición de un nodo, cambian las cajas de todo su subárbol.
    for (const id of subtrees) {
      if (doc.has(id)) for (const descendant of doc.descendants(id)) rebuild.add(descendant);
    }

    // 2b. Una operación booleana depende de la forma de todos sus descendientes.
    for (const id of [...rebuild]) {
      for (
        let current = doc.has(id) ? doc.parentOf(id) : undefined;
        current !== undefined;
        current = doc.parentOf(current)
      ) {
        if (doc.typeOf(current) === 'boolean') rebuild.add(current);
      }
    }

    // 3. Reconstruir lo tocado.
    const indexChanges = new Map<NodeId, [NodeId, Rect | undefined][]>();
    const queue = (page: NodeId, id: NodeId, rect: Rect | undefined) => {
      const list = indexChanges.get(page) ?? [];
      list.push([id, rect]);
      indexChanges.set(page, list);
    };
    for (const id of rebuild) {
      const page = doc.has(id) ? doc.pageOf(id) : undefined;
      const previous = this.items.get(id);
      if (page === undefined || page === id) {
        if (previous) this.removeItem(previous, removed);
        continue;
      }
      const item = buildItem(doc, id, page, this.text, this.pathOps);
      this.items.set(id, item);
      updated.add(id);
      removed.delete(id);
      if (previous && previous.page !== page) this.indexes.get(previous.page)?.delete(id);
      queue(page, id, item.bounds);
    }
    for (const [page, changes] of indexChanges) this.indexOf(page).update(changes);

    // 4. Páginas.
    if (pageListChanged) {
      for (const id of doc.pages()) if (!this.pageEntries.has(id)) dirtyPages.add(id);
      for (const id of [...this.pageEntries.keys()]) {
        if (!doc.has(id) || doc.parentOf(id) !== doc.rootId) this.removePage(id, doc, removed);
      }
      this.pageOrder = [...doc.pages()];
    }
    for (const id of dirtyPages) {
      if (doc.has(id) && doc.parentOf(id) === doc.rootId) this.pageEntries.set(id, pageOf(doc, id));
    }

    return { updated, removed, pages: pageListChanged || dirtyPages.size > 0 };
  }

  /**
   * Rehace todos los textos (cambiaron las fuentes: lo que ocupan y cómo se dibujan). El
   * documento no cambia: los tamaños guardados se respetan.
   */
  refreshText(doc: DocumentStore): SceneChanges {
    const updated = new Set<NodeId>();
    const indexChanges = new Map<NodeId, [NodeId, Rect | undefined][]>();
    for (const [id, previous] of this.items) {
      if (previous.type !== 'text' || !doc.has(id)) continue;
      const item = buildItem(doc, id, previous.page, this.text, this.pathOps);
      this.items.set(id, item);
      updated.add(id);
      const list = indexChanges.get(item.page) ?? [];
      list.push([id, item.bounds]);
      indexChanges.set(item.page, list);
    }
    for (const [page, changes] of indexChanges) this.indexOf(page).update(changes);
    return { updated, removed: new Set(), pages: false };
  }

  /**
   * Rehace los nodos que pintan con alguna de estas imágenes (por ejemplo, cuando terminan de
   * cargarse): sus recursos de Skia se arman de nuevo con la imagen.
   */
  refreshImages(doc: DocumentStore, assets: ReadonlySet<string>): SceneChanges {
    const updated = new Set<NodeId>();
    const uses = (paints: readonly ScenePaint[] | undefined) =>
      paints?.some((paint) => paint.kind === 'image' && assets.has(paint.asset)) ?? false;
    for (const [id, previous] of this.items) {
      const touched =
        uses(previous.fills) ||
        uses(previous.stroke?.paints) ||
        (previous.text?.spans.some((span) => uses(span.fills)) ?? false);
      if (!touched || !doc.has(id)) continue;
      this.items.set(id, buildItem(doc, id, previous.page, this.text, this.pathOps));
      updated.add(id);
    }
    return { updated, removed: new Set(), pages: false };
  }

  /** Claves de todas las imágenes que usa la escena. */
  imageAssets(): Set<string> {
    const keys = new Set<string>();
    const add = (paints: readonly ScenePaint[] | undefined) => {
      for (const paint of paints ?? []) if (paint.kind === 'image') keys.add(paint.asset);
    };
    for (const item of this.items.values()) {
      add(item.fills);
      add(item.stroke?.paints);
      for (const span of item.text?.spans ?? []) add(span.fills);
    }
    return keys;
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private indexOf(page: NodeId): SpatialIndex {
    let index = this.indexes.get(page);
    if (!index) {
      index = new SpatialIndex();
      this.indexes.set(page, index);
    }
    return index;
  }

  /**
   * Quita de la escena el nodo (si ya no existe) y los descendientes que ya no existen.
   * Un descendiente que sigue en el documento fue movido a otro lugar: lo rehace su parche.
   */
  private prune(id: NodeId, doc: DocumentStore, removed: Set<NodeId>): void {
    const item = this.items.get(id);
    if (!item) return;
    for (const child of item.children) {
      if (!doc.has(child)) this.prune(child, doc, removed);
    }
    if (!doc.has(id)) this.removeItem(item, removed);
  }

  private removeItem(item: SceneItem, removed: Set<NodeId>): void {
    this.items.delete(item.id);
    this.indexes.get(item.page)?.delete(item.id);
    removed.add(item.id);
  }

  private removePage(id: NodeId, doc: DocumentStore, removed: Set<NodeId>): void {
    const page = this.pageEntries.get(id);
    if (!page) return;
    for (const child of page.children) {
      if (!doc.has(child)) this.prune(child, doc, removed);
    }
    this.pageEntries.delete(id);
    this.indexes.delete(id);
  }
}

function pageOf(doc: DocumentStore, id: NodeId): ScenePage {
  const node = doc.require(id);
  const background = node.type === 'page' ? node.background : { r: 1, g: 1, b: 1, a: 1 };
  return {
    id,
    background: { r: background.r, g: background.g, b: background.b, a: background.a },
    children: [...doc.childrenOf(id)],
  };
}

/** Lo que tienen en común dos rectángulos, o `undefined` si no se tocan. */
function intersectRects(a: Rect, b: Rect): Rect | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return undefined;
  return { x, y, width: right - x, height: bottom - y };
}
