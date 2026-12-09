import type { Vec2 } from '@oblicua-canvas/core';
import type { VectorNetwork, VectorRegion } from '@oblicua-canvas/format';
import { cubicPoint } from './bezier';
import { segmentCurve } from './edit';
import { pointInPath } from './hit';
import { networkRegions } from './network';
import type { PathCommand } from './path';

/**
 * Cara de una red vectorial: una zona cerrada que los segmentos rodean sin cruzarse (como
 * las que rellena el balde de Figma). `segments` va en orden, listo para ser el bucle de una
 * región.
 */
export interface NetworkFace {
  readonly segments: readonly number[];
  readonly commands: readonly PathCommand[];
  /** Área (positiva) aproximada, para elegir la cara más chica bajo un punto. */
  readonly area: number;
  /** Un punto de adentro (para saber si ya está rellena). */
  readonly inside: Vec2;
}

/** Media arista: el segmento `segment` recorrido desde `start` (`forward`) o al revés. */
interface HalfEdge {
  readonly segment: number;
  readonly forward: boolean;
  readonly from: number;
  readonly to: number;
  readonly angle: number;
}

const SAMPLES = 12;

/**
 * Caras acotadas de la red, tratada como un grafo plano (los segmentos no deberían cruzarse
 * fuera de los vértices; Figma los parte al cruzarse, esto todavía no). Se recorre cada
 * media arista girando siempre hacia el mismo lado en cada vértice: cada recorrido cerrado
 * es el borde de una cara. Las ramas sueltas no encierran nada y quedan afuera.
 */
export function networkFaces(network: VectorNetwork): NetworkFace[] {
  const halves: HalfEdge[] = [];
  const outgoing = new Map<number, HalfEdge[]>();
  network.segments.forEach((segment, index) => {
    if (segment.start === segment.end) return;
    for (const forward of [true, false]) {
      const half: HalfEdge = {
        segment: index,
        forward,
        from: forward ? segment.start : segment.end,
        to: forward ? segment.end : segment.start,
        angle: departure(network, index, forward),
      };
      halves.push(half);
      const list = outgoing.get(half.from) ?? [];
      list.push(half);
      outgoing.set(half.from, list);
    }
  });
  for (const list of outgoing.values()) list.sort((a, b) => a.angle - b.angle);

  const key = (half: HalfEdge) => half.segment * 2 + (half.forward ? 0 : 1);
  const visited = new Set<number>();
  const faces: NetworkFace[] = [];
  for (const start of halves) {
    if (visited.has(key(start))) continue;
    const cycle: HalfEdge[] = [];
    let current: HalfEdge | undefined = start;
    while (current && !visited.has(key(current))) {
      visited.add(key(current));
      cycle.push(current);
      current = nextHalf(current, outgoing);
    }
    if (current !== start) continue;
    const points = cycle.flatMap((half) => sample(network, half));
    const area = signedArea(points);
    // Los bordes de las caras acotadas giran en un sentido; el borde exterior, en el otro.
    if (area <= 1e-9) continue;
    const commands = cycleCommands(network, cycle);
    faces.push({
      segments: cycle.map((half) => half.segment),
      commands,
      area,
      inside: insidePoint(points, commands),
    });
  }
  return faces;
}

/**
 * Siguiente media arista del borde: al llegar a un vértice, la que sale justo antes (en
 * ángulo) de la que vuelve por donde se vino.
 */
function nextHalf(half: HalfEdge, outgoing: Map<number, HalfEdge[]>): HalfEdge | undefined {
  const list = outgoing.get(half.to);
  if (!list || list.length === 0) return undefined;
  const back = list.findIndex(
    (item) => item.segment === half.segment && item.forward !== half.forward,
  );
  if (back < 0) return undefined;
  return list[(back - 1 + list.length) % list.length];
}

