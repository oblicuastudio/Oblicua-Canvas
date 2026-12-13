import type { ConnectorCap, ConnectorEnd, NodePropsOf } from '@oblicua-canvas/format';
import { applyToPoint, invert, type Vec2 } from '../geometry/matrix';
import { type Rect, transformRect } from '../geometry/rect';
import { ModelError } from '../model/errors';
import type { NodeId, Patch } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';
import { createShapeWithText, shapeFillName } from './shapes-with-text';
import { createSticky } from './stickies';

/**
 * Conectores de la Pizarra (formato 1.12, ADR 0065), como los de FigJam: una línea que une dos
 * objetos (o puntos sueltos) por el medio de uno de sus lados y los sigue cuando se mueven. El
 * camino (`points`) lo calcula `fitConnectors` en cada cambio, así el render, las exportaciones
 * y la colaboración solo leen el resultado.
 */

export type ConnectorSide = 'top' | 'right' | 'bottom' | 'left';
export type ConnectorLineType = 'straight' | 'elbowed' | 'curved';
export type { ConnectorCap };

export const CONNECTOR_INK = { r: 0.11, g: 0.1, b: 0.14, a: 1 };
/** Lo que sale del lado antes de doblar, en la línea en codo. */
const ELBOW_OFFSET = 24;
/** Distancia entre una forma y la que se crea conectada con el "+". */
export const CONNECTED_GAP = 120;

const SIDES: readonly ConnectorSide[] = ['top', 'right', 'bottom', 'left'];
const DIRECTIONS: Readonly<Record<ConnectorSide, Vec2>> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};
const OPPOSITE: Readonly<Record<ConnectorSide, ConnectorSide>> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

const solid = (color: { r: number; g: number; b: number; a: number }) => [
  { type: 'solid' as const, color: { ...color } },
];

/** El medio del lado de una caja. */
export function sideMidpoint(box: Rect, side: ConnectorSide): Vec2 {
  switch (side) {
    case 'top':
      return { x: box.x + box.width / 2, y: box.y };
    case 'right':
      return { x: box.x + box.width, y: box.y + box.height / 2 };
    case 'bottom':
      return { x: box.x + box.width / 2, y: box.y + box.height };
    case 'left':
      return { x: box.x, y: box.y + box.height / 2 };
  }
}

/** Los cuatro puntos de anclaje de una caja (el medio de cada lado). */
export function anchorPoints(box: Rect): { side: ConnectorSide; point: Vec2 }[] {
  return SIDES.map((side) => ({ side, point: sideMidpoint(box, side) }));
}

