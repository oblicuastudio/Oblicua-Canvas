import {
  invert,
  type Matrix,
  multiply,
  type NodeId,
  type Rect,
  unionRects,
  type Vec2,
} from '@oblicua-canvas/core';
import type { PathCommand } from '@oblicua-canvas/vector';
import type { Canvas, CanvasKit, ClipOp, Paint } from 'canvaskit-wasm';
import {
  HANDLE_SIZE,
  LABEL_FONT_SIZE,
  type Overlay,
  type OverlayLabel,
  type OverlayLayoutGuide,
} from '../renderer';
import type { Scene } from '../scene/scene';
import type { RGBA, SceneChanges, SceneItem } from '../scene/types';
import type { TextEngine, TextLayout } from '../text/engine';
import { hasRadii, toSkColor, toSkMatrix, toSkRRect } from './convert';
import type { ImageLibrary } from './images';
import { buildResources, type ItemResources } from './resources';

/** Alto (en píxeles de pantalla) por debajo del cual el texto se dibuja como bloques. */
export const GREEK_PX = 5;

/**
 * Dibuja una página de la escena en un `Canvas` de Skia. Lo comparten el lienzo en
 * pantalla y la rasterización (snapshots, exportación): la caché de paths y pinturas
 * por nodo no depende de la superficie.
 */
export class SceneDrawer {
  private readonly ck: CanvasKit;
  private readonly scene: Scene;
  private readonly text: TextEngine | undefined;
  private readonly images: ImageLibrary | undefined;
  private readonly cache = new Map<NodeId, ItemResources>();
  private overlayPaint: Paint | undefined;
  private maskPaint: Paint | undefined;
  /**
   * Nivel de detalle: con esta escala, el texto que quedaría más chico que `GREEK_PX` se
   * dibuja como bloques (docs/arquitectura.md §4.5, paso 4).
   */
  private greekScale: number | undefined;
  /** Modo contornos (H35): color de la línea, o `undefined` para dibujar normal. */
  private outlineColor: RGBA | undefined;
  private outlinePaint: Paint | undefined;
  private outlineText: Paint | undefined;