/** Dirección con la que la media arista sale de su vértice (la de la tangente, si hay). */
function departure(network: VectorNetwork, index: number, forward: boolean): number {
  const segment = network.segments[index];
  if (!segment) return 0;
  const from = network.vertices[forward ? segment.start : segment.end];
  const to = network.vertices[forward ? segment.end : segment.start];
  if (!from || !to) return 0;
  const near = forward ? segment.tangentStart : segment.tangentEnd;
  const far = forward ? segment.tangentEnd : segment.tangentStart;
  let dx = near.x;
  let dy = near.y;
  if (dx === 0 && dy === 0) {
    // Sin tangente propia, la dirección es hacia el otro control o hacia el otro vértice.
    dx = to.x + far.x - from.x;
    dy = to.y + far.y - from.y;
  }
  if (dx === 0 && dy === 0) {
    dx = to.x - from.x;
    dy = to.y - from.y;
  }
  return Math.atan2(dy, dx);
}

/** Puntos de la media arista (sin el último: es el primero de la siguiente). */
function sample(network: VectorNetwork, half: HalfEdge): Vec2[] {
  const curve = segmentCurve(network, half.segment);
  if (!curve) return [];
  const points: Vec2[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const t = i / SAMPLES;
    points.push(cubicPoint(curve, half.forward ? t : 1 - t));
  }
  return points;
}

/** Área con signo (positiva en sentido horario en pantalla, con y hacia abajo). */
function signedArea(points: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i] as Vec2;
    const b = points[(i + 1) % points.length] as Vec2;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function cycleCommands(network: VectorNetwork, cycle: readonly HalfEdge[]): PathCommand[] {
  const [first] = cycle;
  const startVertex = first ? network.vertices[first.from] : undefined;
  if (!startVertex) return [];
  const commands: PathCommand[] = [['M', startVertex.x, startVertex.y]];
  for (const half of cycle) {
    const curve = segmentCurve(network, half.segment);
    if (!curve) continue;
    const [p0, p1, p2, p3] = half.forward ? curve : [curve[3], curve[2], curve[1], curve[0]];
    void p0;
    commands.push(['C', p1.x, p1.y, p2.x, p2.y, p3.x, p3.y]);
  }
  commands.push(['Z']);
  return commands;
}

/** Un punto dentro del borde: el centroide, o el medio entre dos puntos del borde que caiga adentro. */
function insidePoint(points: readonly Vec2[], commands: readonly PathCommand[]): Vec2 {
  const centroid = {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  };
  if (pointInPath(commands, 'nonzero', centroid)) return centroid;
  const step = Math.max(1, Math.floor(points.length / 16));
  for (let i = 0; i < points.length; i += step) {
    for (let j = i + 2; j < points.length; j += step) {
      const a = points[i] as Vec2;
      const b = points[j] as Vec2;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pointInPath(commands, 'nonzero', mid)) return mid;
    }
  }
  return centroid;
}

/** La cara más chica que contiene el punto, o `undefined` si cae afuera de todas. */
export function faceAt(network: VectorNetwork, point: Vec2): NetworkFace | undefined {
  let best: NetworkFace | undefined;
  for (const face of networkFaces(network)) {
    if (!pointInPath(face.commands, 'nonzero', point)) continue;
    if (!best || face.area < best.area) best = face;
  }
  return best;
}

/**
 * Balde (como Figma en la edición de vectores): rellena la cara bajo el punto o, si ya
 * estaba rellena, la vacía. Las regiones se rehacen como una por cara rellena. Si el punto
 * no cae en ninguna cara, la red queda igual.
 */
export function toggleFaceFill(network: VectorNetwork, point: Vec2): VectorNetwork {
  const faces = networkFaces(network);
  const clicked = faceAt(network, point);
  if (!clicked) return network;
  const filled = networkRegions(network);
  const isFilled = (face: NetworkFace) =>
    filled.some((region) => pointInPath(region.commands, region.fillRule, face.inside));
  const regions: VectorRegion[] = [];
  for (const face of faces) {
    const wasFilled = isFilled(face);
    const fill = face === clicked || sameFace(face, clicked) ? !wasFilled : wasFilled;
    if (fill) regions.push({ windingRule: 'nonzero', loops: [[...face.segments]] });
  }
  return { ...network, regions };
}

function sameFace(a: NetworkFace, b: NetworkFace): boolean {
  if (a.segments.length !== b.segments.length) return false;
  const set = new Set(a.segments);
  return b.segments.every((segment) => set.has(segment));
}
