import { invert } from '@oblik/core';
import type { BlendMode as OblikBlendMode } from '@oblik/format';
import { ellipsePath } from '@oblik/vector';
import type { CanvasKit, Paint, Path, RuntimeEffect, Shader } from 'canvaskit-wasm';
import type { SceneItem, ScenePaint, SceneStroke } from '../scene/types';
import type { TextEngine, TextLayout } from '../text/engine';
import {
  isolates,
  toSkBlendMode,
  toSkCap,
  toSkColor,
  toSkJoin,
  toSkMatrix,
  toSkPath,
} from './convert';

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
  dispose(): void;
}

export function buildResources(ck: CanvasKit, item: SceneItem, text?: TextEngine): ItemResources {
  const owned: { delete(): void }[] = [];
  const keep = <T extends { delete(): void }>(object: T): T => {
    owned.push(object);
    return object;
  };

  const strokePaints = item.stroke?.paints ?? [];
  const paintCount = item.fills.length + strokePaints.length;
  const hasChildren = item.children.length > 0;
  const needsEffect = item.opacity < 1 || isolates(item.blendMode);

  // Con una sola pintura y sin hijos, la opacidad y la fusión del nodo se aplican a la
  // pintura misma: ahorra una capa, que es lo más caro de dibujar.
  let alpha = 1;
  let blend: OblikBlendMode | undefined;
  let layer: Paint | undefined;
  if (needsEffect && (paintCount > 0 || hasChildren)) {
    const only = !hasChildren && paintCount === 1 ? (item.fills[0] ?? strokePaints[0]) : undefined;
    if (only && (!isolates(item.blendMode) || !isolates(only.blendMode))) {
      alpha = item.opacity;
      blend = isolates(item.blendMode) ? item.blendMode : undefined;
    } else {
      layer = keep(new ck.Paint());
      layer.setAlphaf(item.opacity);
      layer.setBlendMode(toSkBlendMode(ck, item.blendMode));
    }
  }

  const fills = item.fills.map((paint) => keep(makePaint(ck, paint, alpha, blend)));
  const strokes = item.stroke
    ? strokePaints.map((paint) =>
        keep(makeStrokePaint(ck, paint, item.stroke as SceneStroke, alpha, blend)),
      )
    : [];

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
      if (item.stroke?.align !== 'center') clip = unionOf(ck, fillPaths, keep);
    }
  } else if (
    geometry?.kind === 'ellipse' &&
    strokes.length > 0 &&
    item.stroke?.align !== 'center'
  ) {
    const path = toSkPath(ck, ellipsePath(geometry.width, geometry.height));
    if (path) clip = keep(path);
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
      keep(layout.paragraph);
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

// ── Pinturas ───────────────────────────────────────────────────────────────────

function makePaint(
  ck: CanvasKit,
  paint: ScenePaint,
  alpha: number,
  blend: OblikBlendMode | undefined,
): Paint {
  const result = new ck.Paint();
  result.setAntiAlias(true);
  result.setBlendMode(toSkBlendMode(ck, blend ?? paint.blendMode));
  if (paint.kind === 'solid') {
    result.setColor(toSkColor(ck, paint.color, paint.opacity * alpha));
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
  blend: OblikBlendMode | undefined,
): Paint {
  const result = makePaint(ck, paint, alpha, blend);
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
  paint: Exclude<ScenePaint, { kind: 'solid' }>,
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
