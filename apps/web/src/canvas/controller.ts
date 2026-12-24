import {
  guideShapes,
  guideSnapLines,
  type NodeId,
  type Patch,
  type Rect,
  rectsIntersect,
  type Session,
  type Vec2,
} from '@oblicua-canvas/core';
// El PDF (pdf-lib y fontkit) se carga recién al exportar en PDF: no entra en la carga inicial.
import { exportFileName } from '@oblicua-canvas/export/names';
import { exportPng } from '@oblicua-canvas/export/png';
import { exportSvg, subtreeBounds } from '@oblicua-canvas/export/svg';
import {
  type ExportSetting,
  isFrameLike,
  type LayoutGuide,
  type Size,
} from '@oblicua-canvas/format';
import type {
  CanvasKitRenderer,
  FrameStats,
  OverlayLabel,
  OverlayLayoutGuide,
  RGBA,
  Scene,
} from '@oblicua-canvas/renderer';
import {
  type Camera,
  centerOn,
  DEFAULT_CAMERA,
  fitRect,
  pageToScreen,
  panBy,
  screenToPage,
  type Viewport,
  visibleRect,
  zoomAt,
  zoomBy,
  zoomStep,
} from '@oblicua-canvas/renderer/camera';
import { useContextMenu } from '../context-menu/store';
import { assetStore, toBase64 } from '../images/assets';
import { Interaction, type PointerInfo } from '../interaction/interaction';
import { PenTool } from '../interaction/pen';
import { VectorEditor } from '../interaction/vector-edit';
import { isWhiteboardPage, WHITEBOARD_CANVAS } from '../modes';
import type { CreatableKind } from '../nodes';
import { nextName } from '../nodes';
import { usePanelStore } from '../panels/panel-store';
import { shouldIgnoreShortcut } from '../shortcuts';
import { TextEditor } from '../text/editor';
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WEIGHTS,
  MARKER_COLORS,
  MARKER_WEIGHTS,
  type ToolId,
  useToolStore,
} from '../tools';
import { versionAuthor } from '../versions/actions';
import { throwReaction } from '../whiteboard/reactions';
import { castVote, votingOpen } from '../whiteboard/session-tools';
import type { RenderEngine } from './engine';
import { startsPan, wheelAction, type ZoomAction } from './navigation';
import { useViewStore } from './view-store';

export interface CanvasControllerOptions {
  tool: () => ToolId;
  setTool: (tool: ToolId) => void;
  /** Nombre visible de un tipo de nodo nuevo ("Rectángulo") y texto inicial de los textos. */
  label: (kind: CreatableKind | 'vector') => string;
  defaultText: () => string;
  onZoom: (zoom: number) => void;
  onFrame?: (stats: FrameStats) => void;
  selectionColor: RGBA;
  guideColor: RGBA;
  /** Color de las guías de la página (las de las reglas). */
  pageGuideColor: RGBA;
  /** Reglas visibles: ocupan `RULER_SIZE` píxeles arriba y a la izquierda. */
  rulers: () => boolean;
  /** La cámara o el tamaño de la vista cambiaron (las reglas se redibujan). */
  onView?: (camera: Camera, viewport: Viewport) => void;
  /** Nombre accesible del campo de edición de un texto ("Editar el texto «Título»"). */
  textAriaLabel: (name: string) => string;
}

/** Tiempo y distancia para contar clics seguidos (doble y triple clic al editar texto). */
const MULTI_CLICK_MS = 500;
const MULTI_CLICK_PX = 4;

/** Una cuadrícula más apretada que esto (en píxeles de pantalla) sería una mancha. */
const MIN_GRID_PX = 4;

interface GuidedFrame {
  readonly id: NodeId;
  readonly size: Size;
  readonly guides: readonly LayoutGuide[];
}

/** Nombres de los marcos sobre el lienzo: gris, y con el acento si están elegidos. */
const TITLE_COLOR: RGBA = { r: 0.62, g: 0.6, b: 0.67, a: 1 };
/** Nombres de los marcos sobre el lienzo claro de la Pizarra. */
const TITLE_COLOR_LIGHT: RGBA = { r: 0.36, g: 0.34, b: 0.42, a: 1 };
/** Alto de la zona del nombre de un marco que se puede tocar, en píxeles CSS. */
const TITLE_HEIGHT = 18;
/** Etiqueta del nombre de una sección. */
const SECTION_TITLE_COLOR: RGBA = { r: 0.86, g: 0.85, b: 0.9, a: 1 };
const SECTION_TITLE_BACKGROUND: RGBA = { r: 0.24, g: 0.23, b: 0.28, a: 1 };

interface FrameTitle {
  id: NodeId;
  at: Vec2;
  text: string;
  maxWidth: number;
  section: boolean;
}

/** "24" o "12,5": distancias de las guías, como mucho con un decimal. */
function formatDistance(distance: number): string {
  const rounded = Math.round(distance * 10) / 10;
  return new Intl.NumberFormat(document.documentElement.lang || undefined, {
    maximumFractionDigits: 1,
  }).format(rounded);
}

/** Ancho de las reglas, en píxeles CSS. */
export const RULER_SIZE = 20;

/** Zoom máximo al ajustar a la selección (un ícono chico se puede ver grande). */
const FIT_SELECTION_MAX_ZOOM = 8;

/**
 * Conecta una sesión con el render y con la interacción: mantiene la escena al día con los
 * cambios, la cámara de cada página (estado de la interfaz, no del documento), las ayudas
 * de edición (selección, manijas, guías), el tamaño y la densidad del lienzo, y traduce
 * la rueda y el puntero en navegación o en herramientas.
 */
