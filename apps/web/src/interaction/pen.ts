import {
  applyToPoint,
  applyToVector,
  createNode,
  deleteNodes,
  type Gesture,
  invert,
  type Matrix,
  type NodeId,
  type Session,
  type Vec2,
} from '@oblicua-canvas/core';
import type { VectorNetwork } from '@oblicua-canvas/format';
import type { OverlayVectorEdit } from '@oblicua-canvas/renderer';
import {
  addRegion,
  addSegment,
  addVertex,
  networkOutline,
  type SetVectorNetworkArgs,
  setVectorNetwork,
  transformPath,
} from '@oblicua-canvas/vector';

/** Lo que la pluma necesita del lienzo. */
export interface PenHost {
  readonly session: Session;
  zoom(): number;
  /** Ajusta un punto (guías, píxeles enteros). */
  snap(point: Vec2): Vec2;
  /** Contenedor de lo que se crea en ese punto (el marco de abajo, o la página). */
  containerAt(point: Vec2): NodeId;
  /** Nombre del vector nuevo ("Vector 3"). */
  newName(): string;
  setTool(tool: 'move'): void;
  changed(): void;
}

/** Distancia (en píxeles de pantalla) a la que un clic cae sobre un punto. */
const POINT_REACH = 8;
const ZERO = { x: 0, y: 0 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };

interface Drawing {
  id: NodeId;
  /** Primer vértice del camino (para cerrarlo) y el último. */
  first: number;
  last: number;
  /** Primer segmento del camino (los que forman el bucle al cerrar). */
  firstSegment: number;
  /** Tangente de salida del último vértice, en el espacio local (la define el arrastre). */
  outTangent: Vec2;
}

interface Drag {
  /** Punto donde se apretó, en la página. */
  start: Vec2;
  vertex: number;
  /** Segmento que llega al vértice (no hay en el primero). */
  incoming: number | undefined;
  /** La red al apretar (con el punto ya agregado), en el espacio local del vector. */
  base: VectorNetwork;
  gesture: Gesture<SetVectorNetworkArgs> | undefined;
}

/**
 * Herramienta Pluma (P), como en Figma (ADR 0025):
 *
 * - Un clic agrega un punto recto; clic y arrastrar, uno curvo (manijas simétricas; con Alt
 *   solo la de salida).
 * - Con Mayús, el segmento queda a múltiplos de 45°.
 * - Un clic en el primer punto cierra la forma y la rellena.
 * - Enter o Esc terminan una forma abierta. Un vector de un solo punto se borra.
 * - Con un vector elegido, un clic en uno de sus puntos sigue dibujando desde ahí (una rama,
 *   si el punto ya tenía dos segmentos), y un clic en otro de sus puntos une y termina.
 *
 * Cada punto es un paso del historial: deshacer saca el último.
 */
export class PenTool {
  private readonly host: PenHost;
  private drawing: Drawing | undefined;
  private drag: Drag | undefined;
  private hover: Vec2 | undefined;

  constructor(host: PenHost) {
    this.host = host;
  }

  get active(): boolean {
    return this.drawing !== undefined;
  }

