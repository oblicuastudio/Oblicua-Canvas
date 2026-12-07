import {
  type DocumentStore,
  multiply,
  type NodeId,
  type Rect,
  scaling,
  transformRect,
} from '@oblik/core';
import type {
  Color,
  CornerRadius,
  NodeProps,
  NodePropsOf,
  Paint,
  SceneNodeType,
  TextStyle,
} from '@oblik/format';
import {
  closedPolyline,
  networkOutline,
  networkRegions,
  type PathCommand,
  pathBounds,
  polygonPoints,
  roundedPolyline,
  starPoints,
} from '@oblik/vector';
import type { RGBA, SceneGeometry, SceneItem, ScenePaint, SceneStroke } from './types';

/** Hasta que llegue el texto real (H6), los textos se ven como bloques tenues. */
export const TEXT_PLACEHOLDER_OPACITY = 0.4;

type ShapeProps = Extract<NodeProps, { size: unknown }>;

/**
 * Arma el `SceneItem` de un nodo de escena a partir del documento. Usa las transformaciones
 * globales que ya cachea `core`.
 */
export function buildItem(doc: DocumentStore, id: NodeId, page: NodeId): SceneItem {
  const node = doc.require(id) as Extract<NodeProps, { type: SceneNodeType }>;
  const parent = doc.parentOf(id) ?? page;
  const children = doc.childrenOf(id);

  if (node.type === 'group') {
    return {
      id,
      type: node.type,
      page,
      parent,
      children: [...children],
      visible: node.visible,
      locked: node.locked,
      opacity: node.opacity,
      blendMode: node.blendMode,
      transform: node.transform,
      worldTransform: doc.worldTransform(id),
      box: undefined,
      geometry: undefined,
      fills: [],
      stroke: undefined,
      clipsContent: false,
      bounds: undefined,
    };
  }

  const geometry = geometryOf(node);
  const closed = geometry.kind !== 'path' || geometry.fill.length > 0;
  const { width, height } = node.size;
  const fills =
    node.type === 'line'
      ? []
      : paintsOf(node.fills, width, height, node.type === 'text' ? TEXT_PLACEHOLDER_OPACITY : 1);
  const stroke = node.type === 'text' ? undefined : strokeOf(node, closed);

  const local = localBoundsOf(geometry);
  const outset = stroke ? strokeOutset(stroke, geometry) : 0;
  const bounds = local
    ? transformRect(doc.worldTransform(id), {
        x: local.x - outset,
        y: local.y - outset,
        width: local.width + outset * 2,
        height: local.height + outset * 2,
      })
    : undefined;

  return {
    id,
    type: node.type,
    page,
    parent,
    children: [...children],
    visible: node.visible,
    locked: node.locked,
    opacity: node.opacity,
    blendMode: node.blendMode,
    transform: node.transform,
    worldTransform: doc.worldTransform(id),
    box: { x: 0, y: 0, width, height },
    geometry,
    fills,
    stroke,
    clipsContent: node.type === 'frame' && node.clipsContent,
    bounds,
  };
}

// ── Geometría ──────────────────────────────────────────────────────────────────

export function geometryOf(node: ShapeProps): SceneGeometry {
  const { width, height } = node.size;
  switch (node.type) {
    case 'frame':
    case 'rectangle':
      return { kind: 'rect', width, height, radii: radiiOf(node.cornerRadius) };
    case 'ellipse':
      return { kind: 'ellipse', width, height };
    case 'polygon': {
      const outline = roundedPolyline(
        polygonPoints(node.pointCount, width, height),
        node.cornerRadius,
      );
      return { kind: 'path', fill: [{ commands: outline, fillRule: 'nonzero' }], outline };
    }
    case 'star': {
      const outline = roundedPolyline(
        starPoints(node.pointCount, node.innerRadius, width, height),
        node.cornerRadius,
      );
      return { kind: 'path', fill: [{ commands: outline, fillRule: 'nonzero' }], outline };
    }
    case 'line':
      return {
        kind: 'path',
        fill: [],
        outline: [
          ['M', 0, 0],
          ['L', width, 0],
        ],
      };
    case 'vector':
      return {
        kind: 'path',
        fill: networkRegions(node.network),
        outline: networkOutline(node.network),
      };
    case 'text':
      return {
        kind: 'path',
        fill: [{ commands: textPlaceholder(node), fillRule: 'nonzero' }],
        outline: [],
      };
  }
}

function radiiOf(radius: CornerRadius): [number, number, number, number] {
  return typeof radius === 'number' ? [radius, radius, radius, radius] : [...radius];
}

