import type { VectorNetwork, VectorSegment, VectorVertex } from '@oblicua-canvas/format';
import type { PathCommand, PathData } from './path';

/**
 * Contorno de una red vectorial: todos sus segmentos, encadenados cuando uno empieza donde
 * terminó el anterior. Si un tramo vuelve a su vértice inicial, se cierra (así el trazo
 * une bien la esquina). Es lo que se dibuja con el trazo.
 */
export function networkOutline(network: VectorNetwork): PathCommand[] {
  const commands: PathCommand[] = [];
  let current: number | undefined;
  let subpathStart: number | undefined;
  for (const segment of network.segments) {
    const start = network.vertices[segment.start];
    const end = network.vertices[segment.end];
    if (!start || !end) continue;
    if (current !== segment.start) {
      commands.push(['M', start.x, start.y]);
      subpathStart = segment.start;
    }
    commands.push(segmentTo(start, end, segment.tangentStart, segment.tangentEnd));
    current = segment.end;
    if (segment.end === subpathStart) {
      commands.push(['Z']);
      current = undefined;
    }
  }
  return commands;
}

/**
 * Regiones rellenas de la red, cada una con su regla de relleno. Cada bucle se recorre
 * siguiendo los vértices compartidos: un segmento puede usarse en cualquier sentido.
 */
export function networkRegions(network: VectorNetwork): PathData[] {
  return network.regions.map((region) => ({
    fillRule: region.windingRule,
    commands: region.loops.flatMap((loop) => loopCommands(network, loop)),
  }));
}

function loopCommands(network: VectorNetwork, loop: readonly number[]): PathCommand[] {
  const segments = loop
    .map((index) => network.segments[index])
    .filter((segment): segment is VectorSegment => segment !== undefined);
  const [first, second] = segments;
  if (!first) return [];

  // El bucle arranca en el vértice del primer segmento que no comparte con el segundo.
  let current =
    second && (first.start === second.start || first.start === second.end)
      ? first.end
      : first.start;
  const startVertex = network.vertices[current];
  if (!startVertex) return [];
  const commands: PathCommand[] = [['M', startVertex.x, startVertex.y]];

  for (const segment of segments) {
    let forward = segment.start === current;
    if (!forward && segment.end !== current) {
      // Bucle mal encadenado: se sigue con una recta hasta el inicio de este segmento.
      const jump = network.vertices[segment.start];
      if (!jump) continue;
      commands.push(['L', jump.x, jump.y]);
      forward = true;
    }
    const fromIndex = forward ? segment.start : segment.end;
    const toIndex = forward ? segment.end : segment.start;
    const from = network.vertices[fromIndex];
    const to = network.vertices[toIndex];
    if (!from || !to) continue;
    commands.push(
      forward
        ? segmentTo(from, to, segment.tangentStart, segment.tangentEnd)
        : segmentTo(from, to, segment.tangentEnd, segment.tangentStart),
    );
    current = toIndex;
  }
  commands.push(['Z']);
  return commands;
}

/** Recta si las dos tangentes son nulas; si no, una cúbica con los controles en las tangentes. */
function segmentTo(
  from: VectorVertex,
  to: VectorVertex,
  tangentFrom: { x: number; y: number },
  tangentTo: { x: number; y: number },
): PathCommand {
  const straight =
    tangentFrom.x === 0 && tangentFrom.y === 0 && tangentTo.x === 0 && tangentTo.y === 0;
  if (straight) return ['L', to.x, to.y];
  return [
    'C',
    from.x + tangentFrom.x,
    from.y + tangentFrom.y,
    to.x + tangentTo.x,
    to.y + tangentTo.y,
    to.x,
    to.y,
  ];
}
