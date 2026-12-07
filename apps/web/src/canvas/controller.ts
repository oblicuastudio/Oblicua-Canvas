import type { NodeId, Patch, Session, Vec2 } from '@oblik/core';
import type { CanvasKitRenderer, FrameStats, OverlayLabel, RGBA, Scene } from '@oblik/renderer';
import {
  type Camera,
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
} from '@oblik/renderer/camera';
import { Interaction, type PointerInfo } from '../interaction/interaction';
import type { CreatableKind } from '../nodes';
import { shouldIgnoreShortcut } from '../shortcuts';
import { TextEditor } from '../text/editor';
import type { ToolId } from '../tools';
import type { RenderEngine } from './engine';
import { startsPan, wheelAction, type ZoomAction } from './navigation';

export interface CanvasControllerOptions {
  tool: () => ToolId;
  setTool: (tool: ToolId) => void;
  /** Nombre visible de un tipo de nodo nuevo ("Rectángulo") y texto inicial de los textos. */
  label: (kind: CreatableKind) => string;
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

/** Nombres de los marcos sobre el lienzo: gris, y con el acento si están elegidos. */
const TITLE_COLOR: RGBA = { r: 0.62, g: 0.6, b: 0.67, a: 1 };
/** Alto de la zona del nombre de un marco que se puede tocar, en píxeles CSS. */
const TITLE_HEIGHT = 18;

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
    this.scene = engine.module.Scene.fromDocument(session.doc, { text: engine.text });
    this.renderer = new engine.module.CanvasKitRenderer(engine.ck, this.scene, {
      text: engine.text,
      ...(options.onFrame ? { onFrame: options.onFrame } : {}),
    });
    // La sesión mide los textos automáticos con el mismo motor que los dibuja.
    session.setTextMeasurer(engine.text);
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
      editText: (id, placement) => this.editor.begin(id, placement),
      textEditing: () => this.editor.active,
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

    // Las fuentes que usa el documento se cargan en segundo plano; al llegar, los textos se
    // vuelven a dibujar (sin volver a medirlos: el tamaño guardado se respeta).
    void engine.fonts.ensureDocument(session.doc);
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

    this.cleanups.push(
      session.onChange((event) => {
        // Un error del render no puede cortar el aviso a los demás (paneles, guardado).
        try {
          this.renderer.update(this.scene.apply(session.doc, event.patches));
          this.updateOverlay();
        } catch (error) {
          console.error('Oblik: no se pudo actualizar el lienzo', error);
        }
        const texts = textsTouched(session, event.patches);
        if (texts.length > 0) void engine.fonts.ensureDocument(session.doc, texts);
      }),
      session.onSelectionChange((_selection, page) => {
        if (page !== this.page) this.switchPage(page);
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
    this.listen(window, 'keydown', this.onWindowKeyDown);
    this.listen(window, 'keyup', this.onWindowKeyUp);
    this.listen(window, 'blur', this.onWindowBlur);
  }

  get backend() {
    return this.renderer.backend;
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

  /** Punto de la página bajo una posición del puntero (coordenadas de la ventana). */
  toPage(clientX: number, clientY: number): Vec2 {
    const box = this.container.getBoundingClientRect();
    return screenToPage(this.camera, { x: clientX - box.left, y: clientY - box.top });
  }

  zoom(action: ZoomAction): void {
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
        const content = this.scene.contentBounds(this.page);
        if (content) this.applyCamera(fitRect(content, this.viewport));
        return;
      }
      case 'fit-selection': {
        const bounds = this.session.selectionBounds();
        if (bounds) {
          this.applyCamera(fitRect(bounds, this.viewport, { maxZoom: FIT_SELECTION_MAX_ZOOM }));
        }
        return;
      }
    }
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
    return fitRect(content, this.viewport);
  }

  private switchPage(page: NodeId): void {
    this.editor.end();
    this.interaction.cancel();
    this.page = page;
    this.renderer.setPage(page);
    this.applyCamera(this.cameras.get(page) ?? this.initialCamera(page));
  }

  private updateOverlay(): void {
    // La interacción se crea después del render: en ese momento todavía no hay ayudas.
    if (!this.interaction) return;
    const outlineOf = this.engine.module.outlineOf;
    const selection = this.session.selection
      .map((id) => outlineOf(this.session.doc, id))
      .filter((outline): outline is Vec2[] => outline !== undefined);
    const view = this.interaction.view();
    // Mientras se edita un texto, su selección y su cursor (el editor se crea después).
    const editing = this.editor?.view();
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
    const labels = this.frameTitles().map(
      (title): OverlayLabel => ({
        at: title.at,
        text: title.text,
        maxWidth: title.maxWidth,
        anchor: 'bottom-left',
        color:
          selected.has(title.id) || view.hoverId === title.id
            ? this.options.selectionColor
            : TITLE_COLOR,
      }),
    );
    this.renderer.setOverlay({
      pageGuides,
      pageGuideColor: this.options.pageGuideColor,
      selection,
      color: this.options.selectionColor,
      hover: view.hover,
      frame: view.frame,
      handles: view.handles,
      marquee: view.marquee,
      guides: view.guides,
      guideColor: this.options.guideColor,
      textSelection: editing?.selection,
      caret: editing?.caret,
      composition: editing?.composition,
      labels,
      measures: view.measures.map((measure) => ({
        from: measure.from,
        to: measure.to,
        text: formatDistance(measure.distance),
      })),
    });
    // El cursor de la herramienta, salvo cuando la Mano o el espacio ponen el suyo (CSS).
    this.container.style.cursor = view.cursor === 'default' ? '' : view.cursor;
  }

  // ── Nombres de los marcos ────────────────────────────────────────────────────

  /**
   * Nombres de los marcos de primer nivel que se ven, como en Figma: arriba de su esquina,
   * cortados al ancho del marco en pantalla.
   */
  private frameTitles(): { id: NodeId; at: Vec2; text: string; maxWidth: number }[] {
    const doc = this.session.doc;
    const view = visibleRect(this.camera, this.viewport);
    const titles: { id: NodeId; at: Vec2; text: string; maxWidth: number }[] = [];
    for (const id of doc.childrenOf(this.page)) {
      const node = doc.get(id);
      if (node?.type !== 'frame' || !node.visible) continue;
      const box = doc.worldBounds(id);
      if (!box || box.x > view.x + view.width || box.x + box.width < view.x) continue;
      if (box.y - 20 / this.camera.zoom > view.y + view.height || box.y + box.height < view.y) {
        continue;
      }
      const transform = doc.worldTransform(id);
      titles.push({
        id,
        at: { x: transform[4], y: transform[5] },
        text: node.name || this.options.label('frame'),
        maxWidth: Math.max(0, node.size.width * this.camera.zoom),
      });
    }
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

  private readonly onPointerDown = (event: PointerEvent): void => {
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
    this.toolPointer = event.pointerId;
    this.interaction.pointerDown(this.pointerInfo(event));
  };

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

  private readonly onDoubleClick = (event: MouseEvent): void => {
    // Mientras se edita, el doble clic (elegir la palabra) ya lo resolvió el editor.
    if (this.editor.active !== undefined) return;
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