export class CanvasController {
  readonly scene: Scene;
  readonly interaction: Interaction;
  readonly editor: TextEditor;
  readonly pen: PenTool;
  readonly vectorEdit: VectorEditor;
  private readonly renderer: CanvasKitRenderer;
  private readonly session: Session;
  private readonly engine: RenderEngine;
  private readonly container: HTMLElement;
  private readonly options: CanvasControllerOptions;
  private readonly cameras = new Map<NodeId, Camera>();
  private readonly cleanups: (() => void)[] = [];

  private page: NodeId;
  private camera: Camera = DEFAULT_CAMERA;
  private viewport: Viewport = { width: 0, height: 0 };
  /** Páginas cuya cámara se eligió antes de conocer el tamaño de la vista. */
  private readonly provisional = new Set<NodeId>();
  private spaceHeld = false;
  private pan: { pointerId: number; x: number; y: number } | undefined;
  /** Puntero que está usando una herramienta (botón principal apretado). */
  private toolPointer: number | undefined;
  /** Puntero que está eligiendo texto dentro del texto que se edita. */
  private textPointer: number | undefined;
  /** Punteros de la edición de puntos y de la pluma. */
  private vectorPointer: number | undefined;
  private penPointer: number | undefined;
  private lastClick: { time: number; x: number; y: number; count: number } | undefined;
  private disposed = false;

  /**
   * Crea su propio `<canvas>` dentro de `container` (y lo quita al terminar): así cada
   * controlador tiene un contexto WebGL nuevo, también cuando React monta dos veces.
   */
  constructor(
    engine: RenderEngine,
    session: Session,
    container: HTMLElement,
    options: CanvasControllerOptions,
  ) {
    this.engine = engine;
    this.session = session;
    this.container = container;
    this.options = options;
    this.scene = engine.module.Scene.fromDocument(session.doc, {
      text: engine.text,
      pathOps: engine.pathOps,
    });
    this.renderer = new engine.module.CanvasKitRenderer(engine.ck, this.scene, {
      text: engine.text,
      images: engine.images.library,
      ...(options.onFrame ? { onFrame: options.onFrame } : {}),
    });
    // La sesión mide los textos automáticos con el mismo motor que los dibuja.
    session.setTextMeasurer(engine.text);
    // Y acomoda los marcos con auto-layout con el motor de Taffy (si cargó).
    session.setLayoutEngine(engine.layout);
    this.interaction = new Interaction({
      session,
      scene: this.scene,
      zoom: () => this.camera.zoom,
      view: () => visibleRect(this.camera, this.viewport),
      tool: options.tool,
      setTool: options.setTool,
      label: options.label,
      defaultText: options.defaultText,
      changed: () => this.updateOverlay(),
      overRuler: (point) => {
        if (!options.rulers()) return false;
        const screen = pageToScreen(this.camera, point);
        return screen.x < RULER_SIZE || screen.y < RULER_SIZE;
      },
      titleAt: (point) => this.titleAt(point),
      authorName: () => versionAuthor(),
      shapeKind: () => useToolStore.getState().shapeKind,
      drawSettings: () => {
        const tools = useToolStore.getState();
        const highlighter = tools.drawMode === 'highlighter';
        const colors = highlighter ? HIGHLIGHTER_COLORS : MARKER_COLORS;
        const weights = highlighter ? HIGHLIGHTER_WEIGHTS : MARKER_WEIGHTS;
        const color = colors[highlighter ? tools.highlighterColor : tools.markerColor];
        return {
          mode: tools.drawMode,
          color: { ...(color ?? colors[0]) },
          weight: weights[tools.markerWeight] ?? weights[1],
        };
      },
      stamp: () => useToolStore.getState().stamp,
      react: (stamp, point) => throwReaction(stamp, point, session.currentPage),
      votingOpen: () => votingOpen(),
      vote: (id, remove) => castVote(id, remove),
      editText: (id, placement) => {
        // Los clics que llevaron hasta acá no cuentan como doble clic adentro.
        this.lastClick = undefined;
        this.editor.begin(id, placement);
      },
      textEditing: () => this.editor.active,
      guideLines: (point, exclude) => this.guideLinesAt(point, exclude),
      editSpacing: (field) => usePanelStore.getState().setSpacing(field),
      editVector: (id) => {
        this.lastClick = undefined;
        this.vectorEdit.begin(id);
      },
      vectorEditing: () => this.vectorEdit.active,
    });
    this.pen = new PenTool({
      session,
      zoom: () => this.camera.zoom,
      snap: (point) => this.interaction.snapFree(point),
      containerAt: (point) => this.interaction.containerAt(point),
      newName: () => nextName(session, 'vector', options.label('vector')),
      setTool: (tool) => options.setTool(tool),
      changed: () => this.updateOverlay(),
    });
    this.vectorEdit = new VectorEditor({
      session,
      zoom: () => this.camera.zoom,
      changed: () => this.updateOverlay(),
    });
    this.editor = new TextEditor({
      session,
      scene: this.scene,
      engine,
      container,
      toScreen: (point) => pageToScreen(this.camera, point),
      ariaLabel: options.textAriaLabel,
      changed: () => this.updateOverlay(),
    });
    this.cleanups.push(() => this.editor.dispose());
    const canvas = document.createElement('canvas');
    canvas.className = 'canvas__surface';
    canvas.setAttribute('aria-hidden', 'true');
    container.prepend(canvas);
    this.cleanups.push(() => canvas.remove());
    this.renderer.attach(canvas);
    this.page = session.currentPage;
    this.renderer.setPage(this.page);
    this.applyCamera(this.initialCamera(this.page));
    // Contornos, vista previa y grilla de píxeles (H35): cómo se ve, no qué hay.
    // El modo Pizarra (página con `mode: whiteboard`) pone el lienzo claro con puntos.
    this.cleanups.push(
      useViewStore.subscribe((state, previous) => {
        this.refreshView();
        if (state.layoutGuides !== previous.layoutGuides) this.updateOverlay();
      }),
    );
    this.refreshView();

    // Las fuentes que usa el documento se cargan en segundo plano; al llegar, los textos se
    // vuelven a dibujar (sin volver a medirlos: el tamaño guardado se respeta).
    // Cuando llegaron, se reacomoda el documento una vez: textos automáticos y auto-layout
    // pueden haber quedado viejos en lo guardado. Los de una fuente que falta no se miden.
    void engine.fonts
      .ensureDocument(session.doc)
      .catch(() => undefined)
      .then(() => {
        if (this.disposed) return;
        try {
          session.reflow({ measureText: (node) => !engine.fonts.isMissing(node.style.fontFamily) });
        } catch (error) {
          console.error('Oblicua Canvas: no se pudo reacomodar el documento', error);
        }
      });
    let refresh = false;
    this.cleanups.push(
      engine.text.onFontsChange(() => {
        if (refresh) return;
        refresh = true;
        queueMicrotask(() => {
          refresh = false;
          if (this.disposed) return;
          this.renderer.update(this.scene.refreshText(session.doc));
          this.updateOverlay();
        });
      }),
    );

    // Lo mismo con las imágenes: al llegar, se rehacen los nodos que las usan.
    void engine.images.ensureDocument(session.doc);
    this.cleanups.push(
      engine.images.library.onChange((keys) => {
        if (this.disposed) return;
        this.renderer.update(this.scene.refreshImages(session.doc, keys));
      }),
    );

    this.cleanups.push(
      session.onChange((event) => {
        // Un error del render no puede cortar el aviso a los demás (paneles, guardado).
        try {
          this.renderer.update(this.scene.apply(session.doc, event.patches));
          if (event.patches.some((patch) => patch.op === 'set' && patch.key === 'mode')) {
            this.refreshView();
          }
          this.updateOverlay();
        } catch (error) {
          console.error('Oblicua Canvas: no se pudo actualizar el lienzo', error);
        }
        const texts = textsTouched(session, event.patches);
        if (texts.length > 0) void engine.fonts.ensureDocument(session.doc, texts);
        const painted = paintsTouched(event.patches);
        if (painted.length > 0) void engine.images.ensureDocument(session.doc, painted);
      }),
      session.onSelectionChange((selection, page) => {
        if (page !== this.page) this.switchPage(page);
        const editing = this.vectorEdit?.active;
        if (editing !== undefined && (selection.length !== 1 || selection[0] !== editing)) {
          this.vectorEdit.end();
        }
        this.updateOverlay();
      }),
    );
    this.updateOverlay();
    this.observeSize();
    this.listen(container, 'wheel', this.onWheel, { passive: false });
    this.listen(container, 'pointerdown', this.onPointerDown);
    this.listen(container, 'pointermove', this.onPointerMove);
    this.listen(container, 'pointerup', this.onPointerUp);
    this.listen(container, 'pointercancel', this.onPointerCancel);
    this.listen(container, 'pointerleave', this.onPointerLeave);
    this.listen(container, 'dblclick', this.onDoubleClick);
    this.listen(container, 'contextmenu', this.onContextMenu);
    this.listen(window, 'keydown', this.onWindowKeyDown);
    this.listen(window, 'keyup', this.onWindowKeyUp);
    this.listen(window, 'blur', this.onWindowBlur);
  }

