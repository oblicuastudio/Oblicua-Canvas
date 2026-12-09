import {
  applyToPoint,
  applyToVector,
  deleteNodes,
  type Gesture,
  invert,
  type Matrix,
  type NodeId,
  type Rect,
  type Session,
  type Vec2,
} from '@oblicua-canvas/core';
import type { VectorNetwork } from '@oblicua-canvas/format';
import type { OverlayVectorEdit } from '@oblicua-canvas/renderer';
import {
  deleteVertices,
  faceAt,
  insertVertex,
  moveVertices,
  nearestSegment,
  networkOutline,
  type PathCommand,
  type SetVectorNetworkArgs,
  segmentsAt,
  setTangent,
  setVectorNetwork,
  tangentAt,
  toggleFaceFill,
  toggleVertexCurve,
  transformPath,
} from '@oblicua-canvas/vector';

export interface VectorEditHost {
  readonly session: Session;
  zoom(): number;
  changed(): void;
}

/** Distancia (en píxeles de pantalla) para tocar un punto, una manija o un segmento. */
const REACH = 6;

type Drag =
  | {
      kind: 'points';
      start: Vec2;
      base: VectorNetwork;
      gesture: Gesture<SetVectorNetworkArgs>;
      moved: boolean;
    }
  | {
      kind: 'handle';
      segment: number;
      vertex: number;
      base: VectorNetwork;
      gesture: Gesture<SetVectorNetworkArgs>;
    }
  | { kind: 'marquee'; start: Vec2; rect: Rect; base: ReadonlySet<number> };

/**
 * Edición de puntos de un vector (ADR 0025), como en Figma:
 *
 * - Enter o doble clic sobre un vector entran; Enter, Esc o un clic afuera salen.
 * - Clic elige un punto (Mayús suma o quita) y arrastrar lo mueve; en el vacío, un
 *   rectángulo elige varios. Clic en un segmento elige sus dos puntos.
 * - Las manijas de los puntos elegidos se arrastran: la opuesta se refleja (Alt la suelta).
 * - Doble clic en un punto alterna recto y curvo; en un segmento, agrega un punto.
 * - Supr borra los puntos (los caminos se curan); las flechas los empujan.
 * - Con el balde (B; V vuelve a los puntos), un clic rellena o vacía la zona cerrada de abajo.
 */
export class VectorEditor {
  private readonly host: VectorEditHost;
  private id: NodeId | undefined;
  private selected = new Set<number>();
  private drag: Drag | undefined;
  /** Balde: los clics rellenan o vacían caras en vez de elegir puntos. */
  private bucket = false;
  /** La cara bajo el puntero con el balde, en la página (se resalta). */
  private hoverFace: PathCommand[] | undefined;

  constructor(host: VectorEditHost) {
    this.host = host;
  }

  get active(): NodeId | undefined {
    if (this.id !== undefined && !this.vector()) this.id = undefined;
    return this.id;
  }

  get selection(): readonly number[] {
    return [...this.selected].sort((a, b) => a - b);
  }

  begin(id: NodeId): void {
    if (this.host.session.doc.get(id)?.type !== 'vector') return;
    this.id = id;
    this.selected = new Set();
    this.host.session.select([id]);
    this.host.changed();
  }

  end(): void {
    if (this.id === undefined) return;
    this.cancelDrag();
    this.id = undefined;
    this.selected = new Set();
    this.bucket = false;
    this.hoverFace = undefined;
    this.host.changed();
  }

  get bucketMode(): boolean {
    return this.bucket;
  }

  /** B activa el balde; V vuelve a editar puntos (como en Figma). */
  setBucket(on: boolean): void {
    if (this.id === undefined) return;
    this.bucket = on;
    this.hoverFace = undefined;
    this.host.changed();
  }

  /** Puntero sin apretar: con el balde, resalta la cara de abajo. */
  hover(page: Vec2): void {
    if (!this.bucket || this.drag) return;
    const node = this.vector();
    const toLocal = this.toLocal();
    if (!node || !toLocal) return;
    const face = faceAt(node.network, applyToPoint(toLocal, page));
    const world = this.host.session.doc.worldTransform(node.id);
    const next = face ? transformPath(world, face.commands) : undefined;
    if (next === undefined && this.hoverFace === undefined) return;
    this.hoverFace = next;
    this.host.changed();
  }

  // ── Puntero ──────────────────────────────────────────────────────────────────

