import {
  addConnectorLabel,
  applyToPoint,
  type CreateNodeArgs,
  connectorLabelOf,
  createNode,
  createSection,
  createShapeWithText,
  createSticky,
  type Gesture,
  invert,
  type Matrix,
  multiply,
  type NodeId,
  type Rect,
  rectsIntersect,
  rotation,
  type Session,
  type ShapeKind,
  type Stamp,
  shapeTextOf,
  stickyParts,
  type TransformNodesArgs,
  transformNodes,
  transformRect,
  translateNodes,
  translation,
  type UpdateNodesArgs,
  unionRects,
  updateNodes,
  type Vec2,
} from '@oblicua-canvas/core';
import type { Guide as PageGuide, Size } from '@oblicua-canvas/format';
import { isFrameLike, isGroupLike } from '@oblicua-canvas/format';
import { hitTest, outlineOf, type Scene, sectionsAt } from '@oblicua-canvas/renderer';
import {
  CREATION_TOOLS,
  type CreatableKind,
  creationArgs,
  DEFAULT_SIZES,
  nextName,
  readableInk,
} from '../nodes';
import type { EditPlacement } from '../text/editor';
import type { ToolId } from '../tools';
import {
  type DragNodesArgs,
  dragNodes,
  type PatchLayoutArgs,
  patchLayout,
  stepInLayout,
  stepsInLayout,
} from './commands';
import { ConnectorTool, type ConnectorView } from './connector-tool';
import { type DrawSettings, DrawTool } from './draw-tool';
import {
  frameAngle,
  frameCorners,
  framePoint,
  frameTargetAt,
  HANDLES,
  type HandleId,
  resizeCursor,
  resizeMatrix,
  rotateMatrix,
  type SelectionFrame,
  selectionFrame,
  visibleHandles,
} from './frame';
import {
  type Guide,
  type Measure,
  measureGaps,
  SNAP_DISTANCE,
  snapPoint,
  snapRect,
  snapTargets,
} from './snapping';
import {
  roomForSpacing,
  type SpacingField,
  type SpacingZone,
  spacingAt,
  spacingHandle,
  spacingPatch,
  spacingZones,
  zoneCorners,
} from './spacing';
import { clickTarget, enterTarget, marqueeScope } from './targets';

/** Lo que el lienzo le cuenta a la interacción de cada evento del puntero. */
export interface PointerInfo {
  /** Posición en la página. */
  readonly page: Vec2;
  readonly shift: boolean;
  readonly alt: boolean;
  /** Ctrl o ⌘. */
  readonly mod: boolean;
}

/** Lo que la interacción necesita del editor. */
export interface InteractionHost {
  readonly session: Session;
  readonly scene: Scene;
  /** Zoom actual (para convertir píxeles de pantalla en unidades de la página). */
  zoom(): number;
  /** Parte visible de la página. */
  view(): Rect;
  tool(): ToolId;
  setTool(tool: ToolId): void;
  /** Nombre visible de un tipo de nodo nuevo ("Rectángulo") y texto inicial de los textos. */
  label(kind: CreatableKind): string;
  defaultText(): string;
  /** Algo de lo que se dibuja encima (o el cursor) cambió. */
  changed(): void;
  /** El punto (en la página) está sobre una regla: soltar ahí una guía la borra. */
  overRuler?(point: Vec2): boolean;
  /** Líneas de las guías del marco bajo el punto (sin las de `exclude`), en la página. */
  guideLines?(point: Vec2, exclude: readonly NodeId[]): { x: number[]; y: number[] };
  /** Marco de primer nivel cuyo nombre (sobre el lienzo) está bajo el punto. */
  titleAt?(point: Vec2): NodeId | undefined;
  /** Nombre de quien escribe, para firmar las notas adhesivas. */
  authorName?(): string;
  /** La forma que dibuja la herramienta Forma con texto (por defecto, el cuadrado). */
  shapeKind?(): ShapeKind;
  /** Lapicera: qué hace y con qué color y grosor (por defecto, lapicera negra fina). */
  drawSettings?(): DrawSettings;
  /** El sello que pone la herramienta Sello (por defecto, 👍). */
  stamp?(): Stamp;
  /** Lanza una reacción (no se guarda; la ven los demás). */
  react?(stamp: Stamp, point: Vec2): void;
  /** ¿Hay una votación abierta? Mientras tanto, un clic en una nota o forma es un voto. */
  votingOpen?(): boolean;
  /** Vota por el objeto (o saca un voto propio, con `remove`). */
  vote?(id: NodeId, remove: boolean): void;
  /**
   * Empieza a editar un texto en el lienzo. Sin esto (en las pruebas), los textos nuevos se
   * crean con el texto por defecto y el doble clic solo entra un nivel.
   */
  editText?(id: NodeId, placement: EditPlacement): void;
  /** Texto que se está editando (mientras tanto no hay manijas). */
  textEditing?(): NodeId | undefined;
  /** Un clic en la manija de un espacio: escribir su valor en el panel. */
  editSpacing?(field: SpacingField): void;
  /** Empieza a editar los puntos de un vector. */
  editVector?(id: NodeId): void;
  /** Vector cuyos puntos se están editando (mientras tanto no hay manijas). */
  vectorEditing?(): NodeId | undefined;
}

/** Manijas de los espacios de un auto-layout, en coordenadas de la página. */
export interface SpacingView {
  readonly handles: readonly (readonly [Vec2, Vec2])[];
  /** Las zonas que cambian con la manija que se toca o se arrastra. */
  readonly zones: readonly (readonly Vec2[])[];
  readonly label: { readonly at: Vec2; readonly value: number } | undefined;
}

/** Ayudas que la interacción quiere dibujar, en coordenadas de la página. */
export interface InteractionView {
  hover: Vec2[] | undefined;
  /** Nodo bajo el puntero (su contorno es `hover`). */
  hoverId: NodeId | undefined;
  frame: Vec2[] | undefined;
  handles: Vec2[] | undefined;
  marquee: Rect | undefined;
  guides: readonly Guide[];
  /** Distancias a los vecinos mientras se mueve, se redimensiona o se crea. */
  measures: readonly Measure[];
  /** Conectores: anclajes, líneas resaltadas y extremos (ADR 0065). */
  connectors: ConnectorView;
  /** Espacios del auto-layout elegido: sus manijas y la zona activa (ADR 0091). */
  spacing: SpacingView | undefined;
  cursor: string;
}