  get backend() {
    return this.renderer.backend;
  }

  /** Operaciones booleanas exactas (PathOps de CanvasKit), para exportar código (H23). */
  get pathOps() {
    return this.engine.pathOps;
  }

  get currentCamera(): Camera {
    return this.camera;
  }

  /** Centro de la vista, en coordenadas de la página. */
  get viewCenter(): Vec2 {
    return screenToPage(this.camera, { x: this.viewport.width / 2, y: this.viewport.height / 2 });
  }

  /** Parte visible de la página. */
  get view() {
    return visibleRect(this.camera, this.viewport);
  }

  /** Posición en la ventana de un punto de la página (para ubicar menús). */
  toClient(point: Vec2): Vec2 {
    const box = this.container.getBoundingClientRect();
    const screen = pageToScreen(this.camera, point);
    return { x: box.left + screen.x, y: box.top + screen.y };
  }

  /** Punto de la página bajo una posición del puntero (coordenadas de la ventana). */
  toPage(clientX: number, clientY: number): Vec2 {
    const box = this.container.getBoundingClientRect();
    return screenToPage(this.camera, { x: clientX - box.left, y: clientY - box.top });
  }

  /** El marco que hay bajo un punto de la página, o la página. */
  containerAt(point: Vec2): NodeId {
    return this.interaction.containerAt(point);
  }

  /** `maxZoom`: hasta dónde puede acercarse al encuadrar la selección. */
  zoom(action: ZoomAction, maxZoom = FIT_SELECTION_MAX_ZOOM): void {
    const center = { x: this.viewport.width / 2, y: this.viewport.height / 2 };
    switch (action) {
      case 'in':
      case 'out':
        this.applyCamera(
          zoomAt(this.camera, center, zoomStep(this.camera.zoom, action === 'in' ? 1 : -1)),
        );
        return;
      case 'reset':
        this.applyCamera(zoomAt(this.camera, center, 1));
        return;
      case 'fit-all': {
        // El lienzo todavía no se midió (recién abre): se encuadra apenas se sepa su tamaño.
        if (this.viewport.width === 0 || this.viewport.height === 0) {
          this.provisional.add(this.page);
          return;
        }
        const content = this.scene.visibleBounds(this.page);
        if (content) {
          this.applyCamera(fitRect(content, this.viewport, { insets: this.safeInsets() }));
        }
        return;
      }
      case 'fit-selection': {
        const bounds = this.session.selectionBounds();
        if (bounds) {
          this.applyCamera(
            fitRect(bounds, this.viewport, {
              maxZoom,
              insets: this.safeInsets(),
            }),
          );
        }
        return;
      }
    }
  }

