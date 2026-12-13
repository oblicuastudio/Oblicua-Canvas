import {
  type DeleteNodesArgs,
  deleteNodes,
  type Gesture,
  type NodeId,
  type Session,
  type Stamp,
  type Vec2,
} from '@oblicua-canvas/core';
import {
  type CreateFreehandArgs,
  createFreehand,
  createStamp,
  freehandKind,
} from '@oblicua-canvas/vector';

/** Radio del borrador, en píxeles de pantalla. */
const ERASER_RADIUS = 8;
/** Separación mínima entre puntos de un trazo, en píxeles de pantalla. */
const MIN_STEP = 1.5;

export interface DrawSettings {
  mode: 'marker' | 'highlighter' | 'eraser';
  color: { r: number; g: number; b: number; a: number };
  weight: number;
}

export interface DrawToolHost {
  readonly session: Session;
  zoom(): number;
  /** Lo que hay bajo el punto con cierta tolerancia (en la página), de arriba hacia abajo. */
  hitAt(point: Vec2, tolerance: number): NodeId[];
  changed(): void;
  settings(): DrawSettings;
  stamp(): Stamp;
  authorName(): string;
  /** Una reacción: vuela desde el punto y desaparece (no se guarda). */
  react(stamp: Stamp, point: Vec2): void;
}

type Drag =
  | { kind: 'draw'; points: Vec2[]; settings: DrawSettings; gesture: Gesture<CreateFreehandArgs> }
  | { kind: 'erase'; ids: NodeId[]; last: Vec2; gesture: Gesture<DeleteNodesArgs> };

/**
 * Lapicera, resaltador, borrador y sellos de la Pizarra (ADR 0066), como en FigJam. Cada trazo
 * (o cada pasada del borrador) es un solo paso del historial; la herramienta sigue elegida.
 */
export class DrawTool {
  private drag: Drag | undefined;
  private readonly host: DrawToolHost;

  constructor(host: DrawToolHost) {
    this.host = host;
  }

  get dragging(): boolean {
    return this.drag !== undefined;
  }

  /** Lapicera: empieza un trazo o una pasada del borrador. */
  begin(point: Vec2): void {
    const settings = this.host.settings();
    const session = this.host.session;
    if (settings.mode === 'eraser') {
      this.drag = {
        kind: 'erase',
        ids: [],
        last: point,
        gesture: session.beginGesture(deleteNodes),
      };
      this.erase(point);
      return;
    }
    this.drag = {
      kind: 'draw',
      points: [point],
      settings,
      gesture: session.beginGesture(createFreehand),
    };
    this.update();
  }

  move(point: Vec2): void {
    const drag = this.drag;
    if (!drag) return;
    if (drag.kind === 'erase') {
      this.erase(point);
      return;
    }
    const last = drag.points[drag.points.length - 1] as Vec2;
    if (Math.hypot(point.x - last.x, point.y - last.y) * this.host.zoom() < MIN_STEP) return;
    drag.points.push(point);
    this.update();
  }

  finish(): void {
    const drag = this.drag;
    this.drag = undefined;
    if (!drag) return;
    if (drag.kind === 'erase' && drag.ids.length === 0) drag.gesture.cancel();
    else drag.gesture.commit();
    this.host.changed();
  }

  cancel(): void {
    const drag = this.drag;
    this.drag = undefined;
    drag?.gesture.cancel();
  }

  /** Sello: lo pone en el punto; con Mayús, lanza una reacción en su lugar. */
  stampAt(point: Vec2, reaction: boolean): void {
    const stamp = this.host.stamp();
    if (reaction) {
      this.host.react(stamp, point);
      return;
    }
    const session = this.host.session;
    // Sobre una nota o forma, el sello queda pegado a ella (la sigue al moverla).
    const doc = session.doc;
    const on = this.host
      .hitAt(point, 2 / this.host.zoom())
      .map((id) => pieceOf(doc, id))
      .find((id) => id !== undefined);
    session.execute(createStamp, {
      parent: session.currentPage,
      x: point.x,
      y: point.y,
      stamp,
      author: this.host.authorName(),
      ...(on ? { on } : {}),
    });
    this.host.changed();
  }

  private update(): void {
    const drag = this.drag;
    if (drag?.kind !== 'draw') return;
    const session = this.host.session;
    const { settings } = drag;
    drag.gesture.update({
      parent: session.currentPage,
      points: drag.points,
      kind: settings.mode === 'highlighter' ? 'highlighter' : 'marker',
      color: settings.color,
      weight: settings.weight,
      tolerance: 0.75 / this.host.zoom(),
    });
    this.host.changed();
  }

  /**
   * Borra los trazos de la lapicera o el resaltador que toca el tramo desde el punto anterior
   * (se recorre de a medio radio: un movimiento rápido no saltea trazos).
   */
  private erase(point: Vec2): void {
    const drag = this.drag;
    if (drag?.kind !== 'erase') return;
    const doc = this.host.session.doc;
    const radius = ERASER_RADIUS / this.host.zoom();
    const from = drag.last;
    drag.last = point;
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(point.x - from.x, point.y - from.y) / (radius / 2)),
    );
    const hits = new Set<NodeId>();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const at = { x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t };
      for (const id of this.host.hitAt(at, radius)) {
        if (!drag.ids.includes(id) && doc.has(id) && freehandKind(doc.require(id))) hits.add(id);
      }
    }
    if (hits.size === 0) return;
    drag.ids.push(...hits);
    drag.gesture.update({ ids: [...drag.ids] });
    this.host.changed();
  }
}

/** La nota o forma con texto que contiene al nodo (o el nodo), si la hay. */
function pieceOf(doc: Session['doc'], id: NodeId): NodeId | undefined {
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
