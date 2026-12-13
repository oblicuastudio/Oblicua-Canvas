import {
  defineCommand,
  type NodeId,
  STAMP_LOOKS,
  STAMP_SIZE,
  type Stamp,
  stampAnchor,
} from '@oblicua-canvas/core';
import type { VectorNetwork } from '@oblicua-canvas/format';
import { normalizeNetwork, pathToNetwork } from './edit';
import { WHITEBOARD_DATA } from './freehand';
import type { PathCommand } from './path';
import { parseSvgPath } from './svg';

/** Lado del ícono dentro del círculo. */
const ICON = 24;

/** Junta varias redes en una sola (los índices de la segunda se corren). */
function mergeNetworks(networks: readonly VectorNetwork[]): VectorNetwork {
  const result: VectorNetwork = { vertices: [], segments: [], regions: [] };
  for (const network of networks) {
    const base = result.vertices.length;
    const segmentBase = result.segments.length;
    result.vertices.push(...network.vertices);
    for (const segment of network.segments) {
      result.segments.push({ ...segment, start: segment.start + base, end: segment.end + base });
    }
    for (const region of network.regions) {
      result.regions.push({
        ...region,
        loops: region.loops.map((loop) => loop.map((index) => index + segmentBase)),
      });
    }
  }
  return result;
}

/** La red del ícono de un sello, en su caja de 24 × 24 (sin regiones: solo se traza). */
export function stampIconNetwork(stamp: Stamp): VectorNetwork {
  const networks = STAMP_LOOKS[stamp].paths.map((d) => {
    const network = pathToNetwork(parseSvgPath(d) as PathCommand[], 'nonzero');
    return { ...network, regions: [] };
  });
  return mergeNetworks(networks);
}

export interface CreateStampArgs {
  parent?: NodeId;
  /** Centro del sello, en el espacio de `parent`. */
  x: number;
  y: number;
  stamp: Stamp;
  author?: string;
  /** Nota o forma sobre la que va: el sello la sigue cuando se mueve (`followStamps`). */
  on?: NodeId;
}

/**
 * Pone un sello (ADR 0066) centrado en el punto: un grupo con el círculo de color y el ícono
 * blanco, marcado en `pluginData`. Devuelve su id (no cambia la selección).
 */
export const createStamp = defineCommand<CreateStampArgs, NodeId>({
  id: 'stamps.create',
  run(ctx, args) {
    const { tx } = ctx;
    const look = STAMP_LOOKS[args.stamp];
    const half = STAMP_SIZE / 2;
    const group = tx.create(
      'group',
      {
        name: args.author ? `Sello · ${args.author}` : 'Sello',
        transform: [1, 0, 0, 1, Math.round(args.x - half), Math.round(args.y - half)],
        pluginData: {
          [WHITEBOARD_DATA]: {
            sello: args.stamp,
            ...(args.author ? { autor: args.author } : {}),
            ...(args.on ? stampAnchor(ctx.doc, args.on, args.x - half, args.y - half) : {}),
          },
        },
      },
      args.parent ?? ctx.currentPage,
    );
    tx.create(
      'ellipse',
      {
        name: 'Círculo',
        size: { width: STAMP_SIZE, height: STAMP_SIZE },
        fills: [{ type: 'solid', color: { ...look.color } }],
        strokes: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
        strokeWeight: 2,
        strokeAlign: 'outside',
        effects: [
          {
            type: 'drop-shadow',
            color: { r: 0.11, g: 0.1, b: 0.14, a: 0.22 },
            offset: { x: 0, y: 3 },
            radius: 8,
          },
        ],
      },
      group,
    );
    const icon = normalizeNetwork(stampIconNetwork(args.stamp));
    const inset = (STAMP_SIZE - ICON) / 2;
    tx.create(
      'vector',
      {
        name: 'Ícono',
        transform: [1, 0, 0, 1, inset + icon.offset.x, inset + icon.offset.y],
        size: { width: Math.max(icon.size.width, 0.01), height: Math.max(icon.size.height, 0.01) },
        network: icon.network,
        fills: [],
        strokes: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
        strokeWeight: 2,
        strokeCap: 'round',
        strokeJoin: 'round',
      },
      group,
    );
    return group;
  },
});
