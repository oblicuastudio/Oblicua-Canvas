import { type Rect, unionRects, type Vec2 } from '@oblicua-canvas/core';
import type { VectorNetwork, VectorRegion, VectorSegment } from '@oblicua-canvas/format';
import { type Cubic, cubicBounds, nearestOnCubic, splitCubic } from './bezier';
import type { FillRule, PathCommand } from './path';

/**
 * Operaciones puras sobre redes vectoriales (vértices, segmentos y regiones): las usan la
 * pluma, la edición de puntos, aplanar y pegar SVG. Nunca modifican la red que reciben.
 */

const ZERO = { x: 0, y: 0 };
const isZero = (v: Vec2) => v.x === 0 && v.y === 0;
const add = (a: Vec2, b: Vec2) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Vec2, b: Vec2) => ({ x: a.x - b.x, y: a.y - b.y });
const scale = (v: Vec2, k: number) => ({ x: v.x * k, y: v.y * k });
const length = (v: Vec2) => Math.hypot(v.x, v.y);

export function emptyNetwork(): VectorNetwork {
  return { vertices: [], segments: [], regions: [] };
}

/** La curva de un segmento (una recta tiene los controles en sus extremos). */
export function segmentCurve(network: VectorNetwork, index: number): Cubic | undefined {
  const segment = network.segments[index];
  const start = segment && network.vertices[segment.start];
  const end = segment && network.vertices[segment.end];
  if (!segment || !start || !end) return undefined;
  return [start, add(start, segment.tangentStart), add(end, segment.tangentEnd), end];
}

/** Tangente de un segmento en uno de sus vértices. */
export function tangentAt(segment: VectorSegment, vertex: number): Vec2 {
  return segment.start === vertex ? segment.tangentStart : segment.tangentEnd;
}

/** Segmentos que tocan un vértice. */
export function segmentsAt(network: VectorNetwork, vertex: number): number[] {
  const result: number[] = [];
  network.segments.forEach((segment, i) => {
    if (segment.start === vertex || segment.end === vertex) result.push(i);
  });
  return result;
}

/** Caja exacta de la red: las curvas por sus extremos reales y también los vértices sueltos. */
export function networkBounds(network: VectorNetwork): Rect | undefined {
  const boxes: Rect[] = network.vertices.map((v) => ({ x: v.x, y: v.y, width: 0, height: 0 }));
  network.segments.forEach((_, i) => {
    const curve = segmentCurve(network, i);
    if (curve) boxes.push(cubicBounds(curve));
  });
  return unionRects(boxes);
}

/**
 * Lleva la red a que su caja empiece en (0, 0), como guarda Figma los vectores: devuelve la
 * red corrida, cuánto se corrió (para mover el nodo al revés) y su tamaño.
 */
export function normalizeNetwork(network: VectorNetwork): {
  network: VectorNetwork;
  offset: Vec2;
  size: { width: number; height: number };
} {
  const box = networkBounds(network) ?? { x: 0, y: 0, width: 0, height: 0 };
  const offset = { x: tidy(box.x), y: tidy(box.y) };
  return {
    network: {
      ...network,
      vertices: network.vertices.map((v) => ({
        ...v,
        x: tidy(v.x - offset.x),
        y: tidy(v.y - offset.y),
      })),
    },
    offset,
    size: { width: tidy(box.width), height: tidy(box.height) },
  };
}

