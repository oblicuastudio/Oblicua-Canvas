import {
  anchorPoints,
  applyToPoint,
  type ConnectorEndInput,
  type ConnectorSide,
  type CreateConnectorArgs,
  connectable,
  createConnector,
  type Gesture,
  invert,
  type NodeId,
  type Session,
  type UpdateNodesArgs,
  updateNodes,
  type Vec2,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { connectorPolyline } from '@oblicua-canvas/renderer';

/** Distancia a un anclaje para pegarse a ese lado, en píxeles de pantalla. */
const ANCHOR_SNAP = 16;
/** Distancia a un extremo del conector elegido para arrastrarlo, en píxeles de pantalla. */
const END_GRAB = 9;
/** Píxeles que hay que arrastrar para que sea un conector y no un clic. */
const DRAG_SLOP = 4;

export interface ConnectorToolHost {
  readonly session: Session;
  zoom(): number;
  /** Lo que hay bajo el punto, de arriba hacia abajo. */
  hitAt(point: Vec2): NodeId[];
  changed(): void;
  /** Al terminar un conector se vuelve a Mover. */
  done(): void;
}

/** Lo que dibuja la herramienta, en coordenadas de la página. */
export interface ConnectorView {
  paths: Vec2[][];
  anchors: Vec2[];
  active: Vec2 | undefined;
  endpoints: Vec2[];
}

interface Target {
  node: NodeId;
  side: ConnectorSide | 'auto';
  anchor: Vec2 | undefined;
}

type Drag =
  | {
      kind: 'create';
      start: ConnectorEndInput;
      from: Vec2;
      moved: boolean;
      gesture: Gesture<CreateConnectorArgs>;
    }
  | {
      kind: 'end';
      id: NodeId;
      which: 'start' | 'end';
      gesture: Gesture<UpdateNodesArgs>;
    };

/**
 * Herramienta Conector (X) y arrastre de los extremos de un conector (ADR 0065), como en
 * FigJam: al pasar sobre un objeto aparecen sus cuatro anclajes; se arrastra desde un objeto
 * (o un punto) hasta otro. Cerca de un anclaje se pega a ese lado; si no, al lado que mira al
 * otro extremo.
 */
export class ConnectorTool {
  private hover: Target | undefined;
  private drag: Drag | undefined;
  private readonly host: ConnectorToolHost;

  constructor(host: ConnectorToolHost) {
    this.host = host;
  }

  get dragging(): boolean {
    return this.drag !== undefined;
  }

  /** Con la herramienta Conector y sin arrastrar: los anclajes del objeto bajo el puntero. */
  hoverAt(point: Vec2): void {
    const next = this.targetAt(point, undefined);
    if (next?.node !== this.hover?.node || next?.anchor !== this.hover?.anchor) {
      this.hover = next;
      this.host.changed();
    }
  }

  clearHover(): void {
    if (!this.hover) return;
    this.hover = undefined;
    this.host.changed();
  }

  /** Empieza un conector desde el punto (pegado al objeto que haya debajo). */
  begin(point: Vec2): void {
    const session = this.host.session;
    const target = this.targetAt(point, undefined);
    const start: ConnectorEndInput = target
      ? { node: target.node, side: target.side, position: target.anchor ?? point }
      : { position: point };
    this.drag = {
      kind: 'create',
      start,
      from: point,
      moved: false,
      gesture: session.beginGesture(createConnector),
    };
    this.host.changed();
  }

  /**
   * Con un solo conector elegido, si el punto toca uno de sus extremos, empieza a arrastrarlo.
   * Devuelve si lo hizo.
   */
  grabEnd(point: Vec2): boolean {
    const session = this.host.session;
    const [only, ...rest] = session.selection;
    if (only === undefined || rest.length > 0 || session.doc.typeOf(only) !== 'connector') {
      return false;
    }
    const reach = END_GRAB / this.host.zoom();
    for (const which of ['start', 'end'] as const) {
      const end = endOnPage(session, only, which);
      if (Math.hypot(end.x - point.x, end.y - point.y) <= reach) {
        this.drag = { kind: 'end', id: only, which, gesture: session.beginGesture(updateNodes) };
        return true;
      }
    }
    return false;
  }

  move(point: Vec2): void {
    const drag = this.drag;
    if (!drag) return;
    const session = this.host.session;
    if (drag.kind === 'create') {
      if (!drag.moved) {
        const distance = Math.hypot(point.x - drag.from.x, point.y - drag.from.y);
        if (distance * this.host.zoom() < DRAG_SLOP) return;
        drag.moved = true;
      }
      const target = this.targetAt(point, drag.start.node);
      this.hover = target;
      drag.gesture.update({
        parent: session.currentPage,
        start: drag.start,
        end: this.endFor(target, point, session.currentPage),
      });
    } else {
      const own = session.doc.require(drag.id) as NodePropsOf<'connector'>;
      const other = drag.which === 'start' ? own.end.node : own.start.node;
      const target = this.targetAt(point, other, drag.id);
      this.hover = target;
      const parent = session.doc.parentOf(drag.id) ?? session.currentPage;
      drag.gesture.update({
        ids: [drag.id],
        props: { [drag.which]: toEnd(this.endFor(target, point, parent)) },
      });
    }
    this.host.changed();
  }

  /** Suelta: un conector sin arrastrar no se crea. */
  finish(): void {
    const drag = this.drag;
    this.drag = undefined;
    this.hover = undefined;
    if (!drag) return;
    if (drag.kind === 'create') {
      if (drag.moved) {
        drag.gesture.commit();
        this.host.done();
      } else drag.gesture.cancel();
    } else drag.gesture.commit();
    this.host.changed();
  }

  cancel(): void {
    const drag = this.drag;
    this.drag = undefined;
    this.hover = undefined;
    drag?.gesture.cancel();
  }

  /** Anclajes, el anclaje activo, las líneas resaltadas y los extremos del elegido. */
  view(showEnds: boolean): ConnectorView {
    const session = this.host.session;
    const doc = session.doc;
    const paths: Vec2[][] = [];
    const endpoints: Vec2[] = [];
    for (const id of session.selection) {
      if (!doc.has(id) || doc.typeOf(id) !== 'connector') continue;
      paths.push(pathOnPage(session, id));
      if (showEnds && session.selection.length === 1) {
        endpoints.push(endOnPage(session, id, 'start'), endOnPage(session, id, 'end'));
      }
    }
    const box =
      this.hover && doc.has(this.hover.node) ? doc.worldBounds(this.hover.node) : undefined;
    return {
      paths,
      anchors: box ? anchorPoints(box).map((anchor) => anchor.point) : [],
      active: this.hover?.anchor,
      endpoints,
    };
  }

  /** El objeto que recibiría un extremo en el punto, y el anclaje si está cerca de uno. */
  private targetAt(point: Vec2, exclude: NodeId | undefined, self?: NodeId): Target | undefined {
    const doc = this.host.session.doc;
    for (const hit of this.host.hitAt(point)) {
      const node = boardRoot(doc, hit);
      if (node === exclude || node === self || !connectable(doc, node)) continue;
      const box = doc.worldBounds(node);
      if (!box) continue;
      const reach = ANCHOR_SNAP / this.host.zoom();
      const near = anchorPoints(box).find(
        (anchor) => Math.hypot(anchor.point.x - point.x, anchor.point.y - point.y) <= reach,
      );
      return { node, side: near?.side ?? 'auto', anchor: near?.point };
    }
    return undefined;
  }

  /** El extremo para el punto: pegado al objeto, o suelto (en el espacio de `parent`). */
  private endFor(target: Target | undefined, point: Vec2, parent: NodeId): ConnectorEndInput {
    const doc = this.host.session.doc;
    const toParent = invert(doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
    const local = applyToPoint(toParent, target?.anchor ?? point);
    return target ? { node: target.node, side: target.side, position: local } : { position: local };
  }
}

const toEnd = (input: ConnectorEndInput) => ({
  ...(input.node ? { node: input.node } : {}),
  side: input.side ?? 'auto',
  position: input.position,
});

/**
 * La pieza a la que se pega un extremo: la nota o forma que contiene lo tocado (su texto
 * cuenta como ella), o lo tocado mismo. El texto de un conector no recibe conectores.
 */
function boardRoot(doc: Session['doc'], id: NodeId): NodeId {
  const parent = doc.parentOf(id);
  if (parent !== undefined) {
    const type = doc.typeOf(parent);
    if (type === 'sticky' || type === 'shapeWithText' || type === 'connector') return parent;
  }
  return id;
}

function endOnPage(session: Session, id: NodeId, which: 'start' | 'end'): Vec2 {
  const doc = session.doc;
  const node = doc.require(id) as NodePropsOf<'connector'>;
  const parent = doc.parentOf(id);
  return parent === undefined
    ? node[which].position
    : applyToPoint(doc.worldTransform(parent), node[which].position);
}

function pathOnPage(session: Session, id: NodeId): Vec2[] {
  const doc = session.doc;
  const node = doc.require(id) as NodePropsOf<'connector'>;
  const transform = doc.worldTransform(id);
  return connectorPolyline(node).map((point) => applyToPoint(transform, point));
}