/** Píxeles que hay que arrastrar para que un clic se convierta en arrastre. */
const DRAG_SLOP = 3;
/** Tolerancia para tocar trazos finos y líneas, en píxeles de pantalla. */
const HIT_SLOP = 4;
/** Cursor de rotar: una flecha curva (SVG), con el centro como punto activo. */
const ROTATE_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M5 12a7 7 0 0 1 12-5l2-2v6h-6l2-2a4.5 4.5 0 1 0 1 5' fill='none' stroke='white' stroke-width='3.5'/%3E%3Cpath d='M5 12a7 7 0 0 1 12-5l2-2v6h-6l2-2a4.5 4.5 0 1 0 1 5' fill='none' stroke='black' stroke-width='1.5'/%3E%3C/svg%3E\") 12 12, crosshair";

type State =
  | { kind: 'idle' }
  /** Dibujando un conector o arrastrando uno de sus extremos (lo lleva `ConnectorTool`). */
  | { kind: 'connector' }
  /** Dibujando con la lapicera o el resaltador, o borrando (lo lleva `DrawTool`). */
  | { kind: 'draw' }
  | {
      kind: 'guide';
      axis: 'x' | 'y';
      /** Posición de la guía en la lista de la página (las nuevas van al final). */
      index: number;
      before: readonly PageGuide[];
      gesture: Gesture<UpdateNodesArgs>;
    }
  | {
      kind: 'press';
      start: PointerInfo;
      target: NodeId;
      /** Mayús+clic: al soltar sin arrastrar, se suma o se quita de la selección. */
      toggle: boolean;
      wasSelected: boolean;
    }
  | {
      kind: 'move';
      start: PointerInfo;
      ids: readonly NodeId[];
      box: Rect;
      targets: Rect[];
      gesture: Gesture<DragNodesArgs>;
    }
  | {
      kind: 'resize';
      frame: SelectionFrame;
      handle: HandleId;
      ids: readonly NodeId[];
      targets: Rect[];
      gesture: Gesture<TransformNodesArgs>;
    }
  | {
      kind: 'rotate';
      frame: SelectionFrame;
      start: Vec2;
      ids: readonly NodeId[];
      gesture: Gesture<TransformNodesArgs>;
    }
  | {
      kind: 'spacing';
      id: NodeId;
      zone: SpacingZone;
      /** Los campos que se están cambiando (con Alt, más de uno). */
      fields: readonly string[];
      start: Vec2;
      gesture: Gesture<PatchLayoutArgs> | undefined;
    }
  | { kind: 'marquee'; start: Vec2; base: readonly NodeId[]; scope: NodeId; rect: Rect }
  | {
      kind: 'create';
      start: Vec2;
      kindOf: CreatableKind;
      parent: NodeId;
      name: string;
      targets: Rect[];
      gesture: Gesture<CreateNodeArgs> | undefined;
    };

/**
 * Herramientas del lienzo (Mover y las de crear) como una máquina de estados sobre el
 * puntero. Todo cambio pasa por comandos: cada arrastre es un gesto, que queda como un
 * solo paso del historial (ADR 0017 y 0021).
 */
export class Interaction {
  private state: State = { kind: 'idle' };
  private hover: NodeId | undefined;
  private guides: readonly Guide[] = [];
  private measures: readonly Measure[] = [];
  private cursor = 'default';
  /** El puntero está sobre el auto-layout elegido: se ven las manijas de sus espacios. */
  private spacingShown = false;
  /** Última posición del puntero: de ahí sale a qué guías se ajusta lo que se mueve. */
  private pointer: Vec2 | undefined;
  private spacingHover: string | undefined;
  private readonly host: InteractionHost;
  private readonly connectors: ConnectorTool;
  private readonly drawing: DrawTool;

  constructor(host: InteractionHost) {
    this.host = host;
    this.connectors = new ConnectorTool({
      session: host.session,
      zoom: () => host.zoom(),
      hitAt: (point) => this.hitAt(point),
      changed: () => host.changed(),
      done: () => host.setTool('move'),
    });
    this.drawing = new DrawTool({
      session: host.session,
      zoom: () => host.zoom(),
      hitAt: (point, tolerance) => hitTest(host.scene, this.page, point, tolerance),
      changed: () => host.changed(),
      settings: () =>
        host.drawSettings?.() ?? {
          mode: 'marker',
          color: { r: 0.11, g: 0.1, b: 0.14, a: 1 },
          weight: 4,
        },
      stamp: () => host.stamp?.() ?? 'like',
      authorName: () => host.authorName?.() ?? '',
      react: (stamp, point) => host.react?.(stamp, point),
    });
  }

  get busy(): boolean {
    return this.state.kind !== 'idle';
  }

  private get session(): Session {
    return this.host.session;
  }

  private get page(): NodeId {
    return this.host.session.currentPage;
  }

  // ── Puntero ──────────────────────────────────────────────────────────────────