/** El lado de la caja que mira hacia el punto. */
export function sideFacing(box: Rect, toward: Vec2): ConnectorSide {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = (toward.x - cx) / Math.max(1, box.width);
  const dy = (toward.y - cy) / Math.max(1, box.height);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

/** Puede recibir un conector: cualquier capa de escena salvo secciones y otros conectores. */
export function connectable(doc: DocumentStore, id: NodeId): boolean {
  if (!doc.has(id)) return false;
  const type = doc.typeOf(id);
  return type !== 'page' && type !== 'document' && type !== 'section' && type !== 'connector';
}

/**
 * Camino entre dos puntos que salen en las direcciones dadas. Recto: los dos puntos. En codo:
 * tramos horizontales y verticales que salen y entran por los lados. Curvo: inicio, dos puntos
 * de control y fin de una Bézier cúbica.
 */
export function routeConnector(
  from: Vec2,
  fromDir: Vec2,
  to: Vec2,
  toDir: Vec2,
  lineType: ConnectorLineType,
): Vec2[] {
  if (lineType === 'straight') return [from, to];
  if (lineType === 'curved') {
    const reach = Math.max(40, Math.hypot(to.x - from.x, to.y - from.y) * 0.4);
    return [
      from,
      { x: from.x + fromDir.x * reach, y: from.y + fromDir.y * reach },
      { x: to.x + toDir.x * reach, y: to.y + toDir.y * reach },
      to,
    ];
  }
  const a = { x: from.x + fromDir.x * ELBOW_OFFSET, y: from.y + fromDir.y * ELBOW_OFFSET };
  const b = { x: to.x + toDir.x * ELBOW_OFFSET, y: to.y + toDir.y * ELBOW_OFFSET };
  const horizontalFrom = fromDir.x !== 0;
  const horizontalTo = toDir.x !== 0;
  // ¿Cada extremo sale hacia el otro?
  const fromFaces = fromDir.x * (to.x - from.x) + fromDir.y * (to.y - from.y) > 0;
  const toFaces = toDir.x * (from.x - to.x) + toDir.y * (from.y - to.y) > 0;
  let points: Vec2[];
  if (horizontalFrom && horizontalTo) {
    if (fromFaces && toFaces) {
      const mx = (from.x + to.x) / 2;
      points = [from, { x: mx, y: from.y }, { x: mx, y: to.y }, to];
    } else {
      const my = (a.y + b.y) / 2;
      points = [from, a, { x: a.x, y: my }, { x: b.x, y: my }, b, to];
    }
  } else if (!horizontalFrom && !horizontalTo) {
    if (fromFaces && toFaces) {
      const my = (from.y + to.y) / 2;
      points = [from, { x: from.x, y: my }, { x: to.x, y: my }, to];
    } else {
      const mx = (a.x + b.x) / 2;
      points = [from, a, { x: mx, y: a.y }, { x: mx, y: b.y }, b, to];
    }
  } else if (horizontalFrom) {
    points =
      fromFaces && toFaces
        ? [from, { x: to.x, y: from.y }, to]
        : [from, a, { x: a.x, y: b.y }, b, to];
  } else {
    points =
      fromFaces && toFaces
        ? [from, { x: from.x, y: to.y }, to]
        : [from, a, { x: b.x, y: a.y }, b, to];
  }
  return simplify(points);
}

/** Saca puntos repetidos y los que quedan en medio de un tramo recto. */
function simplify(points: Vec2[]): Vec2[] {
  const result: Vec2[] = [];
  for (const point of points) {
    const last = result[result.length - 1];
    if (last && Math.abs(last.x - point.x) < 0.01 && Math.abs(last.y - point.y) < 0.01) continue;
    const prev = result[result.length - 2];
    if (prev && last) {
      const cross = (last.x - prev.x) * (point.y - last.y) - (last.y - prev.y) * (point.x - last.x);
      if (Math.abs(cross) < 0.01) result.pop();
    }
    result.push(point);
  }
  return result;
}

/** El punto del medio del camino (por largo en las líneas; t = ½ en la curva). */
export function connectorMidpoint(points: readonly Vec2[], lineType: ConnectorLineType): Vec2 {
  if (points.length === 0) return { x: 0, y: 0 };
  if (lineType === 'curved' && points.length === 4) {
    const [p0, p1, p2, p3] = points as [Vec2, Vec2, Vec2, Vec2];
    return {
      x: (p0.x + 3 * p1.x + 3 * p2.x + p3.x) / 8,
      y: (p0.y + 3 * p1.y + 3 * p2.y + p3.y) / 8,
    };
  }
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Vec2;
    const b = points[i] as Vec2;
    const length = distance(a, b);
    if (left <= length && length > 0) {
      const t = left / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= length;
  }
  return points[points.length - 1] as Vec2;
}

function distance(a: Vec2 | undefined, b: Vec2 | undefined): number {
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
}

/** El texto del medio de un conector, si lo tiene. */
export function connectorLabelOf(doc: DocumentStore, id: NodeId): NodeId | undefined {
  if (doc.typeOf(id) !== 'connector') return undefined;
  return doc.childrenOf(id).find((child) => doc.typeOf(child) === 'text');
}

export interface ConnectorEndInput {
  node?: NodeId | undefined;
  side?: ConnectorEnd['side'];
  /** Punto en el espacio del contenedor del conector (si no se pega a nada). */
  position: Vec2;
}

export interface CreateConnectorArgs {
  parent?: NodeId;
  start: ConnectorEndInput;
  end: ConnectorEndInput;
  lineType?: ConnectorLineType;
  startCap?: ConnectorCap;
  endCap?: ConnectorCap;
  /** Elegirlo al crearlo (por defecto, sí). */
  select?: boolean;
}

const endOf = (input: ConnectorEndInput): ConnectorEnd => ({
  ...(input.node ? { node: input.node } : {}),
  side: input.side ?? 'auto',
  position: { x: input.position.x, y: input.position.y },
});

/** Crea un conector. Su camino lo calcula `fitConnectors` en el mismo paso. Devuelve su id. */
export const createConnector = defineCommand<CreateConnectorArgs, NodeId>({
  id: 'connectors.create',
  run(ctx, args) {
    const parent = args.parent ?? ctx.currentPage;
    const id = ctx.tx.create(
      'connector',
      {
        name: 'Conector',
        fills: solid(CONNECTOR_INK),
        strokes: solid(CONNECTOR_INK),
        strokeWeight: 2,
        strokeCap: 'round',
        strokeJoin: 'round',
        size: { width: 1, height: 1 },
        start: endOf(args.start),
        end: endOf(args.end),
        lineType: args.lineType ?? 'elbowed',
        startCap: args.startCap ?? 'none',
        endCap: args.endCap ?? 'arrow',
      },
      parent,
    );
    if (args.select !== false) ctx.select([id]);
    return id;
  },
});

export interface SetConnectorStyleArgs {
  ids?: readonly NodeId[];
  lineType?: ConnectorLineType;
  startCap?: ConnectorCap;
  endCap?: ConnectorCap;
}

/** Cambia el tipo de línea o las puntas de conectores. */
export const setConnectorStyle = defineCommand<SetConnectorStyleArgs>({
  id: 'connectors.style',
  run(ctx, args) {
    const ids = sceneTargets(ctx.doc, args.ids ?? ctx.selection).filter(
      (id) => ctx.doc.typeOf(id) === 'connector',
    );
    if (ids.length === 0) throw new ModelError('invalid-operation', 'No hay conectores elegidos');
    for (const id of ids) {
      if (args.lineType) ctx.tx.set(id, 'lineType', args.lineType);
      if (args.startCap) ctx.tx.set(id, 'startCap', args.startCap);
      if (args.endCap) ctx.tx.set(id, 'endCap', args.endCap);
    }
  },
});

/** Agrega el texto del medio a un conector (vacío, para escribir) y devuelve su id. */
export const addConnectorLabel = defineCommand<{ id: NodeId }, NodeId>({
  id: 'connectors.label',
  run(ctx, args) {
    const existing = connectorLabelOf(ctx.doc, args.id);
    if (existing) return existing;
    if (ctx.doc.typeOf(args.id) !== 'connector') {
      throw new ModelError('invalid-operation', 'No es un conector');
    }
    return ctx.tx.create(
      'text',
      {
        name: 'Texto',
        characters: '',
        size: { width: 10, height: 18 },
        autoResize: 'width-and-height',
        fills: solid(CONNECTOR_INK),
        style: { fontSize: 14, fontWeight: 500, textAlign: 'center' },
      },
      args.id,
    );
  },
});

export interface CreateConnectedArgs {
  /** La nota o forma desde la que se crea. */
  id: NodeId;
  side: ConnectorSide;
}

/**
 * El "+" de FigJam: crea al lado una nota o forma igual a la elegida (vacía) y las une con un
 * conector. Elige la nueva y devuelve su id.
 */
export const createConnected = defineCommand<CreateConnectedArgs, NodeId>({
  id: 'connectors.createConnected',
  run(ctx, args) {
    const { doc } = ctx;
    const type = doc.typeOf(args.id);
    if (type !== 'sticky' && type !== 'shapeWithText') {
      throw new ModelError('invalid-operation', 'Solo desde notas y formas');
    }
    const node = doc.require(args.id) as NodePropsOf<'sticky'> | NodePropsOf<'shapeWithText'>;
    const parent = doc.parentOf(args.id) ?? ctx.currentPage;
    const { width, height } = node.size;
    const [, , , , x, y] = node.transform;
    const step = DIRECTIONS[args.side];
    const nx = x + step.x * (width + CONNECTED_GAP);
    const ny = y + step.y * (height + CONNECTED_GAP);
    const created =
      node.type === 'sticky'
        ? createSticky.run(ctx, {
            parent,
            x: nx,
            y: ny,
            width,
            color: node.color,
            author: node.author,
          })
        : createShapeWithText.run(ctx, {
            parent,
            x: nx,
            y: ny,
            width,
            height,
            shape: node.shape,
            fill: shapeFillName(node) ?? 'violet',
          });
    createConnector.run(ctx, {
      parent,
      start: { node: args.id, side: args.side, position: { x, y } },
      end: { node: created, side: OPPOSITE[args.side], position: { x: nx, y: ny } },
      select: false,
    });
    ctx.select([created]);
    return created;
  },
});

// ── La regla: los conectores siguen a sus objetos ───────────────────────────────

interface Resolved {
  point: Vec2;
  dir: Vec2 | undefined;
  /** Caja del objeto (en el espacio del contenedor del conector), si está pegado. */
  box: Rect | undefined;
  /** El objeto ya no existe: el extremo queda suelto. */
  lost: boolean;
}

function boxIn(
  doc: DocumentStore,
  node: NodeId,
  toParent: ReturnType<typeof invert>,
): Rect | undefined {
  const world = doc.worldBounds(node);
  if (!world || !toParent) return undefined;
  return transformRect(toParent, world);
}

function dominant(from: Vec2, to: Vec2): Vec2 {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { x: dx >= 0 ? 1 : -1, y: 0 };
  return { x: 0, y: dy >= 0 ? 1 : -1 };
}

function connectorsToFit(tx: Transaction, everywhere: boolean): NodeId[] {
  const doc = tx.doc;
  const touched = new Set<NodeId>();
  const deleted = new Set<NodeId>();
  for (const patch of tx.patches as readonly Patch[]) {
    if (patch.op === 'create') touched.add(patch.node.id);
    else if (patch.op === 'delete') deleted.add(patch.id);
    else touched.add(patch.id);
  }
  if (!everywhere && touched.size === 0 && deleted.size === 0) return [];
  const affects = (end: ConnectorEnd) => {
    if (!end.node) return false;
    if (deleted.has(end.node) || !doc.has(end.node)) return true;
    if (touched.has(end.node)) return true;
    return doc.ancestors(end.node).some((ancestor) => touched.has(ancestor));
  };
  const result: NodeId[] = [];
  for (const id of doc.ids()) {
    if (doc.typeOf(id) !== 'connector') continue;
    const node = doc.require(id) as NodePropsOf<'connector'>;
    const label = connectorLabelOf(doc, id);
    if (
      everywhere ||
      touched.has(id) ||
      (label !== undefined && touched.has(label)) ||
      affects(node.start) ||
      affects(node.end)
    ) {
      result.push(id);
    }
  }
  return result;
}

const samePoint = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
const samePoints = (a: readonly Vec2[], b: readonly Vec2[]) =>
  a.length === b.length && a.every((point, index) => samePoint(point, b[index] as Vec2));

/**
 * Recalcula los conectores tocados o pegados a algo que cambió: sus extremos (el medio del lado
 * elegido, o el que mira al otro extremo), el camino, su caja y el texto del medio. Un extremo
 * cuyo objeto se borró queda suelto donde estaba. La sesión la llama al final de cada cambio.
 */
export function fitConnectors(tx: Transaction, everywhere = false): void {
  const doc = tx.doc;
  for (const id of connectorsToFit(tx, everywhere)) {
    if (!doc.has(id)) continue;
    const node = doc.require(id) as NodePropsOf<'connector'>;
    const parent = doc.parentOf(id);
    const toParent = parent === undefined ? undefined : invert(doc.worldTransform(parent));
    const resolve = (end: ConnectorEnd): Resolved => {
      if (!end.node) return { point: end.position, dir: undefined, box: undefined, lost: false };
      if (!doc.has(end.node) || end.node === id || doc.isAncestorOf(id, end.node)) {
        return { point: end.position, dir: undefined, box: undefined, lost: true };
      }
      const box = boxIn(doc, end.node, toParent);
      if (!box) return { point: end.position, dir: undefined, box: undefined, lost: false };
      return { point: end.position, dir: undefined, box, lost: false };
    };
    const start = resolve(node.start);
    const end = resolve(node.end);
    const center = (r: Resolved) =>
      r.box ? { x: r.box.x + r.box.width / 2, y: r.box.y + r.box.height / 2 } : r.point;
    const place = (r: Resolved, side: ConnectorEnd['side'], other: Resolved) => {
      if (!r.box) return;
      const chosen = side === 'auto' ? sideFacing(r.box, center(other)) : side;
      r.point = sideMidpoint(r.box, chosen);
      r.dir = DIRECTIONS[chosen];
    };
    place(start, node.start.side, end);
    place(end, node.end.side, start);
    start.dir ??= dominant(start.point, end.point);
    end.dir ??= dominant(end.point, start.point);

    const points = routeConnector(start.point, start.dir, end.point, end.dir, node.lineType);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const local = points.map((point) => ({ x: point.x - minX, y: point.y - minY }));
    const size = {
      width: Math.max(1, Math.max(...xs) - minX),
      height: Math.max(1, Math.max(...ys) - minY),
    };

    // Los extremos guardan su punto (respaldo si el objeto se borra).
    const keep = (key: 'start' | 'end', value: ConnectorEnd, r: Resolved) => {
      const next: ConnectorEnd = r.lost
        ? { side: value.side, position: value.position }
        : { ...value, position: { x: r.point.x, y: r.point.y } };
      if (r.lost || !samePoint(value.position, next.position)) tx.set(id, key, next);
    };
    keep('start', node.start, start);
    keep('end', node.end, end);
    const [, , , , tx0, ty0] = node.transform;
    if (!samePoint({ x: tx0, y: ty0 }, { x: minX, y: minY })) {
      tx.set(id, 'transform', [1, 0, 0, 1, minX, minY]);
    }
    if (!samePoints(node.points, local)) tx.set(id, 'points', local);
    if (
      Math.abs(node.size.width - size.width) > 0.01 ||
      Math.abs(node.size.height - size.height) > 0.01
    ) {
      tx.set(id, 'size', size);
    }

    // El texto del medio, centrado en el camino; la línea se corta detrás de él.
    const label = connectorLabelOf(doc, id);
    const text = label ? (doc.require(label) as NodePropsOf<'text'>) : undefined;
    let textBox: Rect | undefined;
    if (label && text && text.characters.length > 0) {
      const mid = connectorMidpoint(local, node.lineType);
      const x = mid.x - text.size.width / 2;
      const y = mid.y - text.size.height / 2;
      const [, , , , lx, ly] = text.transform;
      if (!samePoint({ x: lx, y: ly }, { x, y })) tx.set(label, 'transform', [1, 0, 0, 1, x, y]);
      textBox = { x: x - 6, y: y - 3, width: text.size.width + 12, height: text.size.height + 6 };
    } else if (label && text) {
      const mid = connectorMidpoint(local, node.lineType);
      const [, , , , lx, ly] = text.transform;
      const x = mid.x - text.size.width / 2;
      const y = mid.y - text.size.height / 2;
      if (!samePoint({ x: lx, y: ly }, { x, y })) tx.set(label, 'transform', [1, 0, 0, 1, x, y]);
    }
    const current = node.textBox;
    const same =
      current === undefined
        ? textBox === undefined
        : textBox !== undefined &&
          samePoint(current, textBox) &&
          samePoint(
            { x: current.width, y: current.height },
            { x: textBox.width, y: textBox.height },
          );
    if (!same) tx.set(id, 'textBox', textBox);
  }
}

/** Para las pruebas y el editor: el punto de un extremo en la página. */
export function connectorEndOnPage(doc: DocumentStore, id: NodeId, which: 'start' | 'end'): Vec2 {
  const node = doc.require(id) as NodePropsOf<'connector'>;
  const parent = doc.parentOf(id);
  const position = node[which].position;
  return parent === undefined ? position : applyToPoint(doc.worldTransform(parent), position);
}