  /** Devuelve `false` si el clic cae lejos del vector: quien llama sale de la edición. */
  pointerDown(page: Vec2, modifiers: { shift: boolean; alt: boolean }, clicks: number): boolean {
    const node = this.vector();
    const toLocal = this.toLocal();
    if (!node || !toLocal || this.host.session.gestureActive) return false;
    const network = node.network;
    const local = applyToPoint(toLocal, page);
    const reach = this.reach(toLocal);
    const session = this.host.session;
    const id = node.id;

    // 0. El balde rellena o vacía la cara de abajo.
    if (this.bucket) {
      const next = toggleFaceFill(network, local);
      if (next !== network) {
        session.execute(setVectorNetwork, { id, network: next });
        this.hoverFace = undefined;
        this.hover(page);
        this.host.changed();
        return true;
      }
      return this.nearBox(page, id);
    }

    // 1. Una manija de un punto elegido.
    const handle = this.handleAt(network, local, reach);
    if (handle) {
      this.drag = {
        kind: 'handle',
        ...handle,
        base: network,
        gesture: session.beginGesture(setVectorNetwork),
      };
      return true;
    }

    // 2. Un punto.
    const vertex = nearestIndex(network.vertices, local, reach);
    if (vertex !== undefined) {
      if (clicks >= 2) {
        session.execute(setVectorNetwork, { id, network: toggleVertexCurve(network, vertex) });
        this.selected = new Set([vertex]);
        this.host.changed();
        return true;
      }
      if (modifiers.shift) {
        if (this.selected.has(vertex)) this.selected.delete(vertex);
        else this.selected.add(vertex);
      } else if (!this.selected.has(vertex)) {
        this.selected = new Set([vertex]);
      }
      this.startMove(page, network);
      return true;
    }

    // 3. Un segmento: doble clic agrega un punto; un clic elige sus extremos.
    const near = nearestSegment(network, local);
    if (near && near.distance <= reach) {
      if (clicks >= 2) {
        const result = insertVertex(network, near.segment, near.t);
        session.execute(setVectorNetwork, { id, network: result.network });
        this.selected = new Set([result.vertex]);
        this.host.changed();
        return true;
      }
      const segment = network.segments[near.segment];
      if (segment) {
        if (!modifiers.shift) this.selected = new Set();
        this.selected.add(segment.start);
        this.selected.add(segment.end);
        this.startMove(page, network);
      }
      return true;
    }

    // 4. Dentro de la caja del vector (con margen): rectángulo de selección.
    const box = session.doc.worldBounds(id);
    const margin = (REACH * 4) / this.host.zoom();
    if (
      box &&
      page.x >= box.x - margin &&
      page.x <= box.x + box.width + margin &&
      page.y >= box.y - margin &&
      page.y <= box.y + box.height + margin
    ) {
      const base = modifiers.shift ? new Set(this.selected) : new Set<number>();
      this.selected = new Set(base);
      this.drag = { kind: 'marquee', start: page, rect: { ...page, width: 0, height: 0 }, base };
      this.host.changed();
      return true;
    }
    return false;
  }

  pointerMove(page: Vec2, modifiers: { shift: boolean; alt: boolean }): void {
    const drag = this.drag;
    const id = this.id;
    const toLocal = this.toLocal();
    if (!drag || id === undefined || !toLocal) return;
    switch (drag.kind) {
      case 'points': {
        let dx = page.x - drag.start.x;
        let dy = page.y - drag.start.y;
        if (modifiers.shift) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const delta = applyToVector(toLocal, { x: Math.round(dx), y: Math.round(dy) });
        drag.moved ||= delta.x !== 0 || delta.y !== 0;
        drag.gesture.update({ id, network: moveVertices(drag.base, this.selected, delta) });
        break;
      }
      case 'handle': {
        const vertex = drag.base.vertices[drag.vertex];
        if (!vertex) return;
        const local = applyToPoint(toLocal, page);
        const tangent = { x: local.x - vertex.x, y: local.y - vertex.y };
        drag.gesture.update({
          id,
          network: setTangent(drag.base, drag.segment, drag.vertex, tangent, !modifiers.alt),
        });
        break;
      }
      case 'marquee': {
        const rect = {
          x: Math.min(drag.start.x, page.x),
          y: Math.min(drag.start.y, page.y),
          width: Math.abs(page.x - drag.start.x),
          height: Math.abs(page.y - drag.start.y),
        };
        drag.rect = rect;
        const world = this.host.session.doc.worldTransform(id);
        const next = new Set(drag.base);
        this.vector()?.network.vertices.forEach((v, i) => {
          const p = applyToPoint(world, v);
          if (
            p.x >= rect.x &&
            p.x <= rect.x + rect.width &&
            p.y >= rect.y &&
            p.y <= rect.y + rect.height
          ) {
            next.add(i);
          }
        });
        this.selected = next;
        break;
      }
    }
    this.host.changed();
  }

  pointerUp(): void {
    const drag = this.drag;
    this.drag = undefined;
    if (drag && drag.kind !== 'marquee') {
      if (drag.kind === 'points' && !drag.moved) drag.gesture.cancel();
      else drag.gesture.commit();
    }
    this.host.changed();
  }

  get marquee(): Rect | undefined {
    return this.drag?.kind === 'marquee' ? this.drag.rect : undefined;
  }

  // ── Teclado ──────────────────────────────────────────────────────────────────