  pointerDown(pointer: PointerInfo): void {
    this.pointer = pointer.page;
    if (this.busy) this.cancel();
    const tool = this.host.tool();
    const creatable = CREATION_TOOLS[tool];
    if (creatable) {
      const start = this.snap(pointer.page, []).point;
      this.state = {
        kind: 'create',
        start,
        kindOf: creatable,
        parent:
          creatable === 'section'
            ? (this.sectionUnder(start, []) ?? this.page)
            : (this.frameUnder(start, []) ?? this.page),
        name: nextName(this.session, creatable, this.host.label(creatable)),
        targets: this.targets([]),
        gesture: undefined,
      };
      return;
    }
    if (tool === 'connector') {
      this.connectors.begin(pointer.page);
      this.state = { kind: 'connector' };
      return;
    }
    if (tool === 'marker') {
      this.drawing.begin(pointer.page);
      this.state = { kind: 'draw' };
      return;
    }
    if (tool === 'stamp') {
      this.drawing.stampAt(pointer.page, pointer.shift);
      return;
    }
    if (tool !== 'move') return;

    // Votación abierta (ADR 0068): un clic en una nota o forma vota; Alt+clic saca un voto.
    if (this.host.votingOpen?.()) {
      const doc = this.session.doc;
      const hit = this.hitAt(pointer.page)[0];
      const piece = hit === undefined ? undefined : votable(doc, hit);
      if (piece !== undefined) {
        this.host.vote?.(piece, pointer.alt);
        this.host.changed();
        return;
      }
    }

    // Los extremos del conector elegido se arrastran para pegarlos a otro objeto.
    if (this.host.textEditing?.() === undefined && this.connectors.grabEnd(pointer.page)) {
      this.state = { kind: 'connector' };
      return;
    }

    const guide = this.guideAt(pointer.page);
    if (guide) {
      this.startGuide(guide.axis, guide.index, pointer);
      return;
    }

    const selection = this.session.selection;
    const frame = selection.length > 0 ? selectionFrame(this.session.doc, selection) : undefined;
    const onFrame = frame && frameTargetAt(frame, pointer.page, this.host.zoom());
    if (frame && onFrame) {
      const ids = [...selection];
      this.state =
        onFrame.kind === 'resize'
          ? {
              kind: 'resize',
              frame,
              handle: onFrame.handle,
              ids,
              targets: this.targets(ids),
              gesture: this.session.beginGesture(transformNodes),
            }
          : {
              kind: 'rotate',
              frame,
              start: pointer.page,
              ids,
              gesture: this.session.beginGesture(transformNodes),
            };
      return;
    }

    const spacing = this.spacingTarget(pointer.page);
    if (spacing?.zone) {
      this.spacingShown = true;
      this.state = {
        kind: 'spacing',
        id: spacing.id,
        zone: spacing.zone,
        fields: [spacing.zone.field],
        start: pointer.page,
        gesture: undefined,
      };
      this.host.changed();
      return;
    }

    // El nombre de un marco de primer nivel lo elige (y arrastrarlo lo mueve), como en Figma.
    const titled = this.host.titleAt?.(pointer.page);
    if (titled !== undefined) {
      const wasSelected = selection.includes(titled);
      if (!pointer.shift && !wasSelected) this.session.select([titled]);
      this.state = {
        kind: 'press',
        start: pointer,
        target: titled,
        toggle: pointer.shift,
        wasSelected,
      };
      return;
    }

    const hit = this.hitAt(pointer.page)[0];
    const background =
      hit !== undefined ? this.frameBackground(hit, selection, pointer) : undefined;
    if (background !== undefined) {
      // El fondo de un marco de primer nivel con contenido es como el vacío: arrastrar dibuja
      // un rectángulo de selección entre sus hijos.
      if (!pointer.shift) this.session.clearSelection();
      this.state = {
        kind: 'marquee',
        start: pointer.page,
        base: pointer.shift ? [...selection] : [],
        scope: background,
        rect: { ...pointer.page, width: 0, height: 0 },
      };
      return;
    }
    if (hit !== undefined) {
      const target = clickTarget(this.session.doc, hit, selection, pointer.mod);
      const wasSelected = selection.includes(target);
      if (!pointer.shift && !wasSelected) this.session.select([target]);
      this.state = { kind: 'press', start: pointer, target, toggle: pointer.shift, wasSelected };
      return;
    }

    if (!pointer.shift) this.session.clearSelection();
    // Dentro de una sección, el rectángulo elige entre lo que tiene adentro.
    const scope = marqueeScope(this.session.doc, this.page, selection);
    this.state = {
      kind: 'marquee',
      start: pointer.page,
      base: pointer.shift ? [...selection] : [],
      scope: scope === this.page ? (this.sectionUnder(pointer.page, []) ?? scope) : scope,
      rect: { ...pointer.page, width: 0, height: 0 },
    };
  }

  pointerMove(pointer: PointerInfo): void {
    this.pointer = pointer.page;
    const state = this.state;
    switch (state.kind) {
      case 'idle':
        this.updateHover(pointer.page);
        return;
      case 'connector':
        this.connectors.move(pointer.page);
        return;
      case 'draw':
        this.drawing.move(pointer.page);
        return;
      case 'guide':
        this.updateGuide(state, pointer);
        return;
      case 'press':
        if (this.dragged(state.start.page, pointer.page)) this.startMove(state, pointer);
        return;
      case 'move':
        this.updateMove(state, pointer);
        return;
      case 'resize':
        this.updateResize(state, pointer);
        return;
      case 'rotate':
        state.gesture.update({
          ids: state.ids,
          matrix: rotateMatrix(state.frame, state.start, pointer.page, pointer.shift),
        });
        this.host.changed();
        return;
      case 'spacing':
        this.updateSpacing(state, pointer);
        return;
      case 'marquee':
        this.updateMarquee(state, pointer.page);
        return;
      case 'create':
        this.updateCreate(state, pointer);
        return;
    }
  }

  pointerUp(pointer: PointerInfo): void {
    const state = this.state;
    this.state = { kind: 'idle' };
    this.guides = [];
    this.measures = [];
    switch (state.kind) {
      case 'guide':
        this.finishGuide(state, pointer);
        break;
      case 'press': {
        const selection = this.session.selection;
        if (state.toggle) {
          this.session.select(
            state.wasSelected
              ? selection.filter((id) => id !== state.target)
              : [...selection, state.target],
          );
        } else if (state.wasSelected && selection.length > 1) {
          // Clic sin arrastrar sobre uno de varios seleccionados: queda solo ese.
          this.session.select([state.target]);
        }
        break;
      }
      case 'move':
      case 'resize':
      case 'rotate':
        state.gesture.commit();
        break;
      case 'spacing':
        if (state.gesture) state.gesture.commit();
        else this.host.editSpacing?.(state.zone.field);
        break;
      case 'create':
        this.finishCreate(state);
        break;
      case 'connector':
        this.connectors.finish();
        break;
      case 'draw':
        this.drawing.finish();
        break;
      default:
        break;
    }
    this.updateHover(pointer.page);
    this.host.changed();
  }

  /**
   * Doble clic: entra un nivel (selección profunda). Sobre un texto (el que ya está elegido,
   * o al que se llega bajando un nivel), empieza a editarlo con el cursor en ese punto.
   */
  doubleClick(pointer: PointerInfo): void {
    if (this.host.tool() !== 'move') return;
    const hit = this.hitAt(pointer.page)[0];
    if (hit === undefined) return;
    const doc = this.session.doc;
    const selection = this.session.selection;
    // Votando, cada clic ya votó: el doble clic no entra a escribir.
    if (this.host.votingOpen?.() && votable(doc, hit) !== undefined) return;
    // Doble clic en un conector: escribe el texto del medio (lo crea si no está).
    const connector =
      doc.typeOf(hit) === 'connector'
        ? hit
        : doc.parentOf(hit) !== undefined && doc.typeOf(doc.parentOf(hit) as NodeId) === 'connector'
          ? doc.parentOf(hit)
          : undefined;
    if (connector !== undefined && this.host.editText) {
      const label =
        connectorLabelOf(doc, connector) ??
        this.session.execute(addConnectorLabel, { id: connector });
      this.host.editText(label, { kind: 'end' });
      this.host.changed();
      return;
    }
    // Una nota adhesiva o una forma con texto se escriben directo con doble clic (FigJam).
    const content = boardTextOf(doc, hit);
    if (content !== undefined && this.host.editText) {
      this.host.editText(content, { kind: 'point', point: pointer.page });
      this.host.changed();
      return;
    }
    const target = enterTarget(doc, hit, selection);
    const editable =
      doc.typeOf(hit) === 'text' &&
      (target === hit || (target === undefined && selection.includes(hit)));
    const vectorTarget =
      doc.typeOf(hit) === 'vector' &&
      (target === hit || (target === undefined && selection.includes(hit)));
    if (editable && this.host.editText) {
      this.host.editText(hit, { kind: 'point', point: pointer.page });
    } else if (vectorTarget && this.host.editVector) {
      this.host.editVector(hit);
    } else if (target !== undefined) {
      this.session.select([target]);
    }
    this.host.changed();
  }

