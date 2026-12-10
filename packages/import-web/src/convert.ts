import { CLIPBOARD_KIND, type ClipboardPayload, createId } from '@oblicua-canvas/core';
import { FORMAT_VERSION, SceneNode } from '@oblicua-canvas/format';
import {
  normalizeNetwork,
  type PathCommand,
  parseSvgPath,
  pathToNetwork,
  transformPath,
} from '@oblicua-canvas/vector';
import type {
  CapturedBox,
  CapturedImage,
  CapturedNode,
  CapturedPaint,
  CapturedText,
  CapturedVector,
  Matrix,
  ResolvedImage,
  Rgba,
  WebCapture,
} from './types';

/**
 * De la captura de una página a capas (H37, ADR 0053): un marco del ancho de la página con
 * sus secciones, botones y enlaces como marcos con nombre, los textos línea por línea en su
 * lugar exacto, las imágenes como rellenos y los íconos SVG como vectores editables.
 */

type Json = Record<string, unknown>;

export interface ConvertOptions {
  /** Nombre del marco; por defecto, el título de la página y el ancho. */
  name?: string;
}

const round = (v: number) => Math.round(v * 100) / 100;
const at = (x: number, y: number): Matrix => [1, 0, 0, 1, round(x), round(y)];
const solid = (color: Rgba) => ({ type: 'solid', color });

/** Lugar y tamaño de una capa, girada alrededor de su centro si hace falta. */
function place(n: CapturedNode, ox: number, oy: number) {
  if (!n.rot) return { transform: at(n.x - ox, n.y - oy), size: size(n.w, n.h) };
  const { angle, cx, cy, w, h } = n.rot;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = cx - (c * w) / 2 + (s * h) / 2;
  const y = cy - (s * w) / 2 - (c * h) / 2;
  return { transform: [c, s, -s, c, round(x - ox), round(y - oy)], size: size(w, h) };
}

const size = (w: number, h: number) => ({
  width: Math.max(0.01, round(w)),
  height: Math.max(0.01, round(h)),
});

function cornerRadius(r: number[] | undefined): number | number[] {
  const [a = 0, b = 0, c = 0, d = 0] = r ?? [];
  return a === b && b === c && c === d ? round(a) : [a, b, c, d].map(round);
}

class Converter {
  private readonly images: ReadonlyMap<number, ResolvedImage>;

  constructor(images: ReadonlyMap<number, ResolvedImage>) {
    this.images = images;
  }

  private imagePaint(index: number | undefined, fit?: string): Json | undefined {
    const image = index === undefined ? undefined : this.images.get(index);
    if (!image) return undefined;
    return {
      type: 'image',
      asset: image.key,
      imageSize: { width: image.width, height: image.height },
      scaleMode: fit === 'contain' || fit === 'scale-down' ? 'fit' : 'fill',
    };
  }

  private paints(fills: readonly CapturedPaint[]): Json[] {
    const out: Json[] = [];
    for (const fill of fills) {
      if (fill.type === 'image-url') {
        const paint = this.imagePaint(fill.index);
        if (paint) out.push(paint);
      } else out.push(fill as Json);
    }
    return out;
  }

  convert(n: CapturedNode, ox: number, oy: number): Json[] {
    switch (n.k) {
      case 'box':
        return this.box(n, ox, oy);
      case 'text':
        return this.text(n, ox, oy);
      case 'image':
        return this.image(n, ox, oy);
      case 'vector':
        return this.vector(n, ox, oy);
    }
    return [];
  }