  pointerDown(page: Vec2, modifiers: { shift: boolean; alt: boolean }): void {
    const session = this.host.session;
    const drawing = this.valid();
    let point = this.host.snap(page);
    if (!drawing) {
      const from = this.vertexOfSelection(page);
      if (from) this.startFrom(from.id, from.vertex, point);
      else this.start(point);
      return;
    }
    const node = this.vector(drawing.id);
    if (!node) return;
    const toLocal = this.toLocal(drawing.id);
    if (!toLocal) return;
    const world = session.doc.worldTransform(drawing.id);
    const firstPoint = node.network.vertices[drawing.first];
    const lastPoint = node.network.vertices[drawing.last];
    if (modifiers.shift && lastPoint) point = constrain(applyToPoint(world, lastPoint), page);
    const reach = POINT_REACH / this.host.zoom();

    // Cerrar sobre el primer punto.
    if (
      firstPoint &&
      drawing.last !== drawing.first &&
      distance(applyToPoint(world, firstPoint), page) <= reach
    ) {
      let network = node.network;
      ({ network } = addSegment(network, drawing.last, drawing.first, drawing.outTangent, ZERO));
      const loop = network.segments.map((_, i) => i).filter((i) => i >= drawing.firstSegment);
      network = addRegion(network, loop);
      session.execute(setVectorNetwork, { id: drawing.id, network });
      this.drawing = undefined;
      this.host.setTool('move');
      this.host.changed();
      return;
    }
    if (lastPoint && distance(applyToPoint(world, lastPoint), page) <= reach) return;

    // Unir a otro punto del mismo vector: el camino termina ahí (como en Figma).
    const target = node.network.vertices.findIndex(
      (vertex, i) =>
        i !== drawing.last &&
        i !== drawing.first &&
        distance(applyToPoint(world, vertex), page) <= reach,
    );
    if (target >= 0) {
      const { network } = addSegment(node.network, drawing.last, target, drawing.outTangent, ZERO);
      session.execute(setVectorNetwork, { id: drawing.id, network });
      this.drawing = undefined;
      this.host.setTool('move');
      this.host.changed();
      return;
    }

    // Un punto nuevo unido al anterior.
    const added = addVertex(node.network, applyToPoint(toLocal, point));
    const vertex = added.vertex;
    const joined = addSegment(added.network, drawing.last, vertex, drawing.outTangent, ZERO);
    const { network, segment } = joined;
    const gesture = session.beginGesture(setVectorNetwork);
    gesture.update({ id: drawing.id, network });
    drawing.last = vertex;
    drawing.outTangent = ZERO;
    this.drag = { start: point, vertex, incoming: segment, base: network, gesture };
    this.host.changed();
  }

  pointerMove(page: Vec2, modifiers: { alt: boolean }): void {
    const drawing = this.drawing;
    const drag = this.drag;
    if (!drawing || !drag) {
      this.hover = page;
      this.host.changed();
      return;
    }
    const toLocal = this.toLocal(drawing.id);
    if (!toLocal) return;
    // El arrastre es la manija de salida; la de llegada es su reflejo (salvo con Alt).
    const handle = applyToVector(toLocal, { x: page.x - drag.start.x, y: page.y - drag.start.y });
    drawing.outTangent = handle;
    if (drag.incoming !== undefined && drag.gesture) {
      const network = {
        ...drag.base,
        segments: drag.base.segments.map((s, i) =>
          i === drag.incoming && !modifiers.alt
            ? { ...s, tangentEnd: { x: -handle.x || 0, y: -handle.y || 0 } }
            : s,
        ),
      };
      drag.gesture.update({ id: drawing.id, network });
    }
    this.hover = undefined;
    this.host.changed();
  }

  pointerUp(): void {
    const drag = this.drag;
    this.drag = undefined;
    drag?.gesture?.commit();
    this.host.changed();
  }

  /** Enter o Esc: termina la forma abierta y vuelve a Mover. */
  finish(): void {
    const drawing = this.drawing;
    this.cancelDrag();
    this.drawing = undefined;
    this.hover = undefined;
    if (drawing) {
      const node = this.vector(drawing.id);
      const session = this.host.session;
      if (node && node.network.segments.length === 0 && !session.gestureActive) {
        session.execute(deleteNodes, { ids: [drawing.id] });
      } else if (node) {
        session.select([drawing.id]);
      }
    }
    this.host.setTool('move');
    this.host.changed();
  }

  /** Corta un arrastre en curso (cambio de página, de herramienta). */
  cancelDrag(): void {
    const drag = this.drag;
    this.drag = undefined;
    drag?.gesture?.commit();
  }