  constructor(ck: CanvasKit, scene: Scene, text?: TextEngine, images?: ImageLibrary) {
    this.ck = ck;
    this.scene = scene;
    this.text = text;
    this.images = images;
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
  drawPage(
    canvas: Canvas,
    page: NodeId,
    matrix: Matrix,
    view: Rect,
    options: { greekScale?: number | undefined; outline?: RGBA | undefined } = {},
  ): number {
    this.greekScale = options.greekScale;
    this.setOutline(options.outline);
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
    this.drawChildren(canvas, entry.children, hits, marked);
    canvas.restore();
    return hits.size;
  }

  /**
   * Dibuja solo algunos nodos (con sus hijos), cada uno en su lugar de la página, sin lo que
   * tienen alrededor ni el recorte de sus contenedores: es lo que hace exportar una capa.
   */
  drawNodes(canvas: Canvas, ids: readonly NodeId[], matrix: Matrix): void {
    // Exportar dibuja siempre normal, aunque el editor esté en modo contornos.
    this.setOutline(undefined);
    for (const id of ids) {
      const item = this.scene.get(id);
      if (!item) continue;
      const all = new Set<NodeId>();
      const collect = (current: NodeId) => {
        all.add(current);
        for (const child of this.scene.get(current)?.children ?? []) collect(child);
      };
      collect(id);
      // La transformación del contenedor: la del nodo en la página sin la propia.
      const own = invert(item.transform);
      const parent = own ? multiply(item.worldTransform, own) : item.worldTransform;
      canvas.save();
      canvas.concat(toSkMatrix(multiply(matrix, parent)));
      this.drawItem(canvas, id, all, all);
      canvas.restore();
    }
  }

  /** Caja de lo que dibujan los nodos y sus hijos (con trazos), en la página. */
  nodesBounds(ids: readonly NodeId[]): Rect | undefined {
    const boxes: Rect[] = [];
    const collect = (current: NodeId) => {
      const item = this.scene.get(current);
      if (!item?.visible) return;
      if (item.bounds) boxes.push(item.bounds);
      for (const child of item.children) collect(child);
    };
    for (const id of ids) collect(id);
    return unionRects(boxes);
  }

  /** Ayudas de edición (selección, manijas, guías) con grosor fijo en pantalla. */
  drawOverlay(canvas: Canvas, overlay: Overlay, matrix: Matrix, pixelRatio: number): void {
    const ck = this.ck;
    this.overlayPaint ??= new ck.Paint();
    const paint = this.overlayPaint;
    paint.setAntiAlias(true);
    const px = Math.max(1, pixelRatio);
    const toScreen = (point: Vec2): [number, number] => [
      matrix[0] * point.x + matrix[2] * point.y + matrix[4],
      matrix[1] * point.x + matrix[3] * point.y + matrix[5],
    ];
    const stroke = (color: RGBA, width: number) => {
      paint.setStyle(ck.PaintStyle.Stroke);
      paint.setStrokeWidth(width);
      paint.setColor(toSkColor(ck, color));
    };
    const fill = (color: RGBA) => {
      paint.setStyle(ck.PaintStyle.Fill);
      paint.setColor(toSkColor(ck, color));
    };
    const polygon = (points: readonly Vec2[], closed: boolean) => {
      const flat: number[] = [];
      points.forEach((point, i) => {
        flat.push(i === 0 ? ck.MOVE_VERB : ck.LINE_VERB, ...toScreen(point));
      });
      if (closed) flat.push(ck.CLOSE_VERB);
      const path = ck.Path.MakeFromCmds(flat);
      if (!path) return;
      canvas.drawPath(path, paint);
      path.delete();
    };

    for (const guide of overlay.layoutGuides ?? []) {
      this.drawLayoutGuide(canvas, guide, matrix, px);
    }
    if (overlay.marquee) {
      const { x, y, width, height } = overlay.marquee;
      const corners = [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ];
      fill({ ...overlay.color, a: 0.12 });
      polygon(corners, true);
      stroke(overlay.color, px);
      polygon(corners, true);
    }
    if (overlay.pageGuides && overlay.pageGuides.length > 0) {
      stroke(overlay.pageGuideColor ?? overlay.color, px);
      for (const [from, to] of overlay.pageGuides) {
        // Una línea de un píxel se centra en el píxel: si no, queda partida en dos y tenue.
        const [x1, y1] = toScreen(from);
        const [x2, y2] = toScreen(to);
        const crisp = (value: number) => Math.floor(value) + 0.5;
        const vertical = Math.abs(x1 - x2) < 1e-6;
        const line = ck.Path.MakeFromCmds(
          vertical
            ? [ck.MOVE_VERB, crisp(x1), y1, ck.LINE_VERB, crisp(x2), y2]
            : [ck.MOVE_VERB, x1, crisp(y1), ck.LINE_VERB, x2, crisp(y2)],
        );
        if (!line) continue;
        canvas.drawPath(line, paint);
        line.delete();
      }
    }
    if (overlay.textSelection && overlay.textSelection.length > 0) {
      fill({ ...overlay.color, a: 0.3 });
      for (const rect of overlay.textSelection) polygon(rect, true);
    }
    if (overlay.composition && overlay.composition.length > 0) {
      stroke(overlay.color, px);
      for (const segment of overlay.composition) polygon(segment, false);
    }
    if (overlay.caret) {
      stroke(overlay.color, Math.max(1, 1.5 * px));
      polygon(overlay.caret, false);
    }

    if (overlay.hover) {
      stroke(overlay.color, 2 * px);
      polygon(overlay.hover, true);
    }
    stroke(overlay.color, px);
    for (const outline of overlay.selection) polygon(outline, true);
    if (overlay.frame) polygon(overlay.frame, true);

    if (overlay.guides && overlay.guides.length > 0) {
      const color = overlay.guideColor ?? overlay.color;
      stroke(color, px);
      const mark = 3 * px;
      for (const [from, to] of overlay.guides) {
        polygon([from, to], false);
        // Una cruz chica en cada extremo de la guía.
        for (const end of [from, to]) {
          const [sx, sy] = toScreen(end);
          for (const sign of [1, -1]) {
            const cross = ck.Path.MakeFromCmds([
              ck.MOVE_VERB,
              sx - mark,
              sy - mark * sign,
              ck.LINE_VERB,
              sx + mark,
              sy + mark * sign,
            ]);
            if (!cross) continue;
            canvas.drawPath(cross, paint);
            cross.delete();
          }
        }
      }
    }

    if (overlay.spacing) {
      const color = overlay.guideColor ?? overlay.color;
      fill({ ...color, a: 0.18 });
      for (const zone of overlay.spacing.zones) polygon(zone, true);
      // Un borde claro para que la manija se vea sobre cualquier color.
      paint.setStrokeCap(ck.StrokeCap.Round);
      for (const [tone, width] of [
        [{ r: 1, g: 1, b: 1, a: 1 }, 5],
        [color, 3],
      ] as const) {
        stroke(tone, width * px);
        for (const handle of overlay.spacing.handles) polygon(handle, false);
      }
      paint.setStrokeCap(ck.StrokeCap.Butt);
    }

    if (overlay.labels) {
      for (const label of overlay.labels) this.drawLabel(canvas, label, toScreen, pixelRatio);
    }

    if (overlay.measures && overlay.measures.length > 0) {
      const color = overlay.guideColor ?? overlay.color;
      for (const measure of overlay.measures) {
        stroke(color, px);
        polygon([measure.from, measure.to], false);
        this.drawLabel(
          canvas,
          {
            at: {
              x: (measure.from.x + measure.to.x) / 2,
              y: (measure.from.y + measure.to.y) / 2,
            },
            text: measure.text,
            color: { r: 1, g: 1, b: 1, a: 1 },
            background: color,
            anchor: 'center',
          },
          toScreen,
          pixelRatio,
        );
      }
    }

    if (overlay.vectorEdit) this.drawVectorEdit(canvas, overlay, toScreen, px);
    if (overlay.connectors) this.drawConnectors(canvas, overlay, toScreen, px);

    if (overlay.handles && overlay.handles.length > 0) {
      const half = (HANDLE_SIZE * px) / 2;
      for (const handle of overlay.handles) {
        const [sx, sy] = toScreen(handle);
        const rect = ck.LTRBRect(sx - half, sy - half, sx + half, sy + half);
        fill({ r: 1, g: 1, b: 1, a: 1 });
        canvas.drawRect(rect, paint);
        stroke(overlay.color, px);
        canvas.drawRect(rect, paint);
      }
    }
  }

  /** Una guía de un marco: todas sus bandas (o líneas) en un solo trazo. */
  private drawLayoutGuide(
    canvas: Canvas,
    guide: OverlayLayoutGuide,
    matrix: Matrix,
    px: number,
  ): void {
    const ck = this.ck;
    const paint = this.overlayPaint;
    if (!paint) return;
    const toScreen = multiply(matrix, guide.toPage);
    const at = (x: number, y: number): [number, number] => [
      toScreen[0] * x + toScreen[2] * y + toScreen[4],
      toScreen[1] * x + toScreen[3] * y + toScreen[5],
    ];
    const commands: number[] = [];
    const line = (from: [number, number], to: [number, number]) => {
      // Derecha y en píxeles enteros: si no, cada línea queda partida en dos y borrosa.
      const crisp = (value: number) => Math.floor(value) + 0.5;
      const [x1, y1] = from;
      const [x2, y2] = to;
      if (Math.abs(x1 - x2) < 1e-6) {
        commands.push(ck.MOVE_VERB, crisp(x1), y1, ck.LINE_VERB, crisp(x1), y2);
      } else if (Math.abs(y1 - y2) < 1e-6) {
        commands.push(ck.MOVE_VERB, x1, crisp(y1), ck.LINE_VERB, x2, crisp(y1));
      } else commands.push(ck.MOVE_VERB, x1, y1, ck.LINE_VERB, x2, y2);
    };
    for (const { x, y, width, height } of guide.rects) {
      commands.push(
        ck.MOVE_VERB,
        ...at(x, y),
        ck.LINE_VERB,
        ...at(x + width, y),
        ck.LINE_VERB,
        ...at(x + width, y + height),
        ck.LINE_VERB,
        ...at(x, y + height),
        ck.CLOSE_VERB,
      );
    }
    for (const x of guide.x) line(at(x, 0), at(x, guide.height));
    for (const y of guide.y) line(at(0, y), at(guide.width, y));
    if (commands.length === 0) return;
    const path = ck.Path.MakeFromCmds(commands);
    if (!path) return;
    paint.setColor(toSkColor(ck, guide.color));
    if (guide.rects.length > 0) paint.setStyle(ck.PaintStyle.Fill);
    else {
      paint.setStyle(ck.PaintStyle.Stroke);
      paint.setStrokeWidth(px);
    }
    canvas.drawPath(path, paint);
    path.delete();
  }

  /** Conectores: la línea resaltada, los anclajes (puntos blancos) y los extremos. */
  private drawConnectors(
    canvas: Canvas,
    overlay: Overlay,
    toScreen: (point: Vec2) => [number, number],
    px: number,
  ): void {
    const connectors = overlay.connectors;
    if (!connectors) return;
    const ck = this.ck;
    this.overlayPaint ??= new ck.Paint();
    const paint = this.overlayPaint;
    paint.setAntiAlias(true);
    const white = toSkColor(ck, { r: 1, g: 1, b: 1, a: 1 });
    const color = toSkColor(ck, overlay.color);
    paint.setStyle(ck.PaintStyle.Stroke);
    paint.setColor(color);
    paint.setStrokeWidth(2 * px);
    for (const line of connectors.paths) {
      if (line.length < 2) continue;
      const flat: number[] = [];
      for (const [index, point] of line.entries()) {
        flat.push(index === 0 ? ck.MOVE_VERB : ck.LINE_VERB, ...toScreen(point));
      }
      const path = ck.Path.MakeFromCmds(flat);
      if (!path) continue;
      canvas.drawPath(path, paint);
      path.delete();
    }
    const dot = (point: Vec2, radius: number, filled: boolean) => {
      const [x, y] = toScreen(point);
      paint.setStyle(ck.PaintStyle.Fill);
      paint.setColor(filled ? color : white);
      canvas.drawCircle(x, y, radius * px, paint);
      paint.setStyle(ck.PaintStyle.Stroke);
      paint.setColor(color);
      paint.setStrokeWidth(1.5 * px);
      canvas.drawCircle(x, y, radius * px, paint);
    };
    for (const anchor of connectors.anchors) dot(anchor, 4.5, false);
    if (connectors.active) dot(connectors.active, 6, true);
    for (const end of connectors.endpoints) dot(end, 5, false);
  }

  /** Pluma y edición de puntos: contorno, vista previa, manijas y puntos (estilo Figma). */
  private drawVectorEdit(
    canvas: Canvas,
    overlay: Overlay,
    toScreen: (point: Vec2) => [number, number],
    px: number,
  ): void {
    const edit = overlay.vectorEdit;
    if (!edit) return;
    const ck = this.ck;
    this.overlayPaint ??= new ck.Paint();
    const paint = this.overlayPaint;
    paint.setAntiAlias(true);
    const pathOf = (commands: readonly PathCommand[]) => {
      const flat: number[] = [];
      for (const command of commands) {
        if (command[0] === 'Z') flat.push(ck.CLOSE_VERB);
        else if (command[0] === 'C') {
          flat.push(
            ck.CUBIC_VERB,
            ...toScreen({ x: command[1], y: command[2] }),
            ...toScreen({ x: command[3], y: command[4] }),
            ...toScreen({ x: command[5], y: command[6] }),
          );
        } else {
          flat.push(
            command[0] === 'M' ? ck.MOVE_VERB : ck.LINE_VERB,
            ...toScreen({ x: command[1], y: command[2] }),
          );
        }
      }
      return ck.Path.MakeFromCmds(flat);
    };
    const strokeWith = (color: RGBA, width: number) => {
      paint.setStyle(ck.PaintStyle.Stroke);
      paint.setStrokeWidth(width);
      paint.setColor(toSkColor(ck, color));
    };
    const fillWith = (color: RGBA) => {
      paint.setStyle(ck.PaintStyle.Fill);
      paint.setColor(toSkColor(ck, color));
    };
    const draw = (commands: readonly PathCommand[]) => {
      const path = pathOf(commands);
      if (!path) return;
      canvas.drawPath(path, paint);
      path.delete();
    };
    strokeWith(overlay.color, px);
    draw(edit.outline);
    if (edit.preview) draw(edit.preview);
    const white = { r: 1, g: 1, b: 1, a: 1 };
    for (const handle of edit.handles) {
      strokeWith(overlay.color, px);
      draw([
        ['M', handle.from.x, handle.from.y],
        ['L', handle.to.x, handle.to.y],
      ]);
      const [hx, hy] = toScreen(handle.to);
      fillWith(white);
      canvas.drawCircle(hx, hy, 3 * px, paint);
      strokeWith(overlay.color, px);
      canvas.drawCircle(hx, hy, 3 * px, paint);
    }
    for (const vertex of edit.vertices) {
      const [vx, vy] = toScreen(vertex.point);
      fillWith(vertex.selected ? overlay.color : white);
      canvas.drawCircle(vx, vy, 3.5 * px, paint);
      strokeWith(overlay.color, px);
      canvas.drawCircle(vx, vy, 3.5 * px, paint);
    }
    if (edit.highlight) {
      const [hx, hy] = toScreen(edit.highlight);
      strokeWith(overlay.color, 2 * px);
      canvas.drawCircle(hx, hy, 6 * px, paint);
    }
  }

  /** Una etiqueta del overlay: el texto (y su fondo) a escala de la pantalla. */
  private drawLabel(
    canvas: Canvas,
    label: OverlayLabel,
    toScreen: (point: Vec2) => [number, number],
    pixelRatio: number,
  ): void {
    const text = this.text;
    if (!text) return;
    const ratio = Math.max(1, pixelRatio);
    const paragraph = text.label(
      label.text,
      { fontSize: LABEL_FONT_SIZE, color: label.color },
      label.maxWidth,
    );
    const width = Math.min(
      paragraph.getMaxIntrinsicWidth(),
      label.maxWidth ?? Number.POSITIVE_INFINITY,
    );
    const height = paragraph.getHeight();
    const [sx, sy] = toScreen(label.at);
    const padX = label.background ? 4 : 0;
    const padY = label.background ? 1 : 0;
    // La etiqueta se arma en píxeles CSS: se escala a la densidad de la pantalla.
    const x = label.anchor === 'center' ? sx / ratio - width / 2 : sx / ratio;
    const y = label.anchor === 'center' ? sy / ratio - height / 2 : sy / ratio - height - 4;
    canvas.save();
    canvas.scale(ratio, ratio);
    if (label.background) {
      this.overlayPaint ??= new this.ck.Paint();
      const paint = this.overlayPaint;
      paint.setStyle(this.ck.PaintStyle.Fill);
      paint.setColor(toSkColor(this.ck, label.background));
      canvas.drawRRect(
        this.ck.RRectXY(
          this.ck.XYWHRect(x - padX, y - padY, width + padX * 2, height + padY * 2),
          3,
          3,
        ),
        paint,
      );
    }
    canvas.drawParagraph(paragraph, x, y);
    canvas.restore();
  }

  dispose(): void {
    for (const resources of this.cache.values()) resources.dispose();
    this.cache.clear();
    this.overlayPaint?.delete();
    this.overlayPaint = undefined;
    this.maskPaint?.delete();
    this.maskPaint = undefined;
    this.outlinePaint?.delete();
    this.outlinePaint = undefined;
    this.outlineText?.delete();
    this.outlineText = undefined;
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
    if (this.outlineColor) {
      this.drawOutlineItem(canvas, item, hits, marked);
      return;
    }
    const own = hits.has(id);
    // Los hijos de una operación booleana no se dibujan: dan forma al resultado.
    const drawsChildren =
      item.type !== 'boolean' && item.children.some((child) => marked.has(child));
    if (!own && !drawsChildren) return;
    const resources = this.resourcesOf(item);

    canvas.save();
    canvas.concat(toSkMatrix(item.transform));
    // El desenfoque de fondo va antes de la capa del nodo: tiene que ver lo que hay detrás.
    if (own && resources.backgroundBlur) {
      canvas.save();
      this.clip(canvas, resources, this.ck.ClipOp.Intersect);
      canvas.saveLayer(undefined, null, resources.backgroundBlur);
      canvas.restore();
      canvas.restore();
    }
    if (resources.layer) canvas.saveLayer(resources.layer);

    if (own) {
      this.drawFills(canvas, resources);
      if (resources.innerShadows.length > 0) {
        canvas.save();
        this.clip(canvas, resources, this.ck.ClipOp.Intersect);
        for (const shadow of resources.innerShadows) canvas.drawPath(shadow.path, shadow.paint);
        canvas.restore();
      }
    }
    if (drawsChildren) {
      if (item.clipsContent) {
        canvas.save();
        this.clip(canvas, resources, this.ck.ClipOp.Intersect);
      }
      this.drawChildren(canvas, item.children, hits, marked);
      if (item.clipsContent) canvas.restore();
    }
    // Los trazos van arriba de todo, también de los hijos de un marco.
    if (own) this.drawStrokes(canvas, resources);

    if (resources.layer) canvas.restore();
    canvas.restore();
  }

  /**
   * Hijos de un contenedor en orden. Una máscara no se dibuja: recorta a todos los hermanos
   * que tiene encima (y una máscara más arriba recorta, además, a los suyos).
   */
  private drawChildren(
    canvas: Canvas,
    children: readonly NodeId[],
    hits: ReadonlySet<NodeId>,
    marked: ReadonlySet<NodeId>,
  ): void {
    if (this.outlineColor) {
      // En contornos no hay máscaras: se ve todo, también lo recortado.
      for (const child of children)
        if (marked.has(child)) this.drawItem(canvas, child, hits, marked);
      return;
    }
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as NodeId;
      const item = this.scene.get(child);
      if (item?.isMask && item.visible) {
        const rest = children.slice(i + 1);
        // Si la máscara no toca la vista, lo que recorta tampoco se ve.
        if (marked.has(child) && rest.some((id) => marked.has(id))) {
          this.drawMasked(canvas, item, rest, hits, marked);
        }
        return;
      }
      if (marked.has(child)) this.drawItem(canvas, child, hits, marked);
    }
  }