  /** Enter con un vector elegido: editar sus puntos (como en Figma). */
  editSelectedVector(): boolean {
    const [only, ...rest] = this.session.selection;
    if (only === undefined || rest.length > 0 || !this.host.editVector) return false;
    if (this.session.doc.typeOf(only) !== 'vector') return false;
    this.host.editVector(only);
    return true;
  }

  /** Ajusta un punto suelto (la pluma): guías inteligentes, de la página y píxeles enteros. */
  snapFree(point: Vec2): Vec2 {
    return this.snap(point, this.targets([])).point;
  }

  /** Contenedor de lo que se crea en un punto: el marco más profundo de abajo, o la página. */
  containerAt(point: Vec2): NodeId {
    return this.frameUnder(point, []) ?? this.page;
  }

  /** Enter con un texto elegido: editarlo con todo seleccionado (como en Figma). */
  /**
   * Clic derecho (H34): como en Figma, si lo que está bajo el puntero no estaba elegido, lo
   * elige; en el vacío quita la selección. Devuelve las capas bajo el puntero, de arriba hacia
   * abajo, para el submenú "Seleccionar capa".
   */
  contextSelect(point: Vec2): NodeId[] {
    if (this.busy) this.cancel();
    const hits = this.hitAt(point);
    const selection = this.session.selection;
    const titled = this.host.titleAt?.(point);
    const first = hits[0];
    const target =
      titled ??
      (first !== undefined ? clickTarget(this.session.doc, first, selection, false) : undefined);
    if (target === undefined) {
      this.session.clearSelection();
    } else if (!selection.includes(target)) {
      this.session.select([target]);
    }
    return hits;
  }

  editSelectedText(): boolean {
    const [only, ...rest] = this.session.selection;
    if (only === undefined || rest.length > 0 || !this.host.editText) return false;
    // Enter con una nota o una forma con texto elegida escribe en ella.
    const content = boardTextOf(this.session.doc, only);
    if (content !== undefined) {
      this.host.editText(content, { kind: 'end' });
      return true;
    }
    if (this.session.doc.typeOf(only) !== 'text') return false;
    this.host.editText(only, { kind: 'all' });
    return true;
  }

  /** Corta lo que esté en curso, dejando el documento como estaba (Esc). */
  cancel(): void {
    const state = this.state;
    this.state = { kind: 'idle' };
    this.guides = [];
    this.measures = [];
    if ('gesture' in state) state.gesture?.cancel();
    if (state.kind === 'connector') this.connectors.cancel();
    if (state.kind === 'draw') this.drawing.cancel();
    this.host.changed();
  }

  /** El puntero salió del lienzo. */
  leave(): void {
    this.connectors.clearHover();
    if (this.hover === undefined && !this.spacingShown) return;
    this.hover = undefined;
    this.spacingShown = false;
    this.spacingHover = undefined;
    this.host.changed();
  }

  // ── Teclado ──────────────────────────────────────────────────────────────────

  /** Empuja la selección (flechas): 1 px, o 10 con Mayús. */
  nudge(dx: number, dy: number): boolean {
    if (this.session.selection.length === 0 || this.busy) return false;
    // Dentro de un auto-layout la posición no se elige: las flechas cambian el orden.
    const ids = this.session.selection;
    if (stepsInLayout(this.session.doc, ids)) this.session.execute(stepInLayout, { ids, dx, dy });
    else this.session.execute(translateNodes, { dx, dy });
    return true;
  }

  /** Tab / Mayús+Tab: el hermano siguiente o el anterior (o el primero de la página). */
  selectSibling(direction: 1 | -1): void {
    const doc = this.session.doc;
    const current = this.session.selection[0];
    const parent = current === undefined ? this.page : (doc.parentOf(current) ?? this.page);
    const siblings = doc.childrenOf(parent);
    if (siblings.length === 0) return;
    // En el panel de capas lo de más arriba va primero: Tab baja por esa lista.
    const ordered = [...siblings].reverse();
    if (current === undefined) {
      this.session.select([(direction === 1 ? ordered[0] : ordered.at(-1)) as NodeId]);
      return;
    }
    const index = ordered.indexOf(current);
    this.session.select([ordered[(index + direction + ordered.length) % ordered.length] as NodeId]);
  }

  /** Enter: los hijos de lo seleccionado. */
  selectChildren(): void {
    const doc = this.session.doc;
    const children = this.session.selection.flatMap((id) => [...doc.childrenOf(id)]);
    if (children.length > 0) this.session.select(children);
  }

  /** Mayús+Enter: el contenedor de lo seleccionado. */
  selectParent(): void {
    const doc = this.session.doc;
    const parents = this.session.selection
      .map((id) => doc.parentOf(id))
      .filter((id): id is NodeId => id !== undefined && id !== this.page);
    if (parents.length > 0) this.session.select([...new Set(parents)]);
  }

  /** Ctrl/⌘+A: todo lo del nivel en el que se está trabajando. */
  selectAll(): void {
    const doc = this.session.doc;
    const scope = marqueeScope(doc, this.page, this.session.selection);
    this.session.select(doc.childrenOf(scope));
  }