  /** Supr: borra los puntos elegidos (si no queda ninguno, el vector). */
  deleteSelected(): void {
    const node = this.vector();
    if (!node || this.selected.size === 0 || this.host.session.gestureActive) return;
    const session = this.host.session;
    const network = deleteVertices(node.network, this.selected);
    this.selected = new Set();
    if (network.vertices.length === 0) {
      const id = node.id;
      this.end();
      session.execute(deleteNodes, { ids: [id] });
      return;
    }
    session.execute(setVectorNetwork, { id: node.id, network });
    this.host.changed();
  }

  /** Flechas: empujan los puntos elegidos (en píxeles de la página). */
  nudge(dx: number, dy: number): boolean {
    const node = this.vector();
    const toLocal = this.toLocal();
    if (!node || !toLocal || this.selected.size === 0 || this.host.session.gestureActive)
      return false;
    const delta = applyToVector(toLocal, { x: dx, y: dy });
    this.host.session.execute(setVectorNetwork, {
      id: node.id,
      network: moveVertices(node.network, this.selected, delta),
      mergeKey: `vector.nudge:${node.id}`,
    });
    return true;
  }

  selectAll(): void {
    const node = this.vector();
    if (!node) return;
    this.selected = new Set(node.network.vertices.map((_, i) => i));
    this.host.changed();
  }

  // ── Lo que se dibuja ─────────────────────────────────────────────────────────

  view(): OverlayVectorEdit | undefined {
    const node = this.vector();
    if (!node) return undefined;
    const world = this.host.session.doc.worldTransform(node.id);
    const toPage = (point: Vec2) => applyToPoint(world, point);
    const network = node.network;
    return {
      outline: transformPath(world, networkOutline(network)),
      vertices: network.vertices.map((v, i) => ({
        point: toPage(v),
        selected: this.selected.has(i),
      })),
      handles: this.handles(network).map((h) => ({ from: toPage(h.from), to: toPage(h.to) })),
      ...(this.hoverFace ? { preview: this.hoverFace } : {}),
    };
  }

  /** ¿El punto cae cerca de la caja del vector? (lejos, un clic sale de la edición). */
  private nearBox(page: Vec2, id: NodeId): boolean {
    const box = this.host.session.doc.worldBounds(id);
    const margin = (REACH * 4) / this.host.zoom();
    return (
      box !== undefined &&
      page.x >= box.x - margin &&
      page.x <= box.x + box.width + margin &&
      page.y >= box.y - margin &&
      page.y <= box.y + box.height + margin
    );
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private startMove(page: Vec2, network: VectorNetwork): void {
    const id = this.id;
    if (id === undefined) return;
    this.drag = {
      kind: 'points',
      start: page,
      base: network,
      gesture: this.host.session.beginGesture(setVectorNetwork),
      moved: false,
    };
    this.host.changed();
  }

  /** Manijas visibles: las de los puntos elegidos (tangentes no nulas). */
  private handles(
    network: VectorNetwork,
  ): { from: Vec2; to: Vec2; segment: number; vertex: number }[] {
    const result: { from: Vec2; to: Vec2; segment: number; vertex: number }[] = [];
    for (const vertex of this.selected) {
      const point = network.vertices[vertex];
      if (!point) continue;
      for (const segment of segmentsAt(network, vertex)) {
        const tangent = tangentAt(network.segments[segment] as never, vertex);
        if (tangent.x === 0 && tangent.y === 0) continue;
        result.push({
          from: point,
          to: { x: point.x + tangent.x, y: point.y + tangent.y },
          segment,
          vertex,
        });
      }
    }
    return result;
  }

  private handleAt(network: VectorNetwork, local: Vec2, reach: number) {
    let best: { segment: number; vertex: number } | undefined;
    let bestDistance = reach;
    for (const handle of this.handles(network)) {
      const d = Math.hypot(handle.to.x - local.x, handle.to.y - local.y);
      if (d <= bestDistance) {
        best = { segment: handle.segment, vertex: handle.vertex };
        bestDistance = d;
      }
    }
    return best;
  }

  private cancelDrag(): void {
    const drag = this.drag;
    this.drag = undefined;
    if (drag && drag.kind !== 'marquee') drag.gesture.commit();
  }

  private vector() {
    const id = this.id;
    const node = id === undefined ? undefined : this.host.session.doc.get(id);
    return node?.type === 'vector' ? node : undefined;
  }

  private toLocal(): Matrix | undefined {
    const id = this.id;
    return id === undefined ? undefined : invert(this.host.session.doc.worldTransform(id));
  }

  /** `REACH` píxeles de pantalla en el espacio local del vector. */
  private reach(toLocal: Matrix): number {
    const scale = Math.sqrt(Math.abs(toLocal[0] * toLocal[3] - toLocal[1] * toLocal[2]));
    return (REACH / this.host.zoom()) * scale;
  }
}

function nearestIndex(points: readonly Vec2[], point: Vec2, reach: number): number | undefined {
  let best: number | undefined;
  let bestDistance = reach;
  points.forEach((p, i) => {
    const d = Math.hypot(p.x - point.x, p.y - point.y);
    if (d <= bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}