  private drawMasked(
    canvas: Canvas,
    mask: SceneItem,
    rest: readonly NodeId[],
    hits: ReadonlySet<NodeId>,
    marked: ReadonlySet<NodeId>,
  ): void {
    const ck = this.ck;
    const resources = this.resourcesOf(mask);
    // Máscara de forma: alcanza con recortar (y sale nítida a cualquier zoom).
    if (mask.maskType === 'vector' && mask.geometry && !mask.text) {
      canvas.save();
      canvas.concat(toSkMatrix(mask.transform));
      this.clip(canvas, resources, ck.ClipOp.Intersect);
      const back = invert(mask.transform);
      if (back) canvas.concat(toSkMatrix(back));
      this.drawChildren(canvas, rest, hits, marked);
      canvas.restore();
      return;
    }
    // Alfa o luminancia: el contenido en una capa, y la máscara encima con DstIn.
    canvas.saveLayer(undefined);
    this.drawChildren(canvas, rest, hits, marked);
    this.maskPaint ??= new ck.Paint();
    const paint = this.maskPaint;
    paint.setBlendMode(ck.BlendMode.DstIn);
    if (mask.maskType === 'luminance') {
      const luma = ck.ColorFilter.MakeLuma();
      paint.setColorFilter(luma);
      luma.delete();
    } else {
      paint.setColorFilter(null);
    }
    canvas.saveLayer(paint);
    const subtree = new Set<NodeId>();
    const collect = (id: NodeId) => {
      subtree.add(id);
      for (const child of this.scene.get(id)?.children ?? []) collect(child);
    };
    collect(mask.id);
    this.drawItem(canvas, mask.id, subtree, subtree);
    canvas.restore();
    canvas.restore();
  }