  private box(n: CapturedBox, ox: number, oy: number): Json[] {
    const opacity = Math.min(1, n.opacity ?? 1);
    const effects: Json[] = n.shadows.map((s) => ({
      type: s.inset ? 'inner-shadow' : 'drop-shadow',
      color: s.color,
      offset: { x: s.x, y: s.y },
      radius: s.blur,
      spread: s.spread,
    }));
    if (n.blur) effects.push({ type: 'layer-blur', radius: n.blur });
    if (n.backdrop) effects.push({ type: 'background-blur', radius: n.backdrop });
    const fills = this.paints(n.fills);
    const base = {
      id: createId(),
      name: n.name ?? 'div',
      ...place(n, ox, oy),
      fills,
      strokes: n.stroke ? [solid(n.stroke.color)] : [],
      strokeWeight: n.stroke?.width ?? 1,
      strokeAlign: 'inside',
      cornerRadius: cornerRadius(n.radius),
      effects,
      opacity,
    };
    // Bordes distintos en cada lado: una capa fina por lado.
    const x = n.x - ox;
    const y = n.y - oy;
    const sides: Json[] = [];
    (n.sides ?? []).forEach((side, i) => {
      if (!side) return;
      const [sx, sy, sw, sh] =
        i === 0
          ? [x, y, n.w, side.w]
          : i === 1
            ? [x + n.w - side.w, y, side.w, n.h]
            : i === 2
              ? [x, y + n.h - side.w, n.w, side.w]
              : [x, y, side.w, n.h];
      sides.push({
        id: createId(),
        type: 'rectangle',
        name: 'Borde',
        transform: at(sx, sy),
        size: size(sw, sh),
        fills: [solid(side.c)],
        opacity,
      });
    });

    if ((n.clip || n.group) && n.children.length > 0) {
      const children: Json[] = [];
      if (n.rot) {
        // Marco girado: los hijos van en sus coordenadas sin girar.
        const { angle, cx, cy, w, h } = n.rot;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        for (const child of n.children) {
          const ccx = child.rot ? child.rot.cx : child.x + child.w / 2;
          const ccy = child.rot ? child.rot.cy : child.y + child.h / 2;
          const cw = child.rot ? child.rot.w : child.w;
          const ch = child.rot ? child.rot.h : child.h;
          const dx = ccx - cx;
          const dy = ccy - cy;
          const lx = c * dx + s * dy + w / 2;
          const ly = -s * dx + c * dy + h / 2;
          const { rot: _, ...rest } = child;
          children.push(
            ...this.convert(
              { ...rest, x: lx - cw / 2, y: ly - ch / 2, w: cw, h: ch } as CapturedNode,
              0,
              0,
            ),
          );
        }
      } else {
        for (const child of n.children) children.push(...this.convert(child, n.x, n.y));
      }
      if (children.length === 0 && fills.length === 0 && base.strokes.length === 0) return sides;
      return [{ ...base, type: 'frame', clipsContent: Boolean(n.clip), children }, ...sides];
    }
    if (fills.length === 0 && base.strokes.length === 0 && effects.length === 0) return sides;
    return [{ ...base, type: 'rectangle' }, ...sides];
  }

  private text(n: CapturedText, ox: number, oy: number): Json[] {
    const font = n.font;
    const opacity = Math.min(1, n.opacity ?? 1);
    const parts =
      n.perLine && n.perLine.length > 0
        ? n.perLine
        : [{ text: n.lines.join('\n'), x: n.x, y: n.y, w: n.w, h: n.h }];
    // Un degradado en un texto partido sigue de una línea a la otra, como en el navegador.
    const totalW = parts.reduce((sum, part) => sum + part.w, 0);
    let before = 0;
    const nodes: Json[] = [];
    for (const part of parts) {
      let fills: Json[] = font.color && font.color.a > 0 ? [solid(font.color)] : [];
      if (font.gradient && font.gradient.paints.length > 0) {
        const g =
          parts.length > 1
            ? { x: part.x - before, y: part.y, w: totalW, h: part.h }
            : font.gradient.box;
        fills = font.gradient.paints
          .filter((paint) => paint.type !== 'image-url')
          .map((paint) => {
            if (paint.type === 'solid') return paint as Json;
            const m = paint.transform;
            // Del espacio normalizado de la caja del degradado al de la línea.
            const sx = g.w / part.w;
            const sy = g.h / part.h;
            const tx = (g.x - part.x) / part.w;
            const ty = (g.y - part.y) / part.h;
            return {
              ...paint,
              transform: [
                m[0] * sx,
                m[1] * sy,
                m[2] * sx,
                m[3] * sy,
                m[4] * sx + tx,
                m[5] * sy + ty,
              ],
            };
          });
      }
      before += part.w;
      if (fills.length === 0 || part.text.trim() === '') continue;
      // Cada línea en su caja exacta, con el interlineado de CSS repartido arriba y abajo.
      const extra = 6;
      const lineHeight = font.lineHeight > 0 ? font.lineHeight : part.h;
      nodes.push({
        id: createId(),
        type: 'text',
        name: part.text.replace(/\n/g, ' ').slice(0, 50),
        transform: at(part.x - ox, part.y - oy - (lineHeight - part.h) / 2),
        size: size(part.w + extra, lineHeight * part.text.split('\n').length),
        characters: part.text,
        fills,
        opacity,
        style: {
          fontFamily: font.family || 'Inter',
          fontWeight: Math.min(1000, Math.max(1, Math.round(font.weight))),
          fontStyle: font.italic ? 'italic' : 'normal',
          fontSize: Math.max(0.5, font.size),
          lineHeight: { unit: 'px', value: Math.max(0.5, round(lineHeight)) },
          letterSpacing: { unit: 'px', value: round(font.letterSpacing) },
          textAlign: 'left',
          textCase:
            font.transform === 'uppercase'
              ? 'upper'
              : font.transform === 'lowercase'
                ? 'lower'
                : font.transform === 'capitalize'
                  ? 'title'
                  : 'original',
          textDecoration: font.decoration.includes('underline')
            ? 'underline'
            : font.decoration.includes('line-through')
              ? 'strikethrough'
              : 'none',
        },
        autoResize: 'height',
      });
    }
    return nodes;
  }