  /** Lo que se dibuja: el vector, sus puntos, la manija de salida y el próximo segmento. */
  view(): OverlayVectorEdit | undefined {
    const drawing = this.valid();
    if (!drawing) return undefined;
    const node = this.vector(drawing.id);
    if (!node) return undefined;
    const world = this.host.session.doc.worldTransform(drawing.id);
    const toPage = (point: Vec2) => applyToPoint(world, point);
    const last = node.network.vertices[drawing.last];
    const first = node.network.vertices[drawing.first];
    const handles: { from: Vec2; to: Vec2 }[] = [];
    if (last && (drawing.outTangent.x !== 0 || drawing.outTangent.y !== 0)) {
      handles.push({
        from: toPage(last),
        to: toPage({ x: last.x + drawing.outTangent.x, y: last.y + drawing.outTangent.y }),
      });
      handles.push({
        from: toPage(last),
        to: toPage({ x: last.x - drawing.outTangent.x, y: last.y - drawing.outTangent.y }),
      });
    }
    let preview: OverlayVectorEdit['preview'];
    let highlight: Vec2 | undefined;
    if (last && this.hover && !this.drag) {
      const from = toPage(last);
      const control = toPage({
        x: last.x + drawing.outTangent.x,
        y: last.y + drawing.outTangent.y,
      });
      preview = [
        ['M', from.x, from.y],
        ['C', control.x, control.y, this.hover.x, this.hover.y, this.hover.x, this.hover.y],
      ];
      const reach = POINT_REACH / this.host.zoom();
      if (first && drawing.last !== drawing.first && distance(toPage(first), this.hover) <= reach) {
        highlight = toPage(first);
      }
    }
    return {
      outline: transformPath(world, networkOutline(node.network)),
      vertices: node.network.vertices.map((v, i) => ({
        point: toPage(v),
        selected: i === drawing.last,
      })),
      handles,
      preview,
      highlight,
    };
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  /** Primer clic: un vector con un solo punto (sin relleno y con trazo negro, como en Figma). */
  private start(point: Vec2): void {
    const session = this.host.session;
    const parent = this.host.containerAt(point);
    const toParent: Matrix = invert(session.doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
    const local = applyToPoint(toParent, point);
    const id = session.execute(createNode, {
      type: 'vector',
      parent,
      props: {
        name: this.host.newName(),
        transform: [1, 0, 0, 1, local.x, local.y],
        size: { width: 0, height: 0 },
        network: { vertices: [{ x: 0, y: 0 }] },
        strokes: [{ type: 'solid', color: BLACK }],
        strokeWeight: 1,
      },
    });
    this.drawing = { id, first: 0, last: 0, firstSegment: 0, outTangent: ZERO };
    this.drag = {
      start: point,
      vertex: 0,
      incoming: undefined,
      base: { vertices: [], segments: [], regions: [] },
      gesture: undefined,
    };
    this.host.changed();
  }

  /** Sigue un vector que ya existe desde uno de sus puntos. */
  private startFrom(id: NodeId, vertex: number, point: Vec2): void {
    const node = this.vector(id);
    if (!node) return;
    this.drawing = {
      id,
      first: vertex,
      last: vertex,
      firstSegment: node.network.segments.length,
      outTangent: ZERO,
    };
    this.drag = {
      start: point,
      vertex,
      incoming: undefined,
      base: node.network,
      gesture: undefined,
    };
    this.host.changed();
  }

  /** Un punto del vector elegido bajo el puntero (para seguir dibujando desde él). */
  private vertexOfSelection(page: Vec2): { id: NodeId; vertex: number } | undefined {
    const session = this.host.session;
    const [only, ...rest] = session.selection;
    if (only === undefined || rest.length > 0) return undefined;
    const node = this.vector(only);
    if (!node) return undefined;
    const world = session.doc.worldTransform(only);
    const reach = POINT_REACH / this.host.zoom();
    const vertex = node.network.vertices.findIndex(
      (v) => distance(applyToPoint(world, v), page) <= reach,
    );
    return vertex >= 0 ? { id: only, vertex } : undefined;
  }

  /** El camino en curso, si su vector sigue existiendo (deshacer puede haberlo borrado). */
  private valid(): Drawing | undefined {
    const drawing = this.drawing;
    if (!drawing) return undefined;
    const node = this.vector(drawing.id);
    if (!node || node.network.vertices.length === 0) {
      this.drawing = undefined;
      return undefined;
    }
    // Deshacer pudo sacar los últimos puntos.
    const count = node.network.vertices.length;
    if (drawing.last >= count) {
      drawing.last = count - 1;
      drawing.outTangent = ZERO;
    }
    return drawing;
  }

  private vector(id: NodeId) {
    const node = this.host.session.doc.get(id);
    return node?.type === 'vector' ? node : undefined;
  }

  private toLocal(id: NodeId): Matrix | undefined {
    return invert(this.host.session.doc.worldTransform(id));
  }
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Lleva `point` a la dirección más cercana a un múltiplo de 45° desde `from`. */
export function constrain(from: Vec2, point: Vec2): Vec2 {
  const dx = point.x - from.x;
  const dy = point.y - from.y;
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const length = Math.hypot(dx, dy);
  // Se proyecta sobre la dirección elegida.
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  const reach = Math.abs(along) > 0 ? along : length;
  return { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
}