  /** Activa o apaga el modo contornos para lo que se dibuje a continuación. */
  private setOutline(color: RGBA | undefined): void {
    this.outlineColor = color;
    if (!color) return;
    const ck = this.ck;
    this.outlinePaint ??= new ck.Paint();
    const line = this.outlinePaint;
    line.setStyle(ck.PaintStyle.Stroke);
    // Grosor 0: una línea de un píxel de pantalla a cualquier zoom.
    line.setStrokeWidth(0);
    line.setAntiAlias(true);
    line.setColor(toSkColor(ck, color));
    // El texto se ve con su forma, pintado del color del contorno.
    this.outlineText ??= new ck.Paint();
    const tint = ck.ColorFilter.MakeBlend(toSkColor(ck, color), ck.BlendMode.SrcIn);
    this.outlineText.setColorFilter(tint);
    tint.delete();
  }

  /** Una capa en modo contornos: su forma como línea fina, sin rellenos, efectos ni recortes. */
  private drawOutlineItem(
    canvas: Canvas,
    item: SceneItem,
    hits: ReadonlySet<NodeId>,
    marked: ReadonlySet<NodeId>,
  ): void {
    const line = this.outlinePaint;
    if (!line) return;
    const resources = this.resourcesOf(item);
    canvas.save();
    canvas.concat(toSkMatrix(item.transform));
    const geometry = item.geometry;
    if (hits.has(item.id) && geometry) {
      if (item.text) {
        canvas.saveLayer(this.outlineText);
        for (const layout of resources.paragraphs) drawTextLayout(canvas, layout);
        canvas.restore();
      } else {
        switch (geometry.kind) {
          case 'rect':
            if (hasRadii(geometry)) canvas.drawRRect(toSkRRect(geometry), line);
            else canvas.drawRect(this.ck.XYWHRect(0, 0, geometry.width, geometry.height), line);
            break;
          case 'ellipse':
            canvas.drawOval(this.ck.XYWHRect(0, 0, geometry.width, geometry.height), line);
            break;
          case 'path': {
            const paths = resources.fillPaths.length > 0 ? resources.fillPaths : [];
            for (const path of paths) canvas.drawPath(path, line);
            if (paths.length === 0 && resources.outline) canvas.drawPath(resources.outline, line);
            break;
          }
        }
      }
    }
    // También los hijos de las booleanas y lo que recortan marcos y máscaras.
    for (const child of item.children) {
      if (marked.has(child)) this.drawItem(canvas, child, hits, marked);
    }
    canvas.restore();
  }