  private image(n: CapturedImage, ox: number, oy: number): Json[] {
    const paint = this.imagePaint(n.source?.index, n.fit);
    if (!paint) return [];
    return [
      {
        id: createId(),
        type: 'rectangle',
        name: n.name || 'Imagen',
        ...place(n, ox, oy),
        fills: [paint],
        cornerRadius: cornerRadius(n.radius),
        opacity: Math.min(1, n.opacity ?? 1),
      },
    ];
  }

  private vector(n: CapturedVector, ox: number, oy: number): Json[] {
    const children: Json[] = [];
    for (const shape of n.shapes) {
      let commands: PathCommand[];
      try {
        commands = transformPath(
          [shape.m[0], shape.m[1], shape.m[2], shape.m[3], shape.m[4] - n.x, shape.m[5] - n.y],
          parseSvgPath(shape.d),
        );
      } catch {
        continue;
      }
      if (commands.length < 2) continue;
      const normal = normalizeNetwork(pathToNetwork(commands, shape.rule));
      children.push({
        id: createId(),
        type: 'vector',
        name: 'Trazo',
        transform: at(normal.offset.x, normal.offset.y),
        size: size(normal.size.width, normal.size.height),
        network: normal.network,
        fills: shape.fill ? [solid(shape.fill)] : [],
        strokes: shape.stroke ? [solid(shape.stroke)] : [],
        strokeWeight: shape.stroke ? Math.max(0, round(shape.sw)) : 1,
        strokeCap: shape.cap === 'round' ? 'round' : shape.cap === 'square' ? 'square' : 'none',
        strokeJoin: shape.join === 'round' ? 'round' : shape.join === 'bevel' ? 'bevel' : 'miter',
      });
    }
    if (children.length === 0) return [];
    return [
      {
        id: createId(),
        type: 'frame',
        name: n.name || 'Ícono',
        transform: at(n.x - ox, n.y - oy),
        size: size(n.w, n.h),
        fills: [],
        clipsContent: false,
        opacity: Math.min(1, n.opacity ?? 1),
        children,
      },
    ];
  }
}

/** Nombre del marco: el título de la página (o su dominio) y el ancho. */
export function frameName(capture: Pick<WebCapture, 'url' | 'title' | 'width'>): string {
  const host = capture.url.replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0] ?? capture.url;
  const title = capture.title.trim() || host;
  return `${title.slice(0, 60)} · ${Math.round(capture.width)}`;
}

/**
 * Convierte la captura en lo que pega el editor: un marco con la página entera. `images` dice
 * qué asset le tocó a cada imagen de la captura; las que no están, se omiten.
 */
export function captureToPayload(
  capture: WebCapture,
  images: ReadonlyMap<number, ResolvedImage>,
  options: ConvertOptions = {},
): ClipboardPayload {
  const converter = new Converter(images);
  const children: Json[] = [];
  for (const node of capture.nodes) children.push(...converter.convert(node, 0, 0));
  const background =
    capture.background && capture.background.a > 0 ? capture.background : undefined;
  const frame = SceneNode.parse({
    id: createId(),
    type: 'frame',
    name: options.name ?? frameName(capture),
    transform: [1, 0, 0, 1, 0, 0],
    size: size(capture.width, capture.height),
    fills: [solid(background ?? { r: 1, g: 1, b: 1, a: 1 })],
    clipsContent: true,
    children,
  });
  return { kind: CLIPBOARD_KIND, formatVersion: FORMAT_VERSION, nodes: [frame] };
}
