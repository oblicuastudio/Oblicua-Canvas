import {
  applyToPoint,
  type CreateInput,
  defineCommand,
  invert,
  type Matrix,
  ModelError,
  type NodeId,
  type Rect,
  sceneTargets,
  unionRects,
  type Vec2,
} from '@oblicua-canvas/core';
import type { NodeProps, Paint, VectorNetwork } from '@oblicua-canvas/format';
import { exactPathBounds } from './bezier';
import { booleanResult, type PathBoolean } from './boolean';
import { normalizeNetwork, pathToNetwork } from './edit';
import type { PathCommand } from './path';
import { ellipsePath, polygonPoints, roundedPolyline, roundedRectPath, starPoints } from './shapes';
import { colorAlpha, parseSvgColor, type SvgGradient, type SvgShape } from './svg';

/**
 * Comandos sobre vectores (ADR 0025). Viven en `@oblicua-canvas/vector` porque necesitan su geometría
 * (`core` no depende de este paquete); se registran como cualquier otro comando.
 */

export interface SetVectorNetworkArgs {
  id: NodeId;
  /** Red nueva, en el espacio local actual del vector. */
  network: VectorNetwork;
  mergeKey?: string;
}

/**
 * Fija la red de un vector. Como en Figma, la red se guarda con su caja empezando en (0, 0):
 * si los puntos se salen, el nodo se corre para compensar (no se mueve en pantalla) y su
 * tamaño pasa a ser el de la red.
 */
export const setVectorNetwork = defineCommand<SetVectorNetworkArgs>({
  id: 'vector.network',
  run(ctx, args) {
    const node = ctx.doc.get(args.id);
    if (node?.type !== 'vector') throw new ModelError('not-found', `"${args.id}" no es un vector`);
    const normal = normalizeNetwork(args.network);
    const [a, b, c, d, e, f] = node.transform;
    const { x, y } = normal.offset;
    if (x !== 0 || y !== 0) {
      ctx.tx.set(args.id, 'transform', [
        a,
        b,
        c,
        d,
        tidy(e + a * x + c * y),
        tidy(f + b * x + d * y),
      ]);
    }
    ctx.tx.set(args.id, 'network', normal.network);
    ctx.tx.set(args.id, 'size', normal.size);
  },
  mergeKey: (args) => args.mergeKey,
});

function tidy(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

// ── Aplanar ────────────────────────────────────────────────────────────────────

/** Contorno de una forma, en su espacio local (`undefined` si no se puede aplanar). */
export function shapeOutline(
  node: NodeProps,
): { commands: PathCommand[]; open: boolean } | undefined {
  if (!('size' in node)) return undefined;
  const { width, height } = node.size;
  switch (node.type) {
    case 'rectangle': {
      const r = node.cornerRadius;
      const radii = typeof r === 'number' ? ([r, r, r, r] as const) : r;
      return { commands: roundedRectPath(width, height, radii), open: false };
    }
    case 'ellipse':
      return { commands: ellipsePath(width, height), open: false };
    case 'polygon':
      return {
        commands: roundedPolyline(polygonPoints(node.pointCount, width, height), node.cornerRadius),
        open: false,
      };
    case 'star':
      return {
        commands: roundedPolyline(
          starPoints(node.pointCount, node.innerRadius, width, height),
          node.cornerRadius,
        ),
        open: false,
      };
    case 'line':
      return {
        commands: [
          ['M', 0, 0],
          ['L', width, 0],
        ],
        open: true,
      };
    default:
      return undefined;
  }
}

export interface FlattenNodesArgs {
  ids?: readonly NodeId[];
  /** Para aplanar operaciones booleanas con su forma exacta (sin ellas, la unión). */
  pathOps?: PathBoolean;
}

/**
 * Aplanar (Ctrl/⌘+E, como en Figma): rectángulos, elipses, polígonos, estrellas y líneas
 * pasan a vectores que se ven igual (mismo lugar, relleno, trazo y nombre). Devuelve los
 * vectores nuevos, que quedan elegidos.
 */
export const flattenNodes = defineCommand<FlattenNodesArgs | undefined, NodeId[]>({
  id: 'vector.flatten',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const result: NodeId[] = [];
    for (const id of sceneTargets(doc, args?.ids ?? ctx.selection)) {
      const node = doc.require(id);
      const parent = doc.parentOf(id);
      if (node.type === 'boolean' && parent !== undefined) {
        // La operación booleana pasa a ser un vector con su forma actual (como Figma).
        const areas = booleanResult(doc, id, args?.pathOps);
        const commands = areas.flatMap((area) => area.commands);
        if (commands.length === 0) {
          result.push(id);
          continue;
        }
        const normal = normalizeNetwork(pathToNetwork(commands, areas[0]?.fillRule ?? 'nonzero'));
        const [a, b, c, d, e, f] = node.transform;
        const { x, y } = normal.offset;
        const index = doc.indexOf(id);
        tx.delete(id);
        result.push(
          tx.create(
            'vector',
            {
              name: node.name,
              visible: node.visible,
              locked: node.locked,
              opacity: node.opacity,
              blendMode: node.blendMode,
              effects: node.effects,
              transform: [a, b, c, d, tidy(e + a * x + c * y), tidy(f + b * x + d * y)],
              size: normal.size,
              fills: node.fills,
              strokes: node.strokes,
              strokeWeight: node.strokeWeight,
              strokeAlign: node.strokeAlign,
              strokeDashes: node.strokeDashes,
              strokeCap: node.strokeCap,
              strokeJoin: node.strokeJoin,
              strokeMiterLimit: node.strokeMiterLimit,
              exportSettings: node.exportSettings,
              pluginData: node.pluginData,
              network: normal.network,
            } as CreateInput<'vector'>,
            parent,
            index,
          ),
        );
        continue;
      }
      const outline = shapeOutline(node);
      if (!outline || parent === undefined || node.type === 'vector') {
        result.push(id);
        continue;
      }
      if (!('transform' in node) || !('fills' in node)) continue;
      const normal = normalizeNetwork(pathToNetwork(outline.commands));
      const [a, b, c, d, e, f] = node.transform;
      const { x, y } = normal.offset;
      const index = doc.indexOf(id);
      tx.delete(id);
      const copy = tx.create(
        'vector',
        {
          name: node.name,
          visible: node.visible,
          locked: node.locked,
          opacity: node.opacity,
          blendMode: node.blendMode,
          transform: [a, b, c, d, tidy(e + a * x + c * y), tidy(f + b * x + d * y)],
          size: normal.size,
          fills: outline.open ? [] : node.fills,
          strokes: node.strokes,
          strokeWeight: node.strokeWeight,
          strokeAlign: outline.open ? 'center' : node.strokeAlign,
          strokeDashes: node.strokeDashes,
          strokeCap: node.strokeCap,
          strokeJoin: node.strokeJoin,
          strokeMiterLimit: node.strokeMiterLimit,
          exportSettings: node.exportSettings,
          pluginData: node.pluginData,
          network: normal.network,
        } as CreateInput<'vector'>,
        parent,
        index,
      );
      result.push(copy);
    }
    ctx.select(result);
    return result;
  },
});

