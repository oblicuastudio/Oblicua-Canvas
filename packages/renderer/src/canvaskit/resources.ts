import { invert, multiply, scaling } from '@oblicua-canvas/core';
import type { BlendMode as OblicuaBlendMode } from '@oblicua-canvas/format';
import { ellipsePath } from '@oblicua-canvas/vector';
import type { CanvasKit, ImageFilter, Paint, Path, RuntimeEffect, Shader } from 'canvaskit-wasm';
import type { SceneEffect, SceneItem, ScenePaint, SceneShadow, SceneStroke } from '../scene/types';
import type { TextEngine, TextLayout } from '../text/engine';
import {
  isolates,
  toSkBlendMode,
  toSkCap,
  toSkColor,
  toSkJoin,
  toSkMatrix,
  toSkPath,
  toSkRRect,
} from './convert';
import type { ImageLibrary } from './images';

/**
 * Objetos de Skia de un nodo, armados una vez por versión del `SceneItem`.
 * Viven en el heap de WASM: hay que liberarlos con `dispose`.
 */
export interface ItemResources {
  readonly item: SceneItem;
  /** Capa para la opacidad o la fusión del nodo, si no se pudo incorporar a su pintura. */
  readonly layer: Paint | undefined;
  readonly fills: readonly Paint[];
  readonly strokes: readonly Paint[];
  /** Geometría `path`: un path por área rellena. */
  readonly fillPaths: readonly Path[];
  /** Geometría `path`: el contorno que se traza. */
  readonly outline: Path | undefined;
  /**
   * Geometrías `path` y `ellipse`: la forma como path, para recortar trazos de adentro o de
   * afuera (en `path`, la unión de sus áreas).
   */
  readonly clip: Path | undefined;
  /** Textos: un párrafo por relleno, ya ubicado (sin motor de texto, ninguno). */
  readonly paragraphs: readonly TextLayout[];
  /** Sombras interiores: lo que queda fuera de la forma, corrido y desenfocado. */
  readonly innerShadows: readonly { readonly path: Path; readonly paint: Paint }[];
  /** Desenfoque de fondo: el filtro para el `backdrop` de una capa recortada a la forma. */
  readonly backgroundBlur: ImageFilter | undefined;
  dispose(): void;
}

