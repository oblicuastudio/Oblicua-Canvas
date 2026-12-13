import {
  type DocumentStore,
  type Matrix,
  multiply,
  type NodeId,
  type Rect,
  scaling,
  transformRect,
  translation,
  unionRects,
} from '@oblicua-canvas/core';
import {
  type Color,
  type CornerRadius,
  type Effect,
  type ImageFilters,
  type ImagePaint,
  isFrameLike,
  type NodeProps,
  type Paint,
  type SceneNodeType,
} from '@oblicua-canvas/format';
import {
  booleanResult,
  networkOutline,
  networkRegions,
  type PathBoolean,
  type PathCommand,
  pathBounds,
  polygonPoints,
  roundedPolyline,
  starPoints,
} from '@oblicua-canvas/vector';
import { sceneTextOf } from '../text/content';
import type { TextLayouter } from '../text/engine';
import type { RGBA, SceneEffect, SceneGeometry, SceneItem, ScenePaint, SceneStroke } from './types';
import { connectorGeometry, shapeWithTextGeometry } from './whiteboard-shapes';

type ShapeProps = Extract<NodeProps, { size: unknown }>;

/**
 * Arma el `SceneItem` de un nodo de escena a partir del documento. Usa las transformaciones
 * globales que ya cachea `core`. Con `text`, la caja de un texto incluye lo que se sale de
 * ella (un texto de tamaño fijo puede desbordar); sin él, es su tamaño.
 */
export function buildItem(
  doc: DocumentStore,
  id: NodeId,
  page: NodeId,
  text?: TextLayouter,
  pathOps?: PathBoolean,
): SceneItem {
  const node = doc.require(id) as Extract<NodeProps, { type: SceneNodeType }>;
  const parent = doc.parentOf(id) ?? page;
  const children = doc.childrenOf(id);

  if (node.type === 'boolean') return buildBoolean(doc, id, page, parent, children, pathOps);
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
      text: undefined,
      effects: effectsOf(node.effects),
      isMask: node.isMask,
      maskType: node.maskType,
      clipsContent: false,
      bounds: undefined,
    };
  }

  const geometry = geometryOf(node);
  const closed = geometry.kind !== 'path' || geometry.fill.length > 0;
  const { width, height } = node.size;
  const fills = node.type === 'line' ? [] : paintsOf(node.fills, width, height);
  // Los trazos de texto llegan más adelante: por ahora un texto solo se rellena.
  const stroke = node.type === 'text' ? undefined : strokeOf(node, closed);
  const content = node.type === 'text' ? sceneTextOf(node) : undefined;

  const own = localBoundsOf(geometry);
  const local = content && text && own ? (unionRects([own, text.extent(content)]) ?? own) : own;
  const outset = stroke ? strokeOutset(stroke, geometry) : 0;
  const effects = effectsOf(node.effects);
  const bounds = local
    ? transformRect(
        doc.worldTransform(id),
        effectBounds(
          {
            x: local.x - outset,
            y: local.y - outset,
            width: local.width + outset * 2,
            height: local.height + outset * 2,
          },
          effects,
        ),
      )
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
    text: content,
    effects,
    isMask: node.isMask,
    maskType: node.maskType,
    clipsContent: isFrameLike(node.type) && 'clipsContent' in node && node.clipsContent,
    bounds,
  };
}

/**
 * Operación booleana: su geometría es el resultado de combinar las áreas de sus hijos (que
 * no se dibujan), pintado con sus propios rellenos y trazos. Sin PathOps se aproxima con la
 * unión.
 */
function buildBoolean(
  doc: DocumentStore,
  id: NodeId,
  page: NodeId,
  parent: NodeId,
  children: readonly NodeId[],
  pathOps: PathBoolean | undefined,
): SceneItem {
  const node = doc.require(id) as Extract<NodeProps, { type: 'boolean' }>;
  const fill = booleanResult(doc, id, pathOps);
  const geometry: SceneGeometry = {
    kind: 'path',
    fill,
    outline: fill.flatMap((area) => area.commands),
  };
  const local = localBoundsOf(geometry);
  const box = local ?? { x: 0, y: 0, width: 0, height: 0 };
  const shift = (paints: ScenePaint[]) => paints.map((paint) => movePaint(paint, box.x, box.y));
  const fills = shift(paintsOf(node.fills, box.width, box.height));
  const strokePaints =
    node.strokeWeight > 0 ? shift(paintsOf(node.strokes, box.width, box.height)) : [];
  const stroke: SceneStroke | undefined =
    strokePaints.length > 0
      ? {
          paints: strokePaints,
          weight: node.strokeWeight,
          align: node.strokeAlign,
          dashes: normalizeDashes(node.strokeDashes),
          cap: node.strokeCap,
          join: node.strokeJoin,
          miterLimit: node.strokeMiterLimit,
        }
      : undefined;
  const effects = effectsOf(node.effects);
  const outset = stroke ? strokeOutset(stroke, geometry) : 0;
  const bounds = local
    ? transformRect(
        doc.worldTransform(id),
        effectBounds(
          {
            x: local.x - outset,
            y: local.y - outset,
            width: local.width + outset * 2,
            height: local.height + outset * 2,
          },
          effects,
        ),
      )
    : undefined;
  return {
    id,
    type: 'boolean',
    page,
    parent,
    children: [...children],
    visible: node.visible,
    locked: node.locked,
    opacity: node.opacity,
    blendMode: node.blendMode,
    transform: node.transform,
    worldTransform: doc.worldTransform(id),
    box,
    geometry,
    fills,
    stroke,
    text: undefined,
    effects,
    isMask: node.isMask,
    maskType: node.maskType,
    clipsContent: false,
    bounds,
  };
}