function localBoundsOf(geometry: SceneGeometry): Rect | undefined {
  if (geometry.kind !== 'path') {
    return { x: 0, y: 0, width: geometry.width, height: geometry.height };
  }
  const commands: PathCommand[] = [...geometry.outline];
  for (const area of geometry.fill) commands.push(...area.commands);
  return pathBounds(commands);
}

/**
 * Cuánto puede salirse el trazo de la geometría, en unidades locales. Es conservador:
 * cubre las puntas de inglete hasta su límite y los extremos cuadrados en diagonal.
 */
function strokeOutset(stroke: SceneStroke, geometry: SceneGeometry): number {
  const side = stroke.align === 'inside' ? 0 : stroke.align === 'center' ? 0.5 : 1;
  const corners =
    geometry.kind === 'ellipse'
      ? 1
      : geometry.kind === 'rect' || stroke.join !== 'miter'
        ? Math.SQRT2
        : Math.max(stroke.miterLimit, Math.SQRT2);
  return stroke.weight * side * corners;
}

/**
 * Bloques que ocupan el lugar de cada línea del texto, hasta que llegue SkParagraph (H6).
 * El ancho se estima con medio cuerpo por carácter.
 */
function textPlaceholder(node: NodePropsOf<'text'>): PathCommand[] {
  const { width } = node.size;
  const fontSize = node.style.fontSize;
  const lineHeight = lineHeightOf(node.style);
  const barHeight = fontSize * 0.6;
  const commands: PathCommand[] = [];
  node.characters.split('\n').forEach((line, i) => {
    const length = line.trimEnd().length;
    if (length === 0) return;
    const estimated = length * fontSize * 0.55;
    const barWidth = width > 0 ? Math.min(width, estimated) : estimated;
    const x =
      node.style.textAlign === 'center'
        ? (width - barWidth) / 2
        : node.style.textAlign === 'right'
          ? width - barWidth
          : 0;
    const y = i * lineHeight + (lineHeight - barHeight) / 2;
    commands.push(
      ...closedPolyline([
        { x, y },
        { x: x + barWidth, y },
        { x: x + barWidth, y: y + barHeight },
        { x, y: y + barHeight },
      ]),
    );
  });
  return commands;
}

function lineHeightOf(style: TextStyle): number {
  switch (style.lineHeight.unit) {
    case 'px':
      return style.lineHeight.value;
    case 'percent':
      return (style.fontSize * style.lineHeight.value) / 100;
    case 'auto':
      return style.fontSize * 1.2;
  }
}

// ── Pinturas ───────────────────────────────────────────────────────────────────

/** Pinturas visibles, con los gradientes ubicados en el espacio local del nodo. */
export function paintsOf(
  paints: readonly Paint[],
  width: number,
  height: number,
  opacityFactor = 1,
): ScenePaint[] {
  const result: ScenePaint[] = [];
  for (const paint of paints) {
    if (!paint.visible || paint.opacity <= 0) continue;
    const opacity = paint.opacity * opacityFactor;
    if (paint.type === 'solid') {
      result.push({ kind: 'solid', color: rgba(paint.color), opacity, blendMode: paint.blendMode });
      continue;
    }
    result.push({
      kind: GRADIENT_KINDS[paint.type],
      // Skia necesita las paradas en orden; con posiciones iguales se respeta el orden original.
      stops: paint.stops
        .map((stop) => ({ position: stop.position, color: rgba(stop.color) }))
        .sort((a, b) => a.position - b.position),
      matrix: multiply(scaling(width, height), paint.transform),
      opacity,
      blendMode: paint.blendMode,
    });
  }
  return result;
}

const GRADIENT_KINDS = {
  'linear-gradient': 'linear',
  'radial-gradient': 'radial',
  'angular-gradient': 'angular',
  'diamond-gradient': 'diamond',
} as const;

function rgba(color: Color): RGBA {
  return { r: color.r, g: color.g, b: color.b, a: color.a };
}

function strokeOf(node: ShapeProps, closed: boolean): SceneStroke | undefined {
  if (node.strokeWeight <= 0) return undefined;
  const paints = paintsOf(node.strokes, node.size.width, node.size.height);
  if (paints.length === 0) return undefined;
  return {
    paints,
    weight: node.strokeWeight,
    align: closed ? node.strokeAlign : 'center',
    dashes: normalizeDashes(node.strokeDashes),
    cap: node.strokeCap,
    join: node.strokeJoin,
    miterLimit: node.strokeMiterLimit,
  };
}

/** Como en SVG: una lista impar se repite para quedar par, y una lista sin largo es continua. */
function normalizeDashes(dashes: readonly number[]): number[] {
  if (dashes.reduce((sum, dash) => sum + dash, 0) <= 0) return [];
  return dashes.length % 2 === 0 ? [...dashes] : [...dashes, ...dashes];
}