export function buildResources(
  ck: CanvasKit,
  item: SceneItem,
  text?: TextEngine,
  images?: ImageLibrary,
): ItemResources {
  const owned: { delete(): void }[] = [];
  const keep = <T extends { delete(): void }>(object: T): T => {
    owned.push(object);
    return object;
  };

  const strokePaints = item.stroke?.paints ?? [];
  const paintCount = item.fills.length + strokePaints.length;
  const hasChildren = item.children.length > 0;
  const needsEffect = item.opacity < 1 || isolates(item.blendMode);
  const filter = layerFilter(ck, item.effects, keep);

  // Con una sola pintura y sin hijos, la opacidad y la fusión del nodo se aplican a la
  // pintura misma: ahorra una capa, que es lo más caro de dibujar. Las sombras y el
  // desenfoque de la capa siempre necesitan una.
  let alpha = 1;
  let blend: OblicuaBlendMode | undefined;
  let layer: Paint | undefined;
  if (filter || (needsEffect && (paintCount > 0 || hasChildren))) {
    const only =
      !filter && !hasChildren && paintCount === 1 ? (item.fills[0] ?? strokePaints[0]) : undefined;
    if (only && (!isolates(item.blendMode) || !isolates(only.blendMode))) {
      alpha = item.opacity;
      blend = isolates(item.blendMode) ? item.blendMode : undefined;
    } else {
      layer = keep(new ck.Paint());
      layer.setAlphaf(item.opacity);
      layer.setBlendMode(toSkBlendMode(ck, item.blendMode));
      if (filter) layer.setImageFilter(filter);
    }
  }

  const fills = item.fills.map((paint) => keep(makePaint(ck, paint, alpha, blend, images)));
  const strokes = item.stroke
    ? strokePaints.map((paint) =>
        keep(makeStrokePaint(ck, paint, item.stroke as SceneStroke, alpha, blend, images)),
      )
    : [];
  // La forma como path hace falta para recortar: trazos de adentro o de afuera, sombras
  // interiores y desenfoque de fondo (los textos todavía no tienen estos dos efectos).
  const shaped =
    !item.text &&
    (item.effects.some((effect) => isShapeEffect(effect)) ||
      (item.isMask && item.maskType === 'vector'));

  const fillPaths: Path[] = [];
  let outline: Path | undefined;
  let clip: Path | undefined;
  const geometry = item.geometry;
  if (geometry?.kind === 'path') {
    for (const area of geometry.fill) {
      const path = toSkPath(ck, area.commands, area.fillRule);
      if (path) fillPaths.push(keep(path));
    }
    if (strokes.length > 0) {
      const path = toSkPath(ck, geometry.outline);
      if (path) outline = keep(path);
    }
    if ((strokes.length > 0 && item.stroke?.align !== 'center') || shaped) {
      clip = unionOf(ck, fillPaths, keep);
    }
  } else if (
    geometry?.kind === 'ellipse' &&
    ((strokes.length > 0 && item.stroke?.align !== 'center') || shaped)
  ) {
    const path = toSkPath(ck, ellipsePath(geometry.width, geometry.height));
    if (path) clip = keep(path);
  }

  const innerShadows: { path: Path; paint: Paint }[] = [];
  let backgroundBlur: ImageFilter | undefined;
  if (shaped && geometry) {
    let shape = clip;
    if (geometry.kind === 'rect') {
      const builder = new ck.PathBuilder();
      builder.addRRect(toSkRRect(geometry));
      shape = keep(builder.detachAndDelete());
    }
    for (const effect of item.effects) {
      if (effect.kind === 'background-blur') {
        backgroundBlur ??= keep(
          ck.ImageFilter.MakeBlur(effect.sigma, effect.sigma, ck.TileMode.Clamp, null),
        );
      } else if (effect.kind === 'inner-shadow' && shape) {
        const shadow = innerShadow(ck, shape, effect, alpha, keep);
        if (shadow) innerShadows.push(shadow);
      }
    }
  }

  const paragraphs: TextLayout[] = [];
  if (item.text && text) {
    // Una capa por relleno: en cada una, cada tramo se pinta con su relleno de ese lugar
    // (el propio, o el del texto). Un tramo sin relleno en esa capa no se ve en ella.
    const own = item.text.spans.map((span) =>
      span.fills ? span.fills.map((paint) => keep(makePaint(ck, paint, alpha, blend))) : undefined,
    );
    const layers = Math.max(fills.length, ...own.map((list) => list?.length ?? 0));
    for (let layer = 0; layer < layers; layer++) {
      const layout = text.layout(item.text, (span) => (own[span] ?? fills)[layer]);
      for (const block of layout.blocks) {
        keep(block.paragraph);
        if (block.marker) keep(block.marker.paragraph);
      }
      paragraphs.push(layout);
    }
  }

  return {
    item,
    layer,
    fills,
    strokes,
    fillPaths,
    outline,
    clip,
    paragraphs,
    innerShadows,
    backgroundBlur,
    dispose() {
      for (const object of owned) object.delete();
      owned.length = 0;
    },
  };
}

function unionOf(
  ck: CanvasKit,
  paths: readonly Path[],
  keep: <T extends { delete(): void }>(object: T) => T,
): Path | undefined {
  const [first, ...rest] = paths;
  if (!first) return undefined;
  let result = first;
  for (const path of rest) {
    const combined = ck.Path.MakeFromOp(result, path, ck.PathOp.Union);
    if (combined) result = keep(combined);
  }
  return result;
}

// ── Efectos ────────────────────────────────────────────────────────────────────

function isShapeEffect(effect: SceneEffect): boolean {
  return effect.kind === 'inner-shadow' || effect.kind === 'background-blur';
}

/**
 * Filtro de la capa del nodo: sus sombras (debajo del contenido, en orden) y, si tiene, el
 * desenfoque de la capa sobre todo. El `spread` agranda (o achica) la silueta antes de
 * desenfocarla. Sin sombras ni desenfoque, `undefined`.
 */
