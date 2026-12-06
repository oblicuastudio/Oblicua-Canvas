import type { Matrix, NodeId, Rect } from '@oblik/core';
import type { Canvas, CanvasKit, ClipOp, Paint } from 'canvaskit-wasm';
import type { Overlay } from '../renderer';
import type { Scene } from '../scene/scene';
import type { SceneChanges, SceneItem } from '../scene/types';
import { hasRadii, toSkColor, toSkMatrix, toSkRRect } from './convert';
import { buildResources, type ItemResources } from './resources';

/**
 * Dibuja una página de la escena en un `Canvas` de Skia. Lo comparten el lienzo en
 * pantalla y la rasterización (snapshots, exportación): la caché de paths y pinturas
 * por nodo no depende de la superficie.
 */
export class SceneDrawer {
  private readonly ck: CanvasKit;
  private readonly scene: Scene;
  private readonly cache = new Map<NodeId, ItemResources>();
  private overlayPaint: Paint | undefined;

  constructor(ck: CanvasKit, scene: Scene) {
    this.ck = ck;
    this.scene = scene;
  }

  /** Libera lo que cambió o se borró; lo demás sigue en caché. */
  invalidate(changes: SceneChanges): void {
    for (const id of changes.removed) this.drop(id);
    for (const id of changes.updated) this.drop(id);
  }

  /**
   * Dibuja la página con `matrix` (de la página al lienzo). Solo recorre los subárboles
   * que tienen algo dentro de `view` (en coordenadas de la página). Devuelve cuántos nodos
   * tocaban la vista.
   */
  drawPage(canvas: Canvas, page: NodeId, matrix: Matrix, view: Rect): number {
    const entry = this.scene.page(page);
    if (!entry) return 0;
    const hits = new Set(this.scene.query(page, view));
    if (hits.size === 0) return 0;

    // Para respetar el orden de pintado se recorre el árbol, pero solo por las ramas que
    // llevan a algún nodo visible.
    const marked = new Set<NodeId>();
    for (const id of hits) {
      let current: NodeId | undefined = id;
      while (current !== undefined && current !== page && !marked.has(current)) {
        marked.add(current);
        current = this.scene.get(current)?.parent;
      }
    }

    canvas.save();
    canvas.concat(toSkMatrix(matrix));
    for (const child of entry.children) {
      if (marked.has(child)) this.drawItem(canvas, child, hits, marked);
    }
    canvas.restore();
    return hits.size;
  }

  /** Contornos de la selección con un grosor fijo de un píxel de pantalla. */
  drawOverlay(canvas: Canvas, overlay: Overlay, matrix: Matrix, pixelRatio: number): void {
    if (overlay.selection.length === 0) return;
    const ck = this.ck;
    this.overlayPaint ??= new ck.Paint();
    const paint = this.overlayPaint;
    paint.setAntiAlias(true);
    paint.setStyle(ck.PaintStyle.Stroke);
    paint.setStrokeWidth(Math.max(1, pixelRatio));
    paint.setColor(toSkColor(ck, overlay.color));
    for (const outline of overlay.selection) {
      const flat: number[] = [];
      outline.forEach((point, i) => {
        const x = matrix[0] * point.x + matrix[2] * point.y + matrix[4];
        const y = matrix[1] * point.x + matrix[3] * point.y + matrix[5];
        flat.push(i === 0 ? ck.MOVE_VERB : ck.LINE_VERB, x, y);
      });
      flat.push(ck.CLOSE_VERB);
      const path = ck.Path.MakeFromCmds(flat);
      if (!path) continue;
      canvas.drawPath(path, paint);
      path.delete();
    }
  }

  dispose(): void {
    for (const resources of this.cache.values()) resources.dispose();
    this.cache.clear();
    this.overlayPaint?.delete();
    this.overlayPaint = undefined;
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private drawItem(
    canvas: Canvas,
    id: NodeId,
    hits: ReadonlySet<NodeId>,
    marked: ReadonlySet<NodeId>,
  ): void {
    const item = this.scene.get(id);
    if (!item?.visible) return;
    const own = hits.has(id);
    const drawsChildren = item.children.some((child) => marked.has(child));
    if (!own && !drawsChildren) return;
    const resources = this.resourcesOf(item);

    canvas.save();
    canvas.concat(toSkMatrix(item.transform));
    if (resources.layer) canvas.saveLayer(resources.layer);

    if (own) this.drawFills(canvas, resources);
    if (drawsChildren) {
      if (item.clipsContent) {
        canvas.save();
        this.clip(canvas, resources, this.ck.ClipOp.Intersect);
      }
      for (const child of item.children) {
        if (marked.has(child)) this.drawItem(canvas, child, hits, marked);
      }
      if (item.clipsContent) canvas.restore();
    }
    // Los trazos van arriba de todo, también de los hijos de un marco.
    if (own) this.drawStrokes(canvas, resources);

    if (resources.layer) canvas.restore();
    canvas.restore();
  }

  private drawFills(canvas: Canvas, resources: ItemResources): void {
    const geometry = resources.item.geometry;
    if (!geometry) return;
    for (const paint of resources.fills) {
      switch (geometry.kind) {
        case 'rect':
          if (hasRadii(geometry)) canvas.drawRRect(toSkRRect(geometry), paint);
          else canvas.drawRect(this.ck.XYWHRect(0, 0, geometry.width, geometry.height), paint);
          break;
        case 'ellipse':
          canvas.drawOval(this.ck.XYWHRect(0, 0, geometry.width, geometry.height), paint);
          break;
        case 'path':
          for (const path of resources.fillPaths) canvas.drawPath(path, paint);
          break;
      }
    }
  }

  private drawStrokes(canvas: Canvas, resources: ItemResources): void {
    const { geometry, stroke } = resources.item;
    if (!geometry || !stroke || resources.strokes.length === 0) return;
    const clipped = stroke.align !== 'center';
    if (clipped) {
      canvas.save();
      this.clip(
        canvas,
        resources,
        stroke.align === 'inside' ? this.ck.ClipOp.Intersect : this.ck.ClipOp.Difference,
      );
    }
    for (const paint of resources.strokes) {
      switch (geometry.kind) {
        case 'rect':
          canvas.drawRRect(toSkRRect(geometry), paint);
          break;
        case 'ellipse':
          canvas.drawOval(this.ck.XYWHRect(0, 0, geometry.width, geometry.height), paint);
          break;
        case 'path':
          if (resources.outline) canvas.drawPath(resources.outline, paint);
          break;
      }
    }
    if (clipped) canvas.restore();
  }

  /** Recorta con la forma del nodo. */
  private clip(canvas: Canvas, resources: ItemResources, op: ClipOp): void {
    const geometry = resources.item.geometry;
    if (!geometry) return;
    switch (geometry.kind) {
      case 'rect':
        canvas.clipRRect(toSkRRect(geometry), op, true);
        break;
      case 'ellipse':
      case 'path':
        if (resources.clip) canvas.clipPath(resources.clip, op, true);
        else if (op === this.ck.ClipOp.Intersect) {
          // Sin área no queda nada adentro.
          canvas.clipRect(this.ck.XYWHRect(0, 0, 0, 0), op, false);
        }
        break;
    }
  }

  private resourcesOf(item: SceneItem): ItemResources {
    const cached = this.cache.get(item.id);
    if (cached?.item === item) return cached;
    cached?.dispose();
    const fresh = buildResources(this.ck, item);
    this.cache.set(item.id, fresh);
    return fresh;
  }

  private drop(id: NodeId): void {
    this.cache.get(id)?.dispose();
    this.cache.delete(id);
  }
}