/** Redondea a millonésimas (como `transformNodes`). */
function tidy(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export function moveVertices(
  network: VectorNetwork,
  indices: Iterable<number>,
  delta: Vec2,
): VectorNetwork {
  const moving = new Set(indices);
  return {
    ...network,
    vertices: network.vertices.map((v, i) =>
      moving.has(i) ? { ...v, x: v.x + delta.x, y: v.y + delta.y } : v,
    ),
  };
}

/** El vértice más cercano a `point`, a `reach` o menos. */
export function nearestVertex(
  network: VectorNetwork,
  point: Vec2,
  reach: number,
): number | undefined {
  let best: number | undefined;
  let bestDistance = reach;
  network.vertices.forEach((v, i) => {
    const d = Math.hypot(v.x - point.x, v.y - point.y);
    if (d <= bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}

/** El segmento más cercano a `point`, con el `t` del punto más cercano sobre él. */
export function nearestSegment(
  network: VectorNetwork,
  point: Vec2,
): { segment: number; t: number; distance: number } | undefined {
  let best: { segment: number; t: number; distance: number } | undefined;
  network.segments.forEach((_, i) => {
    const curve = segmentCurve(network, i);
    if (!curve) return;
    const found = nearestOnCubic(curve, point);
    if (!best || found.distance < best.distance) best = { segment: i, ...found };
  });
  return best;
}

/** Agrega un vértice suelto (la pluma). */
export function addVertex(
  network: VectorNetwork,
  point: Vec2,
): { network: VectorNetwork; vertex: number } {
  return {
    network: { ...network, vertices: [...network.vertices, { x: point.x, y: point.y }] },
    vertex: network.vertices.length,
  };
}

export function addSegment(
  network: VectorNetwork,
  start: number,
  end: number,
  tangentStart: Vec2 = ZERO,
  tangentEnd: Vec2 = ZERO,
): { network: VectorNetwork; segment: number } {
  return {
    network: {
      ...network,
      segments: [...network.segments, { start, end, tangentStart, tangentEnd }],
    },
    segment: network.segments.length,
  };
}

/** Una región rellena con un bucle de segmentos (cerrar con la pluma). */
export function addRegion(
  network: VectorNetwork,
  loop: readonly number[],
  windingRule: FillRule = 'nonzero',
): VectorNetwork {
  return { ...network, regions: [...network.regions, { windingRule, loops: [[...loop]] }] };
}

/**
 * Agrega un vértice sobre un segmento, en `t`, sin cambiar la forma: la curva se parte en
 * dos (De Casteljau). Los bucles de las regiones pasan a usar las dos mitades.
 */
export function insertVertex(
  network: VectorNetwork,
  segmentIndex: number,
  t: number,
): { network: VectorNetwork; vertex: number } {
  const segment = network.segments[segmentIndex];
  const curve = segmentCurve(network, segmentIndex);
  if (!segment || !curve) return { network, vertex: -1 };
  const [first, second] = splitCubic(curve, t);
  const vertex = network.vertices.length;
  const mid = first[3];
  const straight = isZero(segment.tangentStart) && isZero(segment.tangentEnd);
  const a: VectorSegment = {
    start: segment.start,
    end: vertex,
    tangentStart: straight ? ZERO : sub(first[1], first[0]),
    tangentEnd: straight ? ZERO : sub(first[2], mid),
  };
  const b: VectorSegment = {
    start: vertex,
    end: segment.end,
    tangentStart: straight ? ZERO : sub(second[1], mid),
    tangentEnd: straight ? ZERO : sub(second[2], second[3]),
  };
  const added = network.segments.length;
  const segments = network.segments.map((s, i) => (i === segmentIndex ? a : s));
  segments.push(b);
  const regions = network.regions.map((region) => ({
    ...region,
    loops: region.loops.map((loop) =>
      loop.flatMap((index, position) => {
        if (index !== segmentIndex) return [index];
        // Si el bucle recorre el segmento al revés, las mitades van al revés.
        const previous =
          network.segments[loop[(position - 1 + loop.length) % loop.length] as number];
        const forward =
          loop.length < 2 ||
          (previous !== undefined &&
            (previous.end === segment.start || previous.start === segment.start));
        return forward ? [segmentIndex, added] : [added, segmentIndex];
      }),
    ),
  }));
  return {
    network: { vertices: [...network.vertices, { x: mid.x, y: mid.y }], segments, regions },
    vertex,
  };
}

/**
 * Borra vértices. Uno que une exactamente dos segmentos se "cura", como en Figma: sus dos
 * segmentos pasan a ser uno entre los vecinos, con sus tangentes de afuera. Los demás se
 * llevan sus segmentos, y los bucles que los usaban dejan de rellenarse.
 */
export function deleteVertices(network: VectorNetwork, indices: Iterable<number>): VectorNetwork {
  let result = network;
  // De mayor a menor: así los índices que faltan procesar no cambian.
  for (const vertex of [...new Set(indices)].sort((a, b) => b - a)) {
    if (vertex < 0 || vertex >= result.vertices.length) continue;
    result = deleteVertex(result, vertex);
  }
  return result;
}

function deleteVertex(network: VectorNetwork, vertex: number): VectorNetwork {
  const touching = segmentsAt(network, vertex);
  let segments = [...network.segments];
  let regions: VectorRegion[] = network.regions.map((region) => ({
    ...region,
    loops: region.loops.map((loop) => [...loop]),
  }));
  let removed: number[];

  const [first, second] = touching.map((i) => network.segments[i] as VectorSegment);
  if (touching.length === 2 && first && second) {
    const outerA = first.start === vertex ? first.end : first.start;
    const outerB = second.start === vertex ? second.end : second.start;
    if (outerA === outerB) {
      removed = touching;
    } else {
      const merged: VectorSegment = {
        start: outerA,
        end: outerB,
        tangentStart: tangentAt(first, outerA),
        tangentEnd: tangentAt(second, outerB),
      };
      const [keep, drop] = touching as [number, number];
      segments[keep] = merged;
      regions = regions.map((region) => ({
        ...region,
        loops: region.loops.map((loop) => loop.filter((index) => index !== drop)),
      }));
      removed = [drop];
    }
  } else {
    removed = touching;
    // Los bucles que pasaban por el vértice ya no se cierran.
    regions = regions.map((region) => ({
      ...region,
      loops: region.loops.filter((loop) => !loop.some((index) => removed.includes(index))),
    }));
  }
  ({ segments, regions } = removeSegments(segments, regions, removed));

  // Sacar el vértice y correr los índices de los que siguen.
  const vertices = network.vertices.filter((_, i) => i !== vertex);
  const shift = (i: number) => (i > vertex ? i - 1 : i);
  segments = segments.map((s) => ({ ...s, start: shift(s.start), end: shift(s.end) }));
  return {
    vertices,
    segments,
    regions: regions.filter(
      (region) => region.loops.length > 0 && region.loops.every((l) => l.length > 0),
    ),
  };
}

function removeSegments(
  segments: VectorSegment[],
  regions: VectorRegion[],
  removed: readonly number[],
): { segments: VectorSegment[]; regions: VectorRegion[] } {
  const gone = new Set(removed);
  const remap = new Map<number, number>();
  const kept: VectorSegment[] = [];
  segments.forEach((segment, i) => {
    if (gone.has(i)) return;
    remap.set(i, kept.length);
    kept.push(segment);
  });
  return {
    segments: kept,
    regions: regions.map((region) => ({
      ...region,
      loops: region.loops
        .map((loop) => loop.filter((i) => !gone.has(i)).map((i) => remap.get(i) as number))
        .filter((loop) => loop.length > 0),
    })),
  };
}

/**
 * Alterna un vértice entre esquina (tangentes nulas) y curvo (tangentes alineadas, a un
 * tercio de la distancia a cada vecino), como el doble clic de Figma.
 */
export function toggleVertexCurve(network: VectorNetwork, vertex: number): VectorNetwork {
  const touching = segmentsAt(network, vertex);
  const point = network.vertices[vertex];
  if (!point || touching.length === 0) return network;
  const curved = touching.some(
    (i) => !isZero(tangentAt(network.segments[i] as VectorSegment, vertex)),
  );
  const segments = [...network.segments];
  if (curved) {
    for (const i of touching) segments[i] = withTangent(segments[i] as VectorSegment, vertex, ZERO);
    return { ...network, segments };
  }
  const neighbors = touching.map((i) => {
    const s = network.segments[i] as VectorSegment;
    return network.vertices[s.start === vertex ? s.end : s.start] ?? point;
  });
  const [n1, n2] = neighbors as [Vec2, Vec2 | undefined];
  // Dirección de la tangente: de un vecino al otro (o hacia el único vecino).
  const across = n2 ? sub(n2, n1) : sub(n1, point);
  const unit = length(across) > 0 ? scale(across, 1 / length(across)) : { x: 1, y: 0 };
  touching.forEach((i, k) => {
    const neighbor = neighbors[k] as Vec2;
    const reach = length(sub(neighbor, point)) / 3;
    // Hacia el segundo vecino, en el sentido de `unit`; hacia el primero, al revés.
    const sign = n2 && k === 0 ? -1 : 1;
    segments[i] = withTangent(segments[i] as VectorSegment, vertex, scale(unit, reach * sign));
  });
  return { ...network, segments };
}

/**
 * Cambia la tangente de un segmento en un vértice. Con `mirror`, la del otro segmento del
 * vértice toma el ángulo opuesto y conserva su largo (como las manijas de Figma).
 */
export function setTangent(
  network: VectorNetwork,
  segmentIndex: number,
  vertex: number,
  tangent: Vec2,
  mirror: boolean,
): VectorNetwork {
  const segment = network.segments[segmentIndex];
  if (!segment) return network;
  const segments = [...network.segments];
  segments[segmentIndex] = withTangent(segment, vertex, tangent);
  if (mirror) {
    const others = segmentsAt(network, vertex).filter((i) => i !== segmentIndex);
    if (others.length === 1) {
      const otherIndex = others[0] as number;
      const other = segments[otherIndex] as VectorSegment;
      const current = tangentAt(other, vertex);
      const reach = length(current) > 0 ? length(current) : length(tangent);
      const unit = length(tangent) > 0 ? scale(tangent, -1 / length(tangent)) : ZERO;
      segments[otherIndex] = withTangent(other, vertex, scale(unit, reach));
    }
  }
  return { ...network, segments };
}

function withTangent(segment: VectorSegment, vertex: number, tangent: Vec2): VectorSegment {
  const value = { x: tangent.x, y: tangent.y };
  if (segment.start === vertex && segment.end === vertex) {
    return { ...segment, tangentStart: value, tangentEnd: value };
  }
  return segment.start === vertex
    ? { ...segment, tangentStart: value }
    : { ...segment, tangentEnd: value };
}

/**
 * Red a partir de un path: cada subpath encadena sus segmentos por vértices compartidos; los
 * cerrados forman los bucles de una región con la regla de relleno del path.
 */
export function pathToNetwork(
  commands: readonly PathCommand[],
  fillRule: FillRule = 'nonzero',
): VectorNetwork {
  const vertices: Vec2[] = [];
  const segments: VectorSegment[] = [];
  const loops: number[][] = [];
  let first: number | undefined;
  let current: number | undefined;
  let loop: number[] = [];
  const vertexAt = (x: number, y: number) => {
    vertices.push({ x, y });
    return vertices.length - 1;
  };
  const close = () => {
    if (first === undefined || current === undefined || loop.length === 0) return;
    const a = vertices[current] as Vec2;
    const b = vertices[first] as Vec2;
    if (current !== first) {
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) {
        // El último punto coincide con el primero: se unen en un solo vértice.
        const last = segments[segments.length - 1] as VectorSegment;
        segments[segments.length - 1] = { ...last, end: first };
        vertices.pop();
      } else {
        segments.push({ start: current, end: first, tangentStart: ZERO, tangentEnd: ZERO });
        loop.push(segments.length - 1);
      }
    }
    loops.push(loop);
    loop = [];
    current = first;
  };
  for (const command of commands) {
    switch (command[0]) {
      case 'M':
        loop = [];
        first = vertexAt(command[1], command[2]);
        current = first;
        break;
      case 'L': {
        if (current === undefined) break;
        const to = vertexAt(command[1], command[2]);
        segments.push({ start: current, end: to, tangentStart: ZERO, tangentEnd: ZERO });
        loop.push(segments.length - 1);
        current = to;
        break;
      }
      case 'C': {
        if (current === undefined) break;
        const from = vertices[current] as Vec2;
        const to = vertexAt(command[5], command[6]);
        segments.push({
          start: current,
          end: to,
          tangentStart: { x: command[1] - from.x, y: command[2] - from.y },
          tangentEnd: { x: command[3] - command[5], y: command[4] - command[6] },
        });
        loop.push(segments.length - 1);
        current = to;
        break;
      }
      case 'Z':
        close();
        break;
    }
  }
  return {
    vertices,
    segments,
    regions: loops.length > 0 ? [{ windingRule: fillRule, loops }] : [],
  };
}