/** Corre una pintura de gradiente o imagen al origen de la caja (las booleanas no empiezan en 0, 0). */
function movePaint(paint: ScenePaint, dx: number, dy: number): ScenePaint {
  if (paint.kind === 'solid' || (dx === 0 && dy === 0)) return paint;
  return { ...paint, matrix: multiply(translation(dx, dy), paint.matrix) };
}

// ── Geometría ──────────────────────────────────────────────────────────────────

export function geometryOf(node: ShapeProps): SceneGeometry {
  const { width, height } = node.size;
  switch (node.type) {
    case 'section':
      return { kind: 'rect', width, height, radii: [2, 2, 2, 2] };
    case 'sticky':
      return { kind: 'rect', width, height, radii: [4, 4, 4, 4] };
    case 'shapeWithText':
      return shapeWithTextGeometry(node.shape, width, height);
    case 'connector':
      return connectorGeometry(node);
    case 'frame':
    case 'component':
    case 'componentSet':
    case 'instance':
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
      // La caja del texto: se toma por toda ella. Lo que se dibuja es el párrafo.
      return { kind: 'rect', width, height, radii: [0, 0, 0, 0] };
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
    if (paint.type === 'image') {
      result.push({
        kind: 'image',
        asset: paint.asset,
        imageSize: paint.imageSize,
        matrix: imageMatrix(paint, width, height),
        tile: paint.scaleMode === 'tile' ? 'repeat' : 'decal',
        colorMatrix: imageColorMatrix(paint.filters),
        opacity,
        blendMode: paint.blendMode,
      });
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

/**
 * De los píxeles de la imagen al espacio local de un nodo de `width` × `height`, según el
 * modo de escala (como Figma): `fill` cubre y recorta, `fit` entra entera y centrada,
 * `crop` usa la transformación guardada (en el espacio normalizado del nodo) y `tile` repite
 * la imagen desde la esquina a su escala.
 */
export function imageMatrix(
  paint: Pick<ImagePaint, 'scaleMode' | 'imageSize' | 'transform' | 'scale'>,
  width: number,
  height: number,
): Matrix {
  const { width: iw, height: ih } = paint.imageSize;
  switch (paint.scaleMode) {
    case 'fill':
    case 'fit': {
      const pick = paint.scaleMode === 'fill' ? Math.max : Math.min;
      const s = pick(width / iw, height / ih);
      return [s, 0, 0, s, (width - iw * s) / 2, (height - ih * s) / 2];
    }
    case 'crop':
      return multiply(scaling(width, height), multiply(paint.transform, scaling(1 / iw, 1 / ih)));
    case 'tile':
      return scaling(paint.scale);
  }
}

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/**
 * Matriz de color (4×5 por filas, la traslación de 0 a 1 como en Skia) para los ajustes de
 * una imagen: primero la saturación, después la exposición (×2^e) y el contraste (alrededor
 * del gris medio). Sin ajustes, `undefined`.
 */
export function imageColorMatrix(filters: ImageFilters): number[] | undefined {
  const { exposure, contrast, saturation } = filters;
  if (exposure === 0 && contrast === 0 && saturation === 0) return undefined;
  const s = 1 + saturation;
  const gain = 2 ** exposure * (1 + contrast);
  const offset = -0.5 * contrast;
  const rows: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const sat = (LUMA[column] ?? 0) * (1 - s) + (row === column ? s : 0);
      rows.push(sat * gain);
    }
    rows.push(0, offset);
  }
  rows.push(0, 0, 0, 1, 0);
  return rows;
}

// ── Efectos ────────────────────────────────────────────────────────────────────

/** Efectos visibles. El radio de desenfoque de Figma equivale a dos sigmas de Skia. */
export function effectsOf(effects: readonly Effect[]): SceneEffect[] {
  const result: SceneEffect[] = [];
  for (const effect of effects) {
    if (!effect.visible) continue;
    if (effect.type === 'drop-shadow' || effect.type === 'inner-shadow') {
      if (effect.color.a <= 0) continue;
      result.push({
        kind: effect.type,
        color: rgba(effect.color),
        offset: effect.offset,
        sigma: effect.radius / 2,
        spread: effect.spread,
      });
    } else if (effect.radius > 0) {
      result.push({ kind: effect.type, sigma: effect.radius / 2 });
    }
  }
  return result;
}

/** La caja de lo que dibuja un nodo, agrandada por sus sombras y su desenfoque. */
export function effectBounds(rect: Rect, effects: readonly SceneEffect[]): Rect {
  const boxes = [rect];
  for (const effect of effects) {
    if (effect.kind === 'drop-shadow') {
      const grow = effect.sigma * 3 + Math.max(0, effect.spread);
      boxes.push({
        x: rect.x + effect.offset.x - grow,
        y: rect.y + effect.offset.y - grow,
        width: rect.width + grow * 2,
        height: rect.height + grow * 2,
      });
    }
  }
  let result = unionRects(boxes) ?? rect;
  for (const effect of effects) {
    if (effect.kind !== 'layer-blur') continue;
    const grow = effect.sigma * 3;
    result = {
      x: result.x - grow,
      y: result.y - grow,
      width: result.width + grow * 2,
      height: result.height + grow * 2,
    };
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