  /**
   * Miniatura de la página actual (PNG de hasta 480 px de lado), para el archivo `.ocanvas`.
   * `undefined` si la página está vacía.
   */
  thumbnail(): Uint8Array | undefined {
    const content = this.scene.visibleBounds(this.page);
    if (!content || content.width <= 0 || content.height <= 0) return undefined;
    const scale = Math.min(1, 480 / Math.max(content.width, content.height));
    const image = this.renderer.rasterize({ page: this.page, rect: content, scale });
    return this.engine.module.encodePng(this.engine.ck, image);
  }

  /** PNG de una capa, o de la página actual, para un agente (ADR 0085). */
  capture(id: NodeId, maxSide: number, maxScale: number): Uint8Array | undefined {
    const bounds =
      id === this.page ? this.scene.visibleBounds(id) : this.session.doc.worldBounds(id);
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return undefined;
    const scale = Math.min(maxScale, maxSide / Math.max(bounds.width, bounds.height));
    if (id !== this.page) return exportPng(this.engine.ck, this.renderer, [id], scale);
    const image = this.renderer.rasterize({ page: id, rect: bounds, scale });
    return this.engine.module.encodePng(this.engine.ck, image);
  }

  /**
   * Exporta capas con una configuración (formato, escala y sufijo): PNG con el mismo motor
   * que la pantalla, SVG semántico o PDF vectorial. El nombre del archivo es el de la primera
   * capa.
   */
  async exportNodes(
    ids: readonly NodeId[],
    setting: ExportSetting,
  ): Promise<{ name: string; bytes: Uint8Array; type: string } | undefined> {
    const doc = this.session.doc;
    const first = ids[0];
    if (first === undefined || !doc.has(first)) return undefined;
    // El PDF es vectorial: la escala no cuenta ni en el nombre ("@2x").
    const named = setting.format === 'pdf' ? { ...setting, scale: 1 } : setting;
    const name = exportFileName(doc.require(first).name, named, this.options.label('frame'));
    if (setting.format === 'svg') {
      const svg = exportSvg(this.scene, ids, {
        text: this.engine.text,
        nameOf: (id) => doc.get(id)?.name,
        assetOf: (key) => {
          const asset = assetStore.peek(key);
          return asset ? { mime: asset.mime, base64: toBase64(asset.bytes) } : undefined;
        },
      });
      return { name, bytes: new TextEncoder().encode(svg), type: 'image/svg+xml' };
    }
    if (setting.format === 'png') {
      const bytes = exportPng(this.engine.ck, this.renderer, ids, setting.scale);
      return bytes ? { name, bytes, type: 'image/png' } : undefined;
    }
    if (setting.format === 'pdf') {
      const library = this.engine.fonts.library;
      const { exportPdf } = await import('@oblicua-canvas/export/pdf');
      const bytes = await exportPdf(this.scene, ids, {
        text: this.engine.text,
        title: doc.require(first).name || undefined,
        // Los bytes de la primera parte de la cara; sin la familia, Helvetica.
        fontOf: (family, weight, italic) => {
          const resolved = library.resolve(family, weight, italic);
          return resolved && !resolved.fallback ? resolved.face.files[0]?.bytes : undefined;
        },
        // Lo que PDF no dibuja igual que el lienzo va como imagen a 2×.
        raster: (id) => {
          const bounds = subtreeBounds(this.scene, id);
          const image = this.renderer.rasterizeNodes([id], 2);
          if (!bounds || !image) return undefined;
          const x = Math.floor(bounds.x);
          const y = Math.floor(bounds.y);
          return {
            png: this.engine.module.encodePng(this.engine.ck, image),
            rect: {
              x,
              y,
              width: Math.ceil(bounds.x + bounds.width) - x,
              height: Math.ceil(bounds.y + bounds.height) - y,
            },
          };
        },
      });
      return bytes ? { name, bytes, type: 'application/pdf' } : undefined;
    }
    return undefined;
  }

  /** Desde una regla: empieza a arrastrar una guía nueva (`x`: vertical; `y`: horizontal). */
  beginRulerGuide(axis: 'x' | 'y', event: PointerEvent): void {
    this.interaction.startGuide(axis, undefined, this.pointerInfo(event));
  }

  /** Sigue el arrastre que empezó en una regla. */
  moveRulerGuide(event: PointerEvent): void {
    this.interaction.pointerMove(this.pointerInfo(event));
  }

  endRulerGuide(event: PointerEvent): void {
    this.interaction.pointerUp(this.pointerInfo(event));
  }

  /**
   * Muestra esa parte de la página entera y centrada, sin margen ni tope de zoom (seguir a
   * alguien, H20: se ve lo mismo que ve esa persona).
   */
  showArea(area: Rect): void {
    if (this.viewport.width === 0 || this.viewport.height === 0) return;
    this.applyCamera(
      fitRect(area, this.viewport, { padding: 0, maxZoom: Number.POSITIVE_INFINITY }),
    );
  }

  /** Centra la vista en un punto de la página, sin cambiar el zoom (ir a un comentario). */
  centerOnPoint(point: Vec2): void {
    if (this.viewport.width === 0 || this.viewport.height === 0) return;
    this.applyCamera(centerOn(point, this.viewport, this.camera.zoom));
  }

  /** Desplaza la vista: el contenido se mueve `dx`, `dy` píxeles de pantalla. */
  panBy(dx: number, dy: number): void {
    this.applyCamera(panBy(this.camera, dx, dy));
  }

  dispose(): void {
    this.disposed = true;
    this.interaction.cancel();
    this.renderer.dispose();
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
  }

  // ── Cámara y páginas ─────────────────────────────────────────────────────────