  private drawFills(canvas: Canvas, resources: ItemResources): void {
    const geometry = resources.item.geometry;
    if (!geometry) return;
    if (resources.item.text) {
      const text = resources.item.text;
      const scale = this.greekScale;
      const largest = Math.max(...text.spans.map((span) => span.style.fontSize));
      const first = resources.paragraphs[0];
      const paint = resources.fills[0];
      if (scale !== undefined && largest * scale < GREEK_PX && first && paint) {
        // Texto diminuto: una barra por línea, del ancho de la línea (como Figma).
        for (const block of first.blocks) {
          for (const line of block.paragraph.getLineMetrics()) {
            if (line.width <= 0) continue;
            const top = first.y + block.y + line.baseline - line.ascent * 0.75;
            canvas.drawRect(
              this.ck.XYWHRect(first.x + block.x + line.left, top, line.width, line.ascent * 0.7),
              paint,
            );
          }
        }
        return;
      }
      for (const layout of resources.paragraphs) {
        drawTextLayout(canvas, layout);
        for (const block of layout.blocks) this.text?.reportMissing(block.paragraph);
      }
      return;
    }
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
    const fresh = buildResources(this.ck, item, this.text, this.images);
    this.cache.set(item.id, fresh);
    return fresh;
  }

  private drop(id: NodeId): void {
    this.cache.get(id)?.dispose();
    this.cache.delete(id);
  }
}

/** Dibuja un texto armado: cada bloque en su lugar y las viñetas de las listas (ADR 0069). */
function drawTextLayout(canvas: Canvas, layout: TextLayout): void {
  for (const block of layout.blocks) {
    canvas.drawParagraph(block.paragraph, layout.x + block.x, layout.y + block.y);
    const marker = block.marker;
    if (marker) canvas.drawParagraph(marker.paragraph, layout.x + marker.x, layout.y + marker.y);
  }
}