function layerFilter(
  ck: CanvasKit,
  effects: readonly SceneEffect[],
  keep: <T extends { delete(): void }>(object: T) => T,
): ImageFilter | undefined {
  let shadows: ImageFilter | undefined;
  for (const effect of effects) {
    if (effect.kind !== 'drop-shadow') continue;
    const spread =
      effect.spread > 0
        ? keep(ck.ImageFilter.MakeDilate(effect.spread, effect.spread, null))
        : effect.spread < 0
          ? keep(ck.ImageFilter.MakeErode(-effect.spread, -effect.spread, null))
          : null;
    const shadow = keep(
      ck.ImageFilter.MakeDropShadowOnly(
        effect.offset.x,
        effect.offset.y,
        effect.sigma,
        effect.sigma,
        toSkColor(ck, effect.color),
        spread,
      ),
    );
    shadows = shadows
      ? keep(ck.ImageFilter.MakeBlend(ck.BlendMode.SrcOver, shadows, shadow))
      : shadow;
  }
  // `null` es el contenido mismo de la capa: va arriba de las sombras.
  let result = shadows
    ? keep(ck.ImageFilter.MakeBlend(ck.BlendMode.SrcOver, shadows, null))
    : undefined;
  for (const effect of effects) {
    if (effect.kind !== 'layer-blur') continue;
    result = keep(
      ck.ImageFilter.MakeBlur(effect.sigma, effect.sigma, ck.TileMode.Decal, result ?? null),
    );
  }
  return result;
}

/**
 * Sombra interior: lo que queda fuera de la forma (un rectángulo grande con la forma como
 * agujero), corrido y desenfocado; se dibuja recortado a la forma. Con `spread`, el borde
 * de la forma se engorda hacia adentro con un trazo del doble de ancho.
 */
function innerShadow(
  ck: CanvasKit,
  shape: Path,
  effect: SceneShadow,
  alpha: number,
  keep: <T extends { delete(): void }>(object: T) => T,
): { path: Path; paint: Paint } | undefined {
  const [left = 0, top = 0, right = 0, bottom = 0] = shape.getBounds();
  const margin =
    Math.abs(effect.offset.x) +
    Math.abs(effect.offset.y) +
    effect.sigma * 4 +
    Math.abs(effect.spread) +
    1;
  const builder = new ck.PathBuilder();
  builder.addRect(ck.LTRBRect(left - margin, top - margin, right + margin, bottom + margin));
  const frame = builder.detachAndDelete();
  let outside = ck.Path.MakeFromOp(frame, shape, ck.PathOp.Difference);
  frame.delete();
  if (!outside) return undefined;
  if (effect.spread > 0) {
    const ring = shape.makeStroked({ width: effect.spread * 2 });
    if (ring) {
      const grown = ck.Path.MakeFromOp(outside, ring, ck.PathOp.Union);
      ring.delete();
      if (grown) {
        outside.delete();
        outside = grown;
      }
    }
  }
  const moved = new ck.PathBuilder(outside);
  moved.offset(effect.offset.x, effect.offset.y);
  const path = keep(moved.detachAndDelete());
  // Copiar con el builder vuelve a la regla por defecto: el agujero tiene que seguir vacío.
  path.setFillType(outside.getFillType());
  outside.delete();
  return { path, paint: keep(shadowPaint(ck, effect, alpha)) };
}

function shadowPaint(ck: CanvasKit, effect: SceneShadow, alpha: number): Paint {
  const paint = new ck.Paint();
  paint.setAntiAlias(true);
  paint.setColor(toSkColor(ck, effect.color, alpha));
  if (effect.sigma > 0) {
    const blur = ck.MaskFilter.MakeBlur(ck.BlurStyle.Normal, effect.sigma, true);
    paint.setMaskFilter(blur);
    blur.delete();
  }
  return paint;
}

// ── Pinturas ───────────────────────────────────────────────────────────────────

/** Lugar vacío mientras la imagen no llegó: un gris muy suave, como en Figma. */
const IMAGE_PLACEHOLDER = { r: 0.5, g: 0.5, b: 0.5, a: 0.15 };