  private applyCamera(camera: Camera): void {
    this.camera = camera;
    this.cameras.set(this.page, camera);
    this.renderer.setCamera(camera);
    this.options.onZoom(camera.zoom);
    this.options.onView?.(camera, this.viewport);
    // Las manijas dependen del tamaño en pantalla y las guías cruzan toda la vista.
    this.updateOverlay();
  }

  /** Al abrir una página: ajustada a su contenido (sin pasar del 100 %), o en el origen. */
  private initialCamera(page: NodeId): Camera {
    const content = this.scene.contentBounds(page);
    if (!content) return DEFAULT_CAMERA;
    if (this.viewport.width === 0 || this.viewport.height === 0) {
      this.provisional.add(page);
      return DEFAULT_CAMERA;
    }
    return fitRect(content, this.viewport, { insets: this.safeInsets() });
  }

  /**
   * Lo que tapan la barra de arriba y las tarjetas flotantes (ADR 0062), para encuadrar el
   * contenido en la parte libre del lienzo.
   */
  safeInsets(): { left: number; right: number; top: number; bottom: number } {
    const area = this.container.getBoundingClientRect();
    const insets = { left: 0, right: 0, top: 0, bottom: 0 };
    const root = this.container.closest('.editor') ?? document;
    const covered = (selector: string) => {
      const element = root.querySelector(selector);
      if (!(element instanceof HTMLElement) || element.offsetParent === null) return undefined;
      return element.getBoundingClientRect();
    };
    const layers = covered('.editor__layers');
    if (layers && layers.left < area.left + area.width / 2) {
      insets.left = Math.max(0, layers.right - area.left);
    }
    const properties = covered('.editor__properties');
    if (properties && properties.right > area.left + area.width / 2) {
      insets.right = Math.max(0, area.right - properties.left);
    }
    // Arriba, la barra de los modos; abajo, la de herramientas (ADR 0075).
    const top = covered('.topbar__modes');
    if (top) insets.top = Math.max(0, top.bottom + 8 - area.top);
    const dock = covered('.tool-dock');
    if (dock) insets.bottom = Math.max(0, area.bottom - dock.top + 8);
    return insets;
  }

  private switchPage(page: NodeId): void {
    this.editor.end();
    this.vectorEdit.end();
    if (this.pen.active) this.pen.finish();
    this.interaction.cancel();
    this.page = page;
    this.renderer.setPage(page);
    this.refreshView();
    this.applyCamera(this.cameras.get(page) ?? this.initialCamera(page));
  }

  /** Cómo se ve el lienzo: contornos, píxeles y, en la Pizarra, el fondo claro con puntos. */
  private refreshView(): void {
    const state = useViewStore.getState();
    const whiteboard = isWhiteboardPage(this.session, this.page);
    this.renderer.setViewOptions({
      outlines: state.outlines,
      pixelPreview: state.pixelPreview,
      pixelGrid: state.pixelGrid,
      ...(whiteboard ? { canvasColor: WHITEBOARD_CANVAS, dots: true } : {}),
    });
  }

  // ── Guías de los marcos (ADR 0092) ───────────────────────────────────────────

  private guided: { version: number; page: NodeId; frames: GuidedFrame[] } | undefined;

  /** Los marcos de la página con guías visibles. Se buscan una vez por cambio del documento. */
  private guidedFrames(): readonly GuidedFrame[] {
    if (!useViewStore.getState().layoutGuides) return [];
    const doc = this.session.doc;
    if (this.guided?.version === doc.version && this.guided.page === this.page) {
      return this.guided.frames;
    }
    const frames: GuidedFrame[] = [];
    const visit = (id: NodeId) => {
      const node = doc.require(id);
      if ('visible' in node && !node.visible) return;
      if ('layoutGuides' in node && node.layoutGuides?.some((guide) => guide.visible)) {
        frames.push({
          id,
          size: node.size,
          guides: node.layoutGuides.filter((guide) => guide.visible),
        });
      }
      for (const child of doc.childrenOf(id)) visit(child);
    };
    if (doc.has(this.page)) visit(this.page);
    this.guided = { version: doc.version, page: this.page, frames };
    return frames;
  }

  /** Las guías que se ven ahora, listas para dibujar. */
  private layoutGuides(): OverlayLayoutGuide[] {
    const doc = this.session.doc;
    const view = visibleRect(this.camera, this.viewport);
    return this.guidedFrames().flatMap(({ id, size, guides }) => {
      const box = doc.worldBounds(id);
      if (!box || !rectsIntersect(box, view)) return [];
      const toPage = doc.worldTransform(id);
      return guides
        .filter((guide) => guide.type !== 'grid' || guide.size * this.camera.zoom >= MIN_GRID_PX)
        .map((guide) => ({ ...size, toPage, color: guide.color, ...guideShapes(guide, size) }));
    });
  }

  /** Líneas de las guías del marco que está bajo el punto, para que las capas se ajusten. */
  private guideLinesAt(point: Vec2, exclude: readonly NodeId[]): { x: number[]; y: number[] } {
    const doc = this.session.doc;
    const lines = { x: [] as number[], y: [] as number[] };
    for (const { id, size, guides } of this.guidedFrames()) {
      if (exclude.includes(id) || exclude.some((other) => doc.isAncestorOf(other, id))) continue;
      const [a, b, c, d, e, f] = doc.worldTransform(id);
      // En un marco girado las líneas no quedan derechas: ahí no se ajusta.
      if (Math.abs(b) > 1e-9 || Math.abs(c) > 1e-9) continue;
      const box = doc.worldBounds(id);
      const inside =
        box &&
        point.x >= box.x &&
        point.y >= box.y &&
        point.x <= box.x + box.width &&
        point.y <= box.y + box.height;
      if (!inside) continue;
      const own = guideSnapLines(guides, size);
      for (const x of own.x) lines.x.push(a * x + e);
      for (const y of own.y) lines.y.push(d * y + f);
    }
    return lines;
  }