  /** Enter con una herramienta de forma: crea la forma centrada en `center`. */
  createAt(center: Vec2): NodeId | undefined {
    const kind = CREATION_TOOLS[this.host.tool()];
    if (!kind) return undefined;
    const name = nextName(this.session, kind, this.host.label(kind));
    const size = DEFAULT_SIZES[kind];
    const corner = {
      x: Math.round(center.x - size.width / 2),
      y: Math.round(center.y - size.height / 2),
    };
    if (kind === 'section') {
      const parent = this.sectionUnder(center, []) ?? this.page;
      const toParent = invert(this.session.doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
      const rect = transformRect(toParent, { ...corner, ...size });
      const section = this.session.execute(createSection, { parent, rect, name });
      this.host.setTool('move');
      return section;
    }
    const parent = this.frameUnder(center, []) ?? this.page;
    if (kind === 'sticky' || kind === 'shapeWithText') {
      return this.createBoardPiece(kind, parent, { ...corner, ...size });
    }
    const id = this.session.execute(
      createNode,
      this.shapeArgs(kind, parent, name, { ...corner, ...size }, false),
    );
    this.host.setTool('move');
    if (kind === 'text') this.host.editText?.(id, { kind: 'end' });
    return id;
  }

  // ── Lo que se dibuja ─────────────────────────────────────────────────────────

  view(): InteractionView {
    const state = this.state;
    const doc = this.session.doc;
    const selection = this.session.selection;
    const showFrame =
      this.host.textEditing?.() === undefined &&
      this.host.vectorEditing?.() === undefined &&
      this.host.tool() === 'move' &&
      state.kind !== 'marquee' &&
      state.kind !== 'move' &&
      selection.length > 0;
    // Un conector se muestra por su línea y sus extremos, sin caja ni manijas.
    const onlyConnectors =
      selection.length > 0 &&
      selection.every((id) => doc.has(id) && doc.typeOf(id) === 'connector');
    const frame = showFrame && !onlyConnectors ? selectionFrame(doc, selection) : undefined;
    const zoom = this.host.zoom();
    return {
      hover:
        this.hover !== undefined &&
        !selection.includes(this.hover) &&
        doc.has(this.hover) &&
        doc.typeOf(this.hover) !== 'connector'
          ? outlineOf(doc, this.hover)
          : undefined,
      hoverId: this.hover,
      // Con un solo nodo, su contorno ya es el marco.
      frame: frame && selection.length > 1 ? frameCorners(frame) : undefined,
      handles: frame
        ? visibleHandles(frame, zoom).map((id) =>
            framePoint(frame, ...(HANDLES[id] as [number, number])),
          )
        : undefined,
      marquee: state.kind === 'marquee' ? state.rect : undefined,
      guides: this.guides,
      measures: this.measures,
      connectors: this.connectors.view(showFrame && state.kind !== 'connector'),
      spacing: showFrame ? this.spacingView() : undefined,
      cursor: this.cursor,
    };
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private hitAt(point: Vec2): NodeId[] {
    return hitTest(this.host.scene, this.page, point, HIT_SLOP / this.host.zoom());
  }

  private dragged(from: Vec2, to: Vec2): boolean {
    return Math.hypot(to.x - from.x, to.y - from.y) * this.host.zoom() > DRAG_SLOP;
  }

  private threshold(): number {
    return SNAP_DISTANCE / this.host.zoom();
  }

  private targets(exclude: readonly NodeId[]): Rect[] {
    return snapTargets(this.session.doc, this.page, this.host.view(), exclude);
  }

  /** Líneas a las que se ajusta: las guías de la página y las del marco bajo el puntero. */
  private lines(): { x: number[]; y: number[] } {
    const guides = this.pageGuides();
    const moving = 'ids' in this.state ? this.state.ids : [];
    const inside = this.pointer && this.host.guideLines?.(this.pointer, moving);
    return {
      x: [...guides.filter((g) => g.axis === 'x').map((g) => g.offset), ...(inside?.x ?? [])],
      y: [...guides.filter((g) => g.axis === 'y').map((g) => g.offset), ...(inside?.y ?? [])],
    };
  }

  private snap(point: Vec2, targets: readonly Rect[]) {
    return snapPoint(point, targets, { threshold: this.threshold(), lines: this.lines() });
  }

  // ── Guías de la página ───────────────────────────────────────────────────────

  private pageGuides(): readonly PageGuide[] {
    const page = this.session.doc.get(this.page);
    return page?.type === 'page' ? page.guides : [];
  }

  /** Guía bajo el punto (a 4 px de pantalla o menos). */
  private guideAt(point: Vec2): { axis: 'x' | 'y'; index: number } | undefined {
    const reach = HIT_SLOP / this.host.zoom();
    const guides = this.pageGuides();
    const index = guides.findIndex(
      (g) => Math.abs((g.axis === 'x' ? point.x : point.y) - g.offset) <= reach,
    );
    const guide = guides[index];
    return guide ? { axis: guide.axis, index } : undefined;
  }

  /**
   * Empieza a arrastrar una guía: una existente (`index`) o una nueva desde una regla
   * (`undefined`). Las guías se guardan en la página, así que es un gesto del documento.
   */
  startGuide(axis: 'x' | 'y', index: number | undefined, pointer: PointerInfo): void {
    if (this.busy) this.cancel();
    if (this.session.gestureActive) return;
    const before = this.pageGuides();
    this.state = {
      kind: 'guide',
      axis,
      index: index ?? before.length,
      before,
      gesture: this.session.beginGesture(updateNodes),
    };
    this.updateGuide(this.state as Extract<State, { kind: 'guide' }>, pointer);
  }

  private updateGuide(state: Extract<State, { kind: 'guide' }>, pointer: PointerInfo): void {
    // Las guías caen en píxeles enteros.
    const offset = Math.round(state.axis === 'x' ? pointer.page.x : pointer.page.y);
    const guides = [...state.before];
    guides[state.index] = { axis: state.axis, offset };
    state.gesture.update({ ids: [this.page], props: { guides } });
    this.cursor = state.axis === 'x' ? 'ew-resize' : 'ns-resize';
    this.host.changed();
  }

  private finishGuide(state: Extract<State, { kind: 'guide' }>, pointer: PointerInfo): void {
    // Soltada sobre una regla (o fuera de la vista): se borra.
    const view = this.host.view();
    const outside =
      this.host.overRuler?.(pointer.page) === true ||
      pointer.page.x < view.x ||
      pointer.page.y < view.y ||
      pointer.page.x > view.x + view.width ||
      pointer.page.y > view.y + view.height;
    if (!outside) {
      // La posición final es la del punto donde se suelta, aunque no haya llegado un movimiento.
      this.updateGuide(state, pointer);
      state.gesture.commit();
      return;
    }
    if (state.index >= state.before.length) {
      // Una guía nueva que vuelve a la regla: como si no se hubiera creado.
      state.gesture.cancel();
      return;
    }
    const guides = state.before.filter((_, i) => i !== state.index);
    state.gesture.update({ ids: [this.page], props: { guides } });
    state.gesture.commit();
  }

  /** Caja que envuelve a los nodos, en la página. */
  private boundsOf(ids: readonly NodeId[]): Rect | undefined {
    const doc = this.session.doc;
    return unionRects(
      ids
        .filter((id) => doc.has(id))
        .map((id) => doc.worldBounds(id))
        .filter((rect) => rect !== undefined),
    );
  }

  /**
   * Si el punto cae en el fondo de un marco de primer nivel que tiene contenido (no en uno
   * de sus hijos), ese marco: como en Figma, ahí se dibuja un rectángulo de selección en vez
   * de elegirlo. Un marco ya seleccionado se sigue pudiendo arrastrar desde su fondo; con
   * Ctrl/⌘ se elige como siempre.
   */
  private frameBackground(
    hit: NodeId,
    selection: readonly NodeId[],
    pointer: PointerInfo | undefined,
  ): NodeId | undefined {
    const doc = this.session.doc;
    if (pointer?.mod) return undefined;
    const parent = doc.parentOf(hit);
    const topLevel =
      parent === this.page || (parent !== undefined && doc.typeOf(parent) === 'section');
    if (!isFrameLike(doc.typeOf(hit)) || !topLevel) return undefined;
    if (doc.childrenOf(hit).length === 0 || selection.includes(hit)) return undefined;
    return hit;
  }

  /**
   * Marco más profundo bajo el punto, que no sea parte de `exclude`; si no hay, la sección más
   * profunda (lo que se suelta en una sección queda adentro). Una sección que se mueve solo
   * entra en otra sección, nunca en un marco.
   */
  private frameUnder(point: Vec2, exclude: readonly NodeId[]): NodeId | undefined {
    const doc = this.session.doc;
    const excluded = new Set(exclude);
    const allowed = (id: NodeId) =>
      !excluded.has(id) && !doc.ancestors(id).some((ancestor) => excluded.has(ancestor));
    if (!exclude.some((id) => doc.typeOf(id) === 'section')) {
      const frame = hitTest(this.host.scene, this.page, point).find(
        (id) =>
          (doc.typeOf(id) === 'frame' ||
            doc.typeOf(id) === 'component' ||
            doc.typeOf(id) === 'componentSet') &&
          allowed(id),
      );
      if (frame !== undefined) return frame;
    }
    return this.sectionUnder(point, exclude);
  }

  /** Sección más profunda bajo el punto, que no sea parte de `exclude`. */
  private sectionUnder(point: Vec2, exclude: readonly NodeId[]): NodeId | undefined {
    const doc = this.session.doc;
    const excluded = new Set(exclude);
    return sectionsAt(this.host.scene, this.page, point).find(
      (id) => !excluded.has(id) && !doc.ancestors(id).some((ancestor) => excluded.has(ancestor)),
    );
  }

  // ── Espacios del auto-layout ─────────────────────────────────────────────────

  /** El marco con auto-layout elegido, si sus espacios se pueden tocar en el lienzo. */
  private spacingFrame():
    | { id: NodeId; size: Size; toPage: Matrix; zones: SpacingZone[] }
    | undefined {
    const [id, ...rest] = this.session.selection;
    const { doc, readOnly } = this.session;
    if (id === undefined || rest.length > 0 || readOnly || !doc.has(id)) return undefined;
    const node = doc.require(id);
    if (!('size' in node) || ('locked' in node && node.locked)) return undefined;
    if (!roomForSpacing(node.size, this.host.zoom())) return undefined;
    const zones = spacingZones(doc, id);
    const { size } = node;
    return zones.length > 0 ? { id, size, toPage: doc.worldTransform(id), zones } : undefined;
  }

  /** Qué hay bajo el punto: el marco (adentro) y, si toca una manija, su zona. */
  private spacingTarget(point: Vec2): { id: NodeId; zone: SpacingZone | undefined } | undefined {
    if (this.host.textEditing?.() !== undefined || this.host.vectorEditing?.() !== undefined) {
      return undefined;
    }
    const frame = this.spacingFrame();
    const back = frame && invert(frame.toPage);
    if (!frame || !back) return undefined;
    const local = applyToPoint(back, point);
    const { size } = frame;
    const inside = local.x >= 0 && local.y >= 0 && local.x <= size.width && local.y <= size.height;
    if (!inside) return undefined;
    return { id: frame.id, zone: spacingAt(frame.zones, local, this.host.zoom()) };
  }

  private updateSpacing(state: Extract<State, { kind: 'spacing' }>, pointer: PointerInfo): void {
    if (!state.gesture && !this.dragged(state.start, pointer.page)) return;
    state.gesture ??= this.session.beginGesture(patchLayout);
    const back = invert(this.session.doc.worldTransform(state.id));
    if (!back) return;
    const from = applyToPoint(back, state.start);
    const to = applyToPoint(back, pointer.page);
    const delta = state.zone.axis === 'x' ? to.x - from.x : to.y - from.y;
    const { patch } = spacingPatch(state.zone, delta, pointer);
    state.fields = Object.keys((patch.padding as object | undefined) ?? patch);
    state.gesture.update({ ids: [state.id], key: 'layout', patch });
    this.host.changed();
  }

  private spacingView(): SpacingView | undefined {
    const state = this.state.kind === 'spacing' ? this.state : undefined;
    if (!this.spacingShown || (this.state.kind !== 'idle' && !state)) return undefined;
    const frame = this.spacingFrame();
    if (!frame) return undefined;
    const zoom = this.host.zoom();
    const page = (point: Vec2) => applyToPoint(frame.toPage, point);
    const key = state?.zone.key ?? this.spacingHover;
    const active = frame.zones.find((zone) => zone.key === key);
    // Todos los espacios iguales cambian juntos: se marcan todos.
    const fields = state?.fields ?? (active ? [active.field] : []);
    const middle = active && spacingHandle(active, zoom);
    return {
      handles: frame.zones.map((zone) => {
        const [from, to] = spacingHandle(zone, zoom);
        return [page(from), page(to)] as const;
      }),
      zones: frame.zones
        .filter((zone) => fields.includes(zone.field))
        .map((zone) => zoneCorners(zone, frame.toPage)),
      label:
        active && middle
          ? {
              // Al lado de la manija, para no taparla.
              at: page(
                active.axis === 'x'
                  ? { x: middle[0].x, y: middle[1].y + 14 / zoom }
                  : { x: middle[1].x + 20 / zoom, y: middle[0].y },
              ),
              value: active.value,
            }
          : undefined,
    };
  }

  private updateHover(point: Vec2): void {
    if (this.host.tool() !== 'connector') this.connectors.clearHover();
    const spacing = this.host.tool() === 'move' ? this.spacingTarget(point) : undefined;
    const selection = this.session.selection;
    let cursor = 'default';
    let hover: NodeId | undefined;
    if (this.host.tool() === 'move') {
      const frame = selection.length > 0 ? selectionFrame(this.session.doc, selection) : undefined;
      const onFrame = frame && frameTargetAt(frame, point, this.host.zoom());
      const guide = this.guideAt(point);
      if (frame && onFrame) {
        cursor = onFrame.kind === 'resize' ? resizeCursor(frame, onFrame.handle) : ROTATE_CURSOR;
      } else if (guide) {
        cursor = guide.axis === 'x' ? 'ew-resize' : 'ns-resize';
      } else if (spacing?.zone) {
        cursor = spacing.zone.axis === 'x' ? 'ew-resize' : 'ns-resize';
      } else {
        const titled = this.host.titleAt?.(point);
        const hit = titled === undefined ? this.hitAt(point)[0] : undefined;
        if (titled !== undefined) hover = titled;
        else if (hit !== undefined && !this.frameBackground(hit, selection, undefined)) {
          hover = clickTarget(this.session.doc, hit, selection, false);
        }
      }
    } else if (CREATION_TOOLS[this.host.tool()]) {
      cursor = 'crosshair';
    } else if (this.host.tool() === 'connector') {
      cursor = 'crosshair';
      this.connectors.hoverAt(point);
    } else if (this.host.tool() === 'marker' || this.host.tool() === 'stamp') {
      cursor = 'crosshair';
    }
    const shown = spacing !== undefined;
    const over = spacing?.zone?.key;
    if (
      hover !== this.hover ||
      cursor !== this.cursor ||
      shown !== this.spacingShown ||
      over !== this.spacingHover
    ) {
      this.hover = hover;
      this.cursor = cursor;
      this.spacingShown = shown;
      this.spacingHover = over;
      this.host.changed();
    }
  }

  private startMove(state: Extract<State, { kind: 'press' }>, pointer: PointerInfo): void {
    const doc = this.session.doc;
    if (!this.session.selection.includes(state.target)) {
      this.session.select(
        state.toggle ? [...this.session.selection, state.target] : [state.target],
      );
    }
    const ids = [...this.session.selection];
    const box = unionRects(
      ids.map((id) => doc.worldBounds(id)).filter((rect) => rect !== undefined),
    ) ?? { ...state.start.page, width: 0, height: 0 };
    this.hover = undefined;
    this.state = {
      kind: 'move',
      start: state.start,
      ids,
      box,
      targets: this.targets(ids),
      gesture: this.session.beginGesture(dragNodes),
    };
    this.updateMove(this.state as Extract<State, { kind: 'move' }>, pointer);
  }

  private updateMove(state: Extract<State, { kind: 'move' }>, pointer: PointerInfo): void {
    let dx = pointer.page.x - state.start.page.x;
    let dy = pointer.page.y - state.start.page.y;
    // Con Mayús, solo en horizontal o en vertical.
    if (pointer.shift) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const moved = { ...state.box, x: state.box.x + dx, y: state.box.y + dy };
    const snap = snapRect(moved, state.targets, {
      threshold: this.threshold(),
      lines: this.lines(),
    });
    dx += pointer.shift && dx === 0 ? 0 : snap.dx;
    dy += pointer.shift && dy === 0 ? 0 : snap.dy;
    this.guides = snap.guides;
    this.measures = measureGaps(
      { ...state.box, x: state.box.x + dx, y: state.box.y + dy },
      state.targets,
    );

    const doc = this.session.doc;
    const parentNow = doc.parentOf(state.ids[0] as NodeId);
    const inGroup = parentNow !== undefined && isGroupLike(doc.typeOf(parentNow));
    const parent = inGroup ? undefined : (this.frameUnder(pointer.page, state.ids) ?? this.page);
    state.gesture.update({ ids: state.ids, dx, dy, duplicate: pointer.alt, parent });
    this.host.changed();
  }

  private updateResize(state: Extract<State, { kind: 'resize' }>, pointer: PointerInfo): void {
    let point = pointer.page;
    // Las guías solo tienen sentido si el marco no está rotado.
    const angle = frameAngle(state.frame);
    if (Math.abs(Math.sin(angle * 2)) < 1e-9) {
      const [fx, fy] = HANDLES[state.handle];
      const snapped = snapPoint(point, state.targets, {
        threshold: this.threshold(),
        axes: { x: fx !== 0.5, y: fy !== 0.5 },
        lines: this.lines(),
      });
      point = snapped.point;
      this.guides = snapped.guides;
    }
    state.gesture.update({
      ids: state.ids,
      matrix: resizeMatrix(state.frame, state.handle, point, {
        proportional: pointer.shift,
        fromCenter: pointer.alt,
      }),
    });
    const box = this.boundsOf(state.ids);
    this.measures = box ? measureGaps(box, state.targets) : [];
    this.host.changed();
  }

  private updateMarquee(state: Extract<State, { kind: 'marquee' }>, point: Vec2): void {
    const rect = {
      x: Math.min(state.start.x, point.x),
      y: Math.min(state.start.y, point.y),
      width: Math.abs(point.x - state.start.x),
      height: Math.abs(point.y - state.start.y),
    };
    state.rect = rect;
    const doc = this.session.doc;
    const touched = doc.childrenOf(state.scope).filter((id) => {
      const node = doc.require(id);
      if (('visible' in node && !node.visible) || ('locked' in node && node.locked)) return false;
      const box = doc.worldBounds(id);
      if (box === undefined) return false;
      // Una sección solo entra si el rectángulo la cubre entera (si no, se elige al arrastrar
      // dentro de ella).
      if (node.type === 'section') {
        return (
          box.x >= rect.x &&
          box.y >= rect.y &&
          box.x + box.width <= rect.x + rect.width &&
          box.y + box.height <= rect.y + rect.height
        );
      }
      return rectsIntersect(box, rect);
    });
    const next = [...new Set([...state.base, ...touched])];
    this.session.select(next);
    this.host.changed();
  }

  private updateCreate(state: Extract<State, { kind: 'create' }>, pointer: PointerInfo): void {
    if (!state.gesture && !this.dragged(state.start, pointer.page)) return;
    const snapped = this.snap(pointer.page, state.targets);
    this.guides = snapped.guides;
    let { x, y } = snapped.point;
    if (pointer.shift) {
      const side = Math.max(Math.abs(x - state.start.x), Math.abs(y - state.start.y));
      x = state.start.x + Math.sign(x - state.start.x || 1) * side;
      y = state.start.y + Math.sign(y - state.start.y || 1) * side;
    }
    let left = Math.min(state.start.x, x);
    let top = Math.min(state.start.y, y);
    let width = Math.abs(x - state.start.x);
    let height = Math.abs(y - state.start.y);
    if (pointer.alt) {
      left = state.start.x - width;
      top = state.start.y - height;
      width *= 2;
      height *= 2;
    }
    state.gesture ??= this.session.beginGesture(createNode);
    if (state.kindOf === 'line') {
      // Una línea va del punto de partida al puntero (con Mayús, de a 45°), como en Figma.
      let angle = Math.atan2(snapped.point.y - state.start.y, snapped.point.x - state.start.x);
      if (pointer.shift) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      const length = Math.hypot(snapped.point.x - state.start.x, snapped.point.y - state.start.y);
      const args = this.shapeArgs(
        'line',
        state.parent,
        state.name,
        { x: state.start.x, y: state.start.y, width: length, height: 0 },
        true,
      );
      const props = args.props as { transform: Matrix };
      props.transform = multiply(props.transform, rotation(angle)) as Matrix;
      state.gesture.update(args);
      this.host.changed();
      return;
    }
    state.gesture.update(
      this.shapeArgs(
        state.kindOf,
        state.parent,
        state.name,
        { x: left, y: top, width, height },
        true,
      ),
    );
    this.measures = measureGaps({ x: left, y: top, width, height }, state.targets);
    this.host.changed();
  }

  private finishCreate(state: Extract<State, { kind: 'create' }>): void {
    if (state.kindOf === 'section') {
      this.finishSection(state);
      return;
    }
    if (state.kindOf === 'sticky' || state.kindOf === 'shapeWithText') {
      this.finishBoardPiece(state);
      return;
    }
    if (state.gesture) {
      state.gesture.commit();
      const created = this.session.selection[0];
      if (state.kindOf === 'text' && created !== undefined) {
        this.host.setTool('move');
        this.host.editText?.(created, { kind: 'end' });
        return;
      }
    } else {
      // Un clic sin arrastrar: la forma con su tamaño por defecto, desde ese punto.
      const size = DEFAULT_SIZES[state.kindOf];
      this.session.execute(
        createNode,
        this.shapeArgs(
          state.kindOf,
          state.parent,
          state.name,
          { x: Math.round(state.start.x), y: Math.round(state.start.y), ...size },
          false,
        ),
      );
      const created = this.session.selection[0];
      if (state.kindOf === 'text' && created !== undefined) {
        this.host.setTool('move');
        this.host.editText?.(created, { kind: 'end' });
        return;
      }
    }
    this.host.setTool('move');
  }

  /**
   * Una sección se dibuja como cualquier forma, pero al soltar se crea con `createSection`, que
   * además adopta lo que quedó entero adentro: todo en un solo paso del historial.
   */
  private finishSection(state: Extract<State, { kind: 'create' }>): void {
    const doc = this.session.doc;
    let rect: Rect;
    if (state.gesture) {
      const created = this.session.selection[0];
      const box = created === undefined ? undefined : doc.worldBounds(created);
      state.gesture.cancel();
      rect = box ?? { ...state.start, ...DEFAULT_SIZES.section };
    } else {
      rect = {
        x: Math.round(state.start.x),
        y: Math.round(state.start.y),
        ...DEFAULT_SIZES.section,
      };
    }
    const toParent = invert(doc.worldTransform(state.parent)) ?? [1, 0, 0, 1, 0, 0];
    const local = transformRect(toParent, rect);
    this.session.execute(createSection, { parent: state.parent, rect: local, name: state.name });
    this.host.setTool('move');
  }

  /**
   * Una nota adhesiva o una forma con texto: con un clic, centrada en el puntero (como en
   * FigJam); arrastrando, del tamaño dibujado. Queda lista para escribir.
   */
  private finishBoardPiece(state: Extract<State, { kind: 'create' }>): void {
    const kind = state.kindOf as 'sticky' | 'shapeWithText';
    const doc = this.session.doc;
    const size = DEFAULT_SIZES[kind];
    let rect: Rect;
    if (state.gesture) {
      const created = this.session.selection[0];
      const box = created === undefined ? undefined : doc.worldBounds(created);
      state.gesture.cancel();
      rect = box ?? { ...state.start, ...size };
    } else {
      rect = { x: state.start.x - size.width / 2, y: state.start.y - size.height / 2, ...size };
    }
    this.createBoardPiece(kind, state.parent, rect);
  }

  /** Crea una nota o una forma con texto que ocupa `rect` (en la página) y empieza a escribir. */
  private createBoardPiece(kind: 'sticky' | 'shapeWithText', parent: NodeId, rect: Rect): NodeId {
    const doc = this.session.doc;
    const toParent = invert(doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
    const local = transformRect(toParent, rect);
    const id =
      kind === 'sticky'
        ? this.session.execute(createSticky, {
            parent,
            x: local.x,
            y: local.y,
            width: Math.max(local.width, 120),
            author: this.host.authorName?.() ?? '',
          })
        : this.session.execute(createShapeWithText, {
            parent,
            x: local.x,
            y: local.y,
            width: Math.max(local.width, 40),
            height: Math.max(local.height, 40),
            shape: this.host.shapeKind?.() ?? 'square',
          });
    this.host.setTool('move');
    const content = boardTextOf(doc, id);
    if (content !== undefined) this.host.editText?.(content, { kind: 'end' });
    return id;
  }

  /** Datos de una forma nueva que ocupa `rect` (en la página) dentro de `parent`. */
  private shapeArgs(
    kind: CreatableKind,
    parent: NodeId,
    name: string,
    rect: Rect,
    dragged: boolean,
  ): CreateNodeArgs {
    // Con edición en el lienzo, un texto nuevo empieza vacío y se escribe enseguida.
    const base = creationArgs(kind, 0, 0, name, this.host.editText ? '' : this.host.defaultText());
    const toParent = invert(this.session.doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
    const transform = multiply(toParent, translation(rect.x, rect.y));
    return {
      ...base,
      parent,
      props: {
        ...base.props,
        transform: [...transform] as [number, number, number, number, number, number],
        size: { width: rect.width, height: rect.height },
        // Un texto dibujado arrastrando tiene ancho fijo.
        ...(kind === 'text' && dragged ? { autoResize: 'none' as const } : {}),
        // Un texto o una línea nuevos se leen sobre lo que tienen detrás (no negro sobre el
        // lienzo oscuro).
        ...(kind === 'text'
          ? { fills: [{ type: 'solid' as const, color: readableInk(this.session, parent) }] }
          : {}),
        ...(kind === 'line'
          ? { strokes: [{ type: 'solid' as const, color: readableInk(this.session, parent) }] }
          : {}),
        ...(kind === 'shapeWithText' ? { shape: this.host.shapeKind?.() ?? 'square' } : {}),
      },
    } as CreateNodeArgs;
  }
}

/** La nota o forma con texto que contiene al nodo (o el nodo), si la hay: lo que se vota. */
function votable(doc: Session['doc'], id: NodeId): NodeId | undefined {
  for (
    let current: NodeId | undefined = id;
    current !== undefined;
    current = doc.parentOf(current)
  ) {
    const type = doc.typeOf(current);
    if (type === 'sticky' || type === 'shapeWithText') return current;
  }
  return undefined;
}

/**
 * El texto que se escribe en la nota adhesiva o la forma con texto que contiene al nodo (o que
 * es el nodo), si lo hay.
 */
function boardTextOf(doc: Session['doc'], id: NodeId): NodeId | undefined {
  for (
    let current: NodeId | undefined = id;
    current !== undefined;
    current = doc.parentOf(current)
  ) {
    const type = doc.typeOf(current);
    if (type === 'sticky') return stickyParts(doc, current)?.content;
    if (type === 'shapeWithText') return shapeTextOf(doc, current);
  }
  return undefined;
}