function makePaint(
  ck: CanvasKit,
  paint: ScenePaint,
  alpha: number,
  blend: OblicuaBlendMode | undefined,
  images?: ImageLibrary,
): Paint {
  const result = new ck.Paint();
  result.setAntiAlias(true);
  result.setBlendMode(toSkBlendMode(ck, blend ?? paint.blendMode));
  if (paint.kind === 'solid') {
    result.setColor(toSkColor(ck, paint.color, paint.opacity * alpha));
    return result;
  }
  if (paint.kind === 'image') {
    const image = images?.get(paint.asset);
    if (!image) {
      result.setColor(toSkColor(ck, IMAGE_PLACEHOLDER, paint.opacity * alpha));
      return result;
    }
    const tile = paint.tile === 'repeat' ? ck.TileMode.Repeat : ck.TileMode.Decal;
    // La copia en memoria puede ser más chica que la real (MAX_IMAGE_SIDE): la matriz va en
    // píxeles reales, así que se escala para que la imagen ocupe lo mismo.
    const ratio = paint.imageSize.width / image.width();
    const matrix =
      Math.abs(ratio - 1) < 1e-6 ? paint.matrix : multiply(paint.matrix, scaling(ratio));
    const shader = image.makeShaderOptions(
      tile,
      tile,
      ck.FilterMode.Linear,
      ck.MipmapMode.Linear,
      toSkMatrix(matrix),
    );
    result.setShader(shader);
    shader.delete();
    if (paint.colorMatrix) {
      const colorFilter = ck.ColorFilter.MakeMatrix([...paint.colorMatrix]);
      result.setColorFilter(colorFilter);
      colorFilter.delete();
    }
    result.setAlphaf(paint.opacity * alpha);
    return result;
  }
  const shader = gradientShader(ck, paint);
  if (shader) {
    result.setShader(shader);
    shader.delete();
    result.setAlphaf(paint.opacity * alpha);
  } else {
    result.setColor(ck.TRANSPARENT);
  }
  return result;
}

/**
 * Pintura de trazo. Skia traza centrado: para trazos de adentro o de afuera se dibuja el
 * doble de ancho y se recorta con la forma (ver `drawer.ts`).
 */
function makeStrokePaint(
  ck: CanvasKit,
  paint: ScenePaint,
  stroke: SceneStroke,
  alpha: number,
  blend: OblicuaBlendMode | undefined,
  images?: ImageLibrary,
): Paint {
  const result = makePaint(ck, paint, alpha, blend, images);
  result.setStyle(ck.PaintStyle.Stroke);
  result.setStrokeWidth(stroke.align === 'center' ? stroke.weight : stroke.weight * 2);
  result.setStrokeCap(toSkCap(ck, stroke.cap));
  result.setStrokeJoin(toSkJoin(ck, stroke.join));
  result.setStrokeMiter(stroke.miterLimit);
  if (stroke.dashes.length > 0) {
    const dash = ck.PathEffect.MakeDash([...stroke.dashes], 0);
    result.setPathEffect(dash);
    dash.delete();
  }
  return result;
}

const DIAMOND_SKSL = `
uniform shader ramp;
half4 main(float2 p) {
  float t = (abs(p.x - 0.5) + abs(p.y - 0.5)) * 2.0;
  return ramp.eval(float2(t, 0.0));
}`;

const diamondEffects = new WeakMap<CanvasKit, RuntimeEffect>();

function diamondEffect(ck: CanvasKit): RuntimeEffect | undefined {
  let effect = diamondEffects.get(ck);
  if (!effect) {
    effect = ck.RuntimeEffect.Make(DIAMOND_SKSL) ?? undefined;
    if (effect) diamondEffects.set(ck, effect);
  }
  return effect;
}

/** Shader del gradiente, o `undefined` si no se puede ubicar (por ejemplo, un nodo de tamaño 0). */
function gradientShader(
  ck: CanvasKit,
  paint: Exclude<ScenePaint, { kind: 'solid' | 'image' }>,
): Shader | undefined {
  if (!invert(paint.matrix)) return undefined;
  const colors = paint.stops.map((stop) => toSkColor(ck, stop.color));
  const positions = paint.stops.map((stop) => stop.position);
  const local = toSkMatrix(paint.matrix);
  const clamp = ck.TileMode.Clamp;
  switch (paint.kind) {
    case 'linear':
      return ck.Shader.MakeLinearGradient([0, 0.5], [1, 0.5], colors, positions, clamp, local);
    case 'radial':
      return ck.Shader.MakeRadialGradient([0.5, 0.5], 0.5, colors, positions, clamp, local);
    case 'angular':
      return ck.Shader.MakeSweepGradient(0.5, 0.5, colors, positions, clamp, local);
    case 'diamond': {
      const effect = diamondEffect(ck);
      if (!effect) return undefined;
      const ramp = ck.Shader.MakeLinearGradient([0, 0], [1, 0], colors, positions, clamp);
      const shader = effect.makeShaderWithChildren([], [ramp], local);
      ramp.delete();
      return shader;
    }
  }
}