  private updateOverlay(): void {
    // La interacción se crea después del render: en ese momento todavía no hay ayudas.
    if (!this.interaction) return;
    const outlineOf = this.engine.module.outlineOf;
    // Editando puntos se ve el contorno del vector, no su caja.
    // Los conectores elegidos se resaltan por su línea (view.connectors), no por su caja.
    const selection = (this.vectorEdit?.active !== undefined ? [] : this.session.selection)
      .filter((id) => !this.session.doc.has(id) || this.session.doc.typeOf(id) !== 'connector')
      .map((id) => outlineOf(this.session.doc, id))
      .filter((outline): outline is Vec2[] => outline !== undefined);
    const view = this.interaction.view();
    // Mientras se edita un texto, su selección y su cursor (el editor se crea después).
    const editing = this.editor?.view();
    const vectorEdit = this.pen?.view() ?? this.vectorEdit?.view();
    const page = this.session.doc.get(this.page);
    const area = visibleRect(this.camera, this.viewport);
    const pageGuides =
      page?.type === 'page'
        ? page.guides.map((guide): [Vec2, Vec2] =>
            guide.axis === 'x'
              ? [
                  { x: guide.offset, y: area.y },
                  { x: guide.offset, y: area.y + area.height },
                ]
              : [
                  { x: area.x, y: guide.offset },
                  { x: area.x + area.width, y: guide.offset },
                ],
          )
        : [];
    const selected = new Set(this.session.selection);
    // Sobre el lienzo claro de la Pizarra, los nombres van en un gris oscuro.
    const titleColor = isWhiteboardPage(this.session, this.page) ? TITLE_COLOR_LIGHT : TITLE_COLOR;
    const labels = this.frameTitles().map((title): OverlayLabel => {
      const active = selected.has(title.id) || view.hoverId === title.id;
      // El nombre de una sección va en una etiqueta, como en Figma.
      return {
        at: title.at,
        text: title.text,
        maxWidth: title.maxWidth,
        anchor: 'bottom-left',
        color: title.section
          ? active
            ? { r: 1, g: 1, b: 1, a: 1 }
            : SECTION_TITLE_COLOR
          : active
            ? this.options.selectionColor
            : titleColor,
        ...(title.section
          ? { background: active ? this.options.selectionColor : SECTION_TITLE_BACKGROUND }
          : {}),
      };
    });
    this.renderer.setOverlay({
      layoutGuides: this.layoutGuides(),
      pageGuides,
      pageGuideColor: this.options.pageGuideColor,
      selection,
      color: this.options.selectionColor,
      hover: view.hover,
      frame: view.frame,
      handles: view.handles,
      marquee: view.marquee ?? this.vectorEdit?.marquee,
      guides: view.guides,
      guideColor: this.options.guideColor,
      textSelection: editing?.selection,
      caret: editing?.caret,
      composition: editing?.composition,
      vectorEdit,
      connectors: view.connectors,
      spacing: view.spacing,
      labels: view.spacing?.label
        ? [
            ...labels,
            {
              at: view.spacing.label.at,
              text: formatDistance(view.spacing.label.value),
              color: { r: 1, g: 1, b: 1, a: 1 },
              background: this.options.guideColor,
              anchor: 'center',
            },
          ]
        : labels,
      measures: view.measures.map((measure) => ({
        from: measure.from,
        to: measure.to,
        text: formatDistance(measure.distance),
      })),
    });
    // El cursor de la herramienta, salvo cuando la Mano o el espacio ponen el suyo (CSS).
    const cursor = this.options.tool() === 'pen' ? 'crosshair' : view.cursor;
    this.container.style.cursor = cursor === 'default' ? '' : cursor;
  }

  // ── Nombres de los marcos ────────────────────────────────────────────────────

  /**
   * Nombres de los marcos de primer nivel que se ven, como en Figma: arriba de su esquina,
   * cortados al ancho del marco en pantalla.
   */
  private frameTitles(): FrameTitle[] {
    const doc = this.session.doc;
    const view = visibleRect(this.camera, this.viewport);
    const titles: FrameTitle[] = [];
    // Las secciones (con su nombre) y lo que tienen adentro cuentan como primer nivel.
    const visit = (container: NodeId) => {
      for (const id of doc.childrenOf(container)) {
        const node = doc.get(id);
        if (!node || !('size' in node) || !node.visible) continue;
        const section = node.type === 'section';
        if (!section && !isFrameLike(node.type)) continue;
        const box = doc.worldBounds(id);
        const seen =
          box !== undefined &&
          box.x <= view.x + view.width &&
          box.x + box.width >= view.x &&
          box.y - 24 / this.camera.zoom <= view.y + view.height &&
          box.y + box.height >= view.y;
        if (seen) {
          const transform = doc.worldTransform(id);
          titles.push({
            id,
            at: { x: transform[4], y: transform[5] },
            text: node.name || this.options.label(section ? 'section' : 'frame'),
            maxWidth: Math.max(0, node.size.width * this.camera.zoom),
            section,
          });
        }
        if (section) visit(id);
      }
    };
    visit(this.page);
    return titles;
  }

  /** Marco de primer nivel cuyo nombre está bajo el punto (en la página). */
  private titleAt(point: Vec2): NodeId | undefined {
    const screen = pageToScreen(this.camera, point);
    const style = { fontSize: this.engine.module.LABEL_FONT_SIZE, color: TITLE_COLOR };
    for (const title of this.frameTitles().reverse()) {
      const corner = pageToScreen(this.camera, title.at);
      const width = Math.min(this.engine.text.labelWidth(title.text, style), title.maxWidth);
      const bottom = corner.y - 2;
      const top = bottom - TITLE_HEIGHT;
      if (
        screen.x >= corner.x &&
        screen.x <= corner.x + width &&
        screen.y >= top &&
        screen.y <= bottom
      ) {
        return title.id;
      }
    }
    return undefined;
  }