// ── Pegar SVG ──────────────────────────────────────────────────────────────────

export interface PasteSvgArgs {
  shapes: readonly SvgShape[];
  /** Contenedor (por defecto, la página). */
  parent?: NodeId;
  /** Dónde va el centro de lo pegado, en coordenadas de la página. */
  center: Vec2;
  /** Nombre de cada vector ("Vector") y del grupo si hay varios ("SVG"). */
  name: string;
  groupName: string;
}

/**
 * Pega figuras de un SVG como vectores (uno por figura; si son varias, en un grupo), con su
 * relleno y su trazo, centradas en `center`. Devuelve lo creado, que queda elegido.
 */
export const pasteSvg = defineCommand<PasteSvgArgs, NodeId | undefined>({
  id: 'vector.pasteSvg',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const shapes = args.shapes.filter((shape) => shape.commands.length > 1);
    if (shapes.length === 0) return undefined;
    const boxes = shapes
      .map((shape) => exactPathBounds(shape.commands))
      .filter((b): b is Rect => !!b);
    const all = unionRects(boxes);
    if (!all) return undefined;
    const parent = args.parent ?? ctx.currentPage;
    const toParent: Matrix = invert(doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
    const corner = applyToPoint(toParent, {
      x: args.center.x - all.width / 2,
      y: args.center.y - all.height / 2,
    });
    const container =
      shapes.length > 1
        ? tx.create(
            'group',
            { name: args.groupName, transform: [1, 0, 0, 1, corner.x, corner.y] },
            parent,
          )
        : undefined;
    const created: NodeId[] = [];
    for (const shape of shapes) {
      const normal = normalizeNetwork(pathToNetwork(shape.commands, shape.fillRule));
      const fill = parseSvgColor(shape.fill);
      const stroke = shape.stroke === undefined ? undefined : parseSvgColor(shape.stroke);
      const paint = (
        color: { r: number; g: number; b: number },
        opacity: number | undefined,
        source: string | undefined,
        gradient: SvgGradient | undefined,
      ): Paint => {
        const base = { opacity: opacity ?? 1, visible: true, blendMode: 'normal' } as const;
        const { width, height } = normal.size;
        if (gradient && width > 0 && height > 0) {
          // De las coordenadas de la figura al espacio de 0 a 1 de su caja.
          const [a, b, c, d, e, f] = gradient.matrix;
          return {
            ...base,
            type: gradient.kind === 'linear' ? 'linear-gradient' : 'radial-gradient',
            stops: gradient.stops.map((stop) => ({ ...stop })),
            transform: [
              a / width,
              b / height,
              c / width,
              d / height,
              (e - normal.offset.x) / width,
              (f - normal.offset.y) / height,
            ],
          };
        }
        return { ...base, type: 'solid', color: { ...color, a: colorAlpha(source) } };
      };
      const x = normal.offset.x - all.x;
      const y = normal.offset.y - all.y;
      created.push(
        tx.create(
          'vector',
          {
            name: args.name,
            transform: container ? [1, 0, 0, 1, x, y] : [1, 0, 0, 1, corner.x + x, corner.y + y],
            size: normal.size,
            network: normal.network,
            fills: fill ? [paint(fill, shape.fillOpacity, shape.fill, shape.fillGradient)] : [],
            strokes: stroke
              ? [paint(stroke, shape.strokeOpacity, shape.stroke, shape.strokeGradient)]
              : [],
            strokeWeight: stroke ? (shape.strokeWidth ?? 1) : 1,
            ...(stroke && shape.strokeCap ? { strokeCap: shape.strokeCap } : {}),
            ...(stroke && shape.strokeJoin ? { strokeJoin: shape.strokeJoin } : {}),
            ...(shape.opacity !== undefined ? { opacity: shape.opacity } : {}),
          },
          container ?? parent,
        ),
      );
    }
    const result = container ?? (created[0] as NodeId);
    ctx.select([result]);
    return result;
  },
});