  // ── Tamaño y densidad ────────────────────────────────────────────────────────

  private observeSize(): void {
    const observer = new ResizeObserver((entries) => {
      const box = entries.at(-1)?.contentRect;
      if (box) this.resize(box.width, box.height);
    });
    observer.observe(this.container);
    this.cleanups.push(() => observer.disconnect());

    // La densidad cambia al mover la ventana a otra pantalla o al hacer zoom del navegador.
    let query: MediaQueryList | undefined;
    const watchRatio = () => {
      query?.removeEventListener('change', onRatioChange);
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener('change', onRatioChange);
    };
    const onRatioChange = () => {
      this.resize(this.viewport.width, this.viewport.height);
      watchRatio();
    };
    watchRatio();
    this.cleanups.push(() => query?.removeEventListener('change', onRatioChange));
  }

  private resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.viewport = { width, height };
    this.renderer.resize(width, height, window.devicePixelRatio || 1);
    this.options.onView?.(this.camera, this.viewport);
    this.updateOverlay();
    if (this.provisional.delete(this.page)) this.applyCamera(this.initialCamera(this.page));
  }

  // ── Entrada ──────────────────────────────────────────────────────────────────

  private pointerInfo(event: MouseEvent): PointerInfo {
    return {
      page: this.toPage(event.clientX, event.clientY),
      shift: event.shiftKey,
      alt: event.altKey,
      mod: event.ctrlKey || event.metaKey,
    };
  }

  private readonly onWheel = (event: WheelEvent): void => {
    // El lienzo es dueño de la rueda: tampoco hay que dejar que el navegador haga zoom.
    event.preventDefault();
    const action = wheelAction(event);
    if (action.type === 'pan') {
      this.applyCamera(panBy(this.camera, action.dx, action.dy));
    } else {
      const box = this.container.getBoundingClientRect();
      const anchor = { x: event.clientX - box.left, y: event.clientY - box.top };
      this.applyCamera(zoomBy(this.camera, anchor, action.factor));
    }
  };

  /** Clic derecho: elige lo que hay debajo y abre el menú contextual (H34). */
  private readonly onContextMenu = (event: MouseEvent): void => {
    // Escribiendo un texto, el menú del navegador (ortografía, copiar) sigue disponible.
    if (this.editor.active !== undefined) return;
    event.preventDefault();
    if (this.overUi(event) || this.vectorEdit.active !== undefined) return;
    if (this.pen.active) return;
    const point = this.toPage(event.clientX, event.clientY);
    const hits = this.interaction.contextSelect(point);
    useContextMenu.getState().show({ clientX: event.clientX, clientY: event.clientY, point, hits });
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    // Interfaz encima del lienzo (comentarios, seguir a alguien): sus controles atienden el
    // puntero; el lienzo solo desplaza con el botón del medio o con espacio.
    if (this.overUi(event) && event.button !== 1 && !this.spaceHeld) return;
    this.container.focus({ preventScroll: true });
    if (startsPan(event.button, this.options.tool() === 'hand', this.spaceHeld)) {
      // Sin esto, el botón del medio activa el desplazamiento automático del navegador.
      event.preventDefault();
      this.container.setPointerCapture(event.pointerId);
      this.pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      this.container.dataset.panning = '';
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault();
    this.container.setPointerCapture(event.pointerId);
    const clicks = this.countClicks(event);
    if (this.editor.active !== undefined) {
      const point = this.toPage(event.clientX, event.clientY);
      if (this.editor.pointerDown(point, event.shiftKey, clicks)) {
        this.textPointer = event.pointerId;
        return;
      }
      // Un clic fuera del texto termina la edición y se trata como siempre.
      this.editor.end();
    }
    const modifiers = { shift: event.shiftKey, alt: event.altKey };
    if (this.vectorEdit.active !== undefined) {
      const point = this.toPage(event.clientX, event.clientY);
      if (this.vectorEdit.pointerDown(point, modifiers, clicks)) {
        this.vectorPointer = event.pointerId;
        return;
      }
      this.vectorEdit.end();
    }
    if (this.options.tool() === 'pen') {
      this.pen.pointerDown(this.toPage(event.clientX, event.clientY), modifiers);
      this.penPointer = event.pointerId;
      return;
    }
    this.toolPointer = event.pointerId;
    this.interaction.pointerDown(this.pointerInfo(event));
  };

  /**
   * Teclas de la pluma y de la edición de puntos (antes que los atajos generales). Devuelve
   * `true` si las usó.
   */
  handleToolKey(event: KeyboardEvent): boolean {
    const mod = event.ctrlKey || event.metaKey;
    if (this.pen.active) {
      if (event.key === 'Escape' || event.key === 'Enter') {
        this.pen.finish();
        return true;
      }
      return false;
    }
    if (this.vectorEdit.active === undefined) return false;
    if (event.key === 'Escape' || event.key === 'Enter') {
      this.vectorEdit.end();
      return true;
    }
    // B: balde; V: volver a los puntos (las herramientas de la edición de vectores de Figma).
    if (
      !mod &&
      !event.altKey &&
      !event.shiftKey &&
      (event.code === 'KeyB' || event.code === 'KeyV')
    ) {
      this.vectorEdit.setBucket(event.code === 'KeyB');
      return true;
    }
    if (!mod && !event.altKey && (event.key === 'Delete' || event.key === 'Backspace')) {
      this.vectorEdit.deleteSelected();
      return true;
    }
    if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'a') {
      this.vectorEdit.selectAll();
      return true;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const arrow = arrows[event.key];
    if (arrow && !mod && !event.altKey) {
      const step = event.shiftKey ? 10 : 1;
      this.vectorEdit.nudge(arrow[0] * step, arrow[1] * step);
      return true;
    }
    return false;
  }

  /** Al cambiar de herramienta: termina la pluma y la edición de puntos o de texto. */
  toolChanged(previous: ToolId): void {
    this.editor.end();
    this.vectorEdit.end();
    if (previous === 'pen' && this.pen.active) this.pen.finish();
  }

  /** Clics seguidos en el mismo lugar (el `detail` de pointerdown no es igual en todos). */
  private countClicks(event: PointerEvent): number {
    const last = this.lastClick;
    const near =
      last !== undefined &&
      event.timeStamp - last.time < MULTI_CLICK_MS &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) < MULTI_CLICK_PX;
    const count = near ? last.count + 1 : 1;
    this.lastClick = { time: event.timeStamp, x: event.clientX, y: event.clientY, count };
    return count;
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const pan = this.pan;
    if (pan) {
      if (event.pointerId !== pan.pointerId) return;
      const dx = event.clientX - pan.x;
      const dy = event.clientY - pan.y;
      pan.x = event.clientX;
      pan.y = event.clientY;
      this.applyCamera(panBy(this.camera, dx, dy));
      return;
    }
    const modifiers = { shift: event.shiftKey, alt: event.altKey };
    if (this.vectorPointer !== undefined) {
      if (event.pointerId === this.vectorPointer) {
        this.vectorEdit.pointerMove(this.toPage(event.clientX, event.clientY), modifiers);
      }
      return;
    }
    if (this.vectorEdit.active !== undefined) {
      this.vectorEdit.hover(this.toPage(event.clientX, event.clientY));
    }
    if (
      this.options.tool() === 'pen' &&
      (this.penPointer === undefined || this.penPointer === event.pointerId)
    ) {
      this.pen.pointerMove(this.toPage(event.clientX, event.clientY), modifiers);
      return;
    }
    if (this.textPointer !== undefined) {
      if (event.pointerId === this.textPointer) {
        this.editor.pointerMove(this.toPage(event.clientX, event.clientY));
      }
      return;
    }
    if (this.toolPointer !== undefined && event.pointerId !== this.toolPointer) return;
    this.interaction.pointerMove(this.pointerInfo(event));
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.container.hasPointerCapture(event.pointerId)) {
      this.container.releasePointerCapture(event.pointerId);
    }
    if (this.pan && event.pointerId === this.pan.pointerId) {
      this.pan = undefined;
      delete this.container.dataset.panning;
      return;
    }
    if (event.pointerId === this.textPointer) {
      this.textPointer = undefined;
      this.editor.pointerUp();
      return;
    }
    if (event.pointerId === this.vectorPointer) {
      this.vectorPointer = undefined;
      this.vectorEdit.pointerUp();
      return;
    }
    if (event.pointerId === this.penPointer) {
      this.penPointer = undefined;
      this.pen.pointerUp();
      return;
    }
    if (event.pointerId !== this.toolPointer) return;
    this.toolPointer = undefined;
    this.interaction.pointerUp(this.pointerInfo(event));
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.pan = undefined;
    delete this.container.dataset.panning;
    if (event.pointerId === this.toolPointer) {
      this.toolPointer = undefined;
      this.interaction.cancel();
    }
  };

  private readonly onPointerLeave = (): void => {
    if (this.toolPointer === undefined) this.interaction.leave();
  };

  /** El evento empezó en una capa de interfaz encima del lienzo (`data-canvas-ui`). */
  private overUi(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('[data-canvas-ui]') !== null;
  }

  private readonly onDoubleClick = (event: MouseEvent): void => {
    if (this.overUi(event)) return;
    // Mientras se edita, el doble clic (elegir la palabra) ya lo resolvió el editor.
    if (this.editor.active !== undefined || this.vectorEdit.active !== undefined) return;
    if (this.options.tool() === 'pen') return;
    this.interaction.doubleClick(this.pointerInfo(event));
  };

  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreShortcut(event.target)) return;
    if (event.code === 'Space' && this.isCanvasTarget(event.target)) {
      // Mantener el espacio convierte el arrastre en desplazamiento (y no baja la página).
      event.preventDefault();
      this.spaceHeld = true;
      this.container.dataset.space = '';
    }
  };

  private readonly onWindowKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') this.releaseSpace();
  };

  private readonly onWindowBlur = (): void => {
    this.releaseSpace();
  };

  private releaseSpace(): void {
    this.spaceHeld = false;
    delete this.container.dataset.space;
  }

  /** El espacio solo es "mano temporal" si no está enfocado un control (que lo usa para sí). */
  private isCanvasTarget(target: EventTarget | null): boolean {
    return target === document.body || target === this.container;
  }

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Window,
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, listener as EventListener, options);
    this.cleanups.push(() => target.removeEventListener(type, listener as EventListener, options));
  }
}

/** Textos creados o con su contenido o estilo cambiado (pueden pedir otra fuente). */
/** Nodos creados o con pinturas nuevas: pueden traer imágenes que todavía no se cargaron. */
function paintsTouched(patches: readonly Patch[]): NodeId[] {
  const ids: NodeId[] = [];
  for (const patch of patches) {
    if (patch.op === 'create') ids.push(patch.node.id);
    else if (patch.op === 'set' && (patch.key === 'fills' || patch.key === 'strokes')) {
      ids.push(patch.id);
    }
  }
  return ids;
}

function textsTouched(session: Session, patches: readonly Patch[]): NodeId[] {
  const ids: NodeId[] = [];
  for (const patch of patches) {
    if (patch.op === 'create' && patch.node.type === 'text') ids.push(patch.node.id);
    else if (patch.op === 'set' && (patch.key === 'characters' || patch.key === 'style')) {
      if (session.doc.get(patch.id)?.type === 'text') ids.push(patch.id);
    }
  }
  return ids;
}
