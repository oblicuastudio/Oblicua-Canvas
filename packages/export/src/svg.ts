import { type Matrix, type NodeId, type Rect, unionRects } from '@oblicua-canvas/core';
import type { BlendMode } from '@oblicua-canvas/format';
import type {
  SceneGeometry,
  SceneItem,
  ScenePaint,
  SceneStroke,
  SceneText,
  TextEngine,
} from '@oblicua-canvas/renderer';
import {
  effectBounds,
  type RGBA,
  type Scene,
  type SceneEffect,
  type SceneImagePaint,
} from '@oblicua-canvas/renderer';
import { type PathCommand, pathToSvg, roundedRectPath } from '@oblicua-canvas/vector';

/**
 * SVG semántico desde el modelo (docs/arquitectura.md §4.9, ADR 0026): grupos con el nombre
 * de cada capa, rectángulos y elipses como tales, paths para el resto, `<text>` para los textos
 * y gradientes en `<defs>`. No se rasteriza nada: el resultado se puede editar a mano.
 */
export interface SvgExportOptions {
  /**
   * Motor de texto: con él, cada línea va en su lugar (con los cortes de línea reales). Sin él,
   * se corta solo en los saltos de línea del texto.
   */
  text?: TextEngine | undefined;
  /** Nombre de cada capa: es el `id` de su elemento (como Figma). Sin él, el id del nodo. */
  nameOf?: ((id: NodeId) => string | undefined) | undefined;
  /**
   * Bytes de cada imagen (por su clave), para incrustarlas en base64. Sin ellos, o si falta
   * una, ese relleno queda vacío.
   */
  assetOf?: ((key: string) => SvgAsset | undefined) | undefined;
}

export interface SvgAsset {
  readonly mime: string;
  /** Los bytes en base64. */
  readonly base64: string;
}

/** Exporta nodos (con sus hijos) como un documento SVG, en el recuadro de lo que dibujan. */
export function exportSvg(
  scene: Scene,
  ids: readonly NodeId[],
  options: SvgExportOptions = {},
): string {
  const writer = new SvgWriter(scene, options);
  const boxes = ids
    .map((id) => subtreeBounds(scene, id))
    .filter((box): box is Rect => box !== undefined);
  const bounds = unionRects(boxes) ?? { x: 0, y: 0, width: 0, height: 0 };
  const body = ids
    .map((id) => {
      const item = scene.get(id);
      if (!item) return '';
      // La raíz se ubica con su transformación en la página.
      return writer.item(item, item.worldTransform);
    })
    .join('');
  const defs = writer.defs();
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(bounds.width)}" height="${n(bounds.height)}" viewBox="${n(bounds.x)} ${n(bounds.y)} ${n(bounds.width)} ${n(bounds.height)}" fill="none">`,
    defs ? `<defs>${defs}</defs>` : '',
    body,
    '</svg>\n',
  ].join('');
}

/** Caja de lo que dibuja un nodo y sus hijos (con trazos), en la página. */
export function subtreeBounds(scene: Scene, id: NodeId): Rect | undefined {
  const boxes: Rect[] = [];
  const visit = (current: NodeId) => {
    const item = scene.get(current);
    if (!item?.visible) return;
    if (item.bounds) boxes.push(item.bounds);
    for (const child of item.children) visit(child);
  };
  visit(id);
  return unionRects(boxes);
}

class SvgWriter {
  private readonly scene: Scene;
  private readonly options: SvgExportOptions;
  private readonly definitions: string[] = [];
  private readonly usedIds = new Set<string>();
  private counter = 0;

  constructor(scene: Scene, options: SvgExportOptions) {
    this.scene = scene;
    this.options = options;
  }

  defs(): string {
    return this.definitions.join('');
  }

  item(item: SceneItem, transform: Matrix): string {
    if (!item.visible) return '';
    const attrs = [
      `id="${this.uniqueId(item)}"`,
      isIdentity(transform) ? '' : `transform="matrix(${transform.map(n).join(' ')})"`,
      item.opacity < 1 ? `opacity="${n(item.opacity)}"` : '',
      blend(item.blendMode),
      this.filter(item),
    ]
      .filter(Boolean)
      .join(' ');
    // Los hijos de una operación booleana dan forma al resultado: no se exportan aparte.
    const children = item.type === 'boolean' ? '' : this.children(item.children);
    if (!item.geometry) return `<g ${attrs}>${children}</g>`;

    const own = item.text ? this.text(item, item.text) : this.fills(item, item.geometry);
    let inner = children;
    if (children && item.clipsContent) {
      const clip = this.newId('recorte');
      this.definitions.push(`<clipPath id="${clip}">${this.shape(item.geometry, '')}</clipPath>`);
      inner = `<g clip-path="url(#${clip})">${children}</g>`;
    }
    const strokes = item.stroke ? this.strokes(item.geometry, item.stroke) : '';
    return `<g ${attrs}>${own}${inner}${strokes}</g>`;
  }

  /**
   * Hijos en orden. Una máscara no se exporta como tal: recorta a los hermanos de encima con
   * `<mask>` (alfa o luminancia) o `<clipPath>` (de forma).
   */
  private children(ids: readonly NodeId[]): string {
    const parts: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      const child = this.scene.get(ids[i] as NodeId);
      if (!child) continue;
      if (!child.isMask || !child.visible) {
        parts.push(this.item(child, child.transform));
        continue;
      }
      const rest = this.children(ids.slice(i + 1));
      if (!rest) break;
      if (child.maskType === 'vector' && child.geometry) {
        const id = this.newId('recorte');
        const transform = isIdentity(child.transform)
          ? ''
          : ` transform="matrix(${child.transform.map(n).join(' ')})"`;
        this.definitions.push(
          `<clipPath id="${id}"><g${transform}>${this.shape(child.geometry, '')}</g></clipPath>`,
        );
        parts.push(`<g clip-path="url(#${id})">${rest}</g>`);
      } else {
        const id = this.newId('mascara');
        const content = this.item({ ...child, isMask: false }, child.transform);
        const type = child.maskType === 'luminance' ? '' : ' style="mask-type:alpha"';
        this.definitions.push(
          `<mask id="${id}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"${type}>${content}</mask>`,
        );
        parts.push(`<g mask="url(#${id})">${rest}</g>`);
      }
      break;
    }
    return parts.join('');
  }

  // ── Formas y pinturas ────────────────────────────────────────────────────────

  private fills(item: SceneItem, geometry: SceneGeometry): string {
    return item.fills
      .map((paint) => this.shape(geometry, this.paintAttrs(paint, 'fill', item)))
      .join('');
  }

  private strokes(geometry: SceneGeometry, stroke: SceneStroke): string {
    const common = [
      `stroke-width="${n(stroke.align === 'center' ? stroke.weight : stroke.weight * 2)}"`,
      stroke.cap !== 'none'
        ? `stroke-linecap="${stroke.cap === 'round' ? 'round' : 'square'}"`
        : '',
      stroke.join !== 'miter'
        ? `stroke-linejoin="${stroke.join}"`
        : `stroke-miterlimit="${n(stroke.miterLimit)}"`,
      stroke.dashes.length > 0 ? `stroke-dasharray="${stroke.dashes.map(n).join(' ')}"` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const body = stroke.paints
      .map((paint) =>
        this.outline(geometry, `fill="none" ${this.paintAttrs(paint, 'stroke')} ${common}`),
      )
      .join('');
    if (stroke.align === 'center') return body;
    // SVG traza centrado: adentro se recorta con la forma, afuera se enmascara.
    const id = this.newId(stroke.align === 'inside' ? 'adentro' : 'afuera');
    if (stroke.align === 'inside') {
      this.definitions.push(`<clipPath id="${id}">${this.shape(geometry, '')}</clipPath>`);
      return `<g clip-path="url(#${id})">${body}</g>`;
    }
    this.definitions.push(
      `<mask id="${id}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><rect x="-100000" y="-100000" width="200000" height="200000" fill="white"/>${this.shape(geometry, 'fill="black"')}</mask>`,
    );
    return `<g mask="url(#${id})">${body}</g>`;
  }

  /** La forma rellena (rectángulo, elipse o paths), con los atributos dados. */
  private shape(geometry: SceneGeometry, attrs: string): string {
    const extra = attrs ? ` ${attrs}` : '';
    switch (geometry.kind) {
      case 'rect': {
        const [tl, tr, br, bl] = geometry.radii;
        if (tl === tr && tr === br && br === bl) {
          const radius =
            tl > 0 ? ` rx="${n(Math.min(tl, geometry.width / 2, geometry.height / 2))}"` : '';
          return `<rect width="${n(geometry.width)}" height="${n(geometry.height)}"${radius}${extra}/>`;
        }
        return `<path d="${d(roundedRectPath(geometry.width, geometry.height, geometry.radii))}"${extra}/>`;
      }
      case 'ellipse':
        return `<ellipse cx="${n(geometry.width / 2)}" cy="${n(geometry.height / 2)}" rx="${n(geometry.width / 2)}" ry="${n(geometry.height / 2)}"${extra}/>`;
      case 'path':
        return geometry.fill
          .map(
            (area) =>
              `<path d="${d(area.commands)}"${area.fillRule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${extra}/>`,
          )
          .join('');
    }
  }

  /** El contorno que se traza (en paths abiertos, el camino; en el resto, la forma). */
  private outline(geometry: SceneGeometry, attrs: string): string {
    if (geometry.kind === 'path') return `<path d="${d(geometry.outline)}" ${attrs}/>`;
    return this.shape(geometry, attrs);
  }

  private paintAttrs(paint: ScenePaint, kind: 'fill' | 'stroke', _item?: SceneItem): string {
    const mode =
      paint.blendMode !== 'normal' ? ` style="mix-blend-mode:${cssBlend(paint.blendMode)}"` : '';
    if (paint.kind === 'solid') {
      const alpha = paint.color.a * paint.opacity;
      return `${kind}="${hex(paint.color)}"${alpha < 1 ? ` ${kind}-opacity="${n(alpha)}"` : ''}${mode}`;
    }
    const id = paint.kind === 'image' ? this.image(paint) : this.gradient(paint);
    if (!id) return `${kind}="none"`;
    return `${kind}="url(#${id})"${paint.opacity < 1 ? ` ${kind}-opacity="${n(paint.opacity)}"` : ''}${mode}`;
  }

  /**
   * Imagen como `<pattern>` incrustado. Fuera del mosaico, la celda del patrón es enorme, así
   * la imagen no se repite (como el `decal` del lienzo).
   */
  private image(paint: SceneImagePaint): string | undefined {
    const asset = this.options.assetOf?.(paint.asset);
    if (!asset) return undefined;
    const id = this.newId('imagen');
    const { width, height } = paint.imageSize;
    const cell = paint.tile === 'repeat' ? 1 : 1000;
    let filter = '';
    if (paint.colorMatrix) {
      const filterId = this.newId('ajustes');
      this.definitions.push(
        `<filter id="${filterId}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${paint.colorMatrix.map(n).join(' ')}"/></filter>`,
      );
      filter = ` filter="url(#${filterId})"`;
    }
    this.definitions.push(
      `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(width * cell)}" height="${n(height * cell)}" patternTransform="matrix(${paint.matrix.map(n).join(' ')})"><image width="${n(width)}" height="${n(height)}" preserveAspectRatio="none" href="data:${asset.mime};base64,${asset.base64}"${filter}/></pattern>`,
    );
    return id;
  }

  /**
   * Sombras y desenfoque de la capa como `<filter>` (como los exporta Figma). El desenfoque de
   * fondo no tiene equivalente en SVG: se omite.
   */
  private filter(item: SceneItem): string {
    const effects = item.effects.filter((effect) => effect.kind !== 'background-blur');
    if (effects.length === 0) return '';
    const id = this.newId('efectos');
    const parts: string[] = [];
    const shadows: string[] = [];
    const inner: string[] = [];
    let step = 0;
    for (const effect of effects) {
      if (effect.kind !== 'drop-shadow' && effect.kind !== 'inner-shadow') continue;
      step++;
      const flood = `<feFlood flood-color="${hex(effect.color)}" flood-opacity="${n(effect.color.a)}" result="color${step}"/>`;
      if (effect.kind === 'drop-shadow') {
        let source = 'SourceAlpha';
        if (effect.spread !== 0) {
          const operator = effect.spread > 0 ? 'dilate' : 'erode';
          parts.push(
            `<feMorphology in="SourceAlpha" operator="${operator}" radius="${n(Math.abs(effect.spread))}" result="spread${step}"/>`,
          );
          source = `spread${step}`;
        }
        parts.push(
          `<feOffset in="${source}" dx="${n(effect.offset.x)}" dy="${n(effect.offset.y)}" result="offset${step}"/>`,
          `<feGaussianBlur in="offset${step}" stdDeviation="${n(effect.sigma)}" result="blur${step}"/>`,
          flood,
          `<feComposite in="color${step}" in2="blur${step}" operator="in" result="shadow${step}"/>`,
        );
        shadows.push(`shadow${step}`);
      } else {
        parts.push(
          `<feComponentTransfer in="SourceAlpha" result="outside${step}"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>`,
        );
        let source = `outside${step}`;
        if (effect.spread > 0) {
          parts.push(
            `<feMorphology in="${source}" operator="dilate" radius="${n(effect.spread)}" result="spread${step}"/>`,
          );
          source = `spread${step}`;
        }
        parts.push(
          `<feOffset in="${source}" dx="${n(effect.offset.x)}" dy="${n(effect.offset.y)}" result="offset${step}"/>`,
          `<feGaussianBlur in="offset${step}" stdDeviation="${n(effect.sigma)}" result="blur${step}"/>`,
          flood,
          `<feComposite in="color${step}" in2="blur${step}" operator="in" result="tinted${step}"/>`,
          `<feComposite in="tinted${step}" in2="SourceAlpha" operator="in" result="inner${step}"/>`,
        );
        inner.push(`inner${step}`);
      }
    }
    const merged = [...shadows, 'SourceGraphic', ...inner];
    let last = 'SourceGraphic';
    if (merged.length > 1) {
      parts.push(
        `<feMerge result="merged">${merged.map((name) => `<feMergeNode in="${name}"/>`).join('')}</feMerge>`,
      );
      last = 'merged';
    }
    for (const effect of effects) {
      if (effect.kind !== 'layer-blur') continue;
      step++;
      parts.push(
        `<feGaussianBlur in="${last}" stdDeviation="${n(effect.sigma)}" result="blur${step}"/>`,
      );
      last = `blur${step}`;
    }
    this.definitions.push(
      `<filter id="${id}" ${filterRegion(item, effects)} color-interpolation-filters="sRGB">${parts.join('')}</filter>`,
    );
    return `filter="url(#${id})"`;
  }

  private gradient(paint: Exclude<ScenePaint, { kind: 'solid' | 'image' }>): string {
    const id = this.newId('gradiente');
    const stops = paint.stops
      .map(
        (stop) =>
          `<stop offset="${n(stop.position)}" stop-color="${hex(stop.color)}"${stop.color.a < 1 ? ` stop-opacity="${n(stop.color.a)}"` : ''}/>`,
      )
      .join('');
    const transform = `gradientUnits="userSpaceOnUse" gradientTransform="matrix(${paint.matrix.map(n).join(' ')})"`;
    switch (paint.kind) {
      case 'linear':
        this.definitions.push(
          `<linearGradient id="${id}" x1="0" y1="0.5" x2="1" y2="0.5" ${transform}>${stops}</linearGradient>`,
        );
        break;
      case 'radial':
      case 'diamond':
        // SVG no tiene gradiente de diamante: se aproxima con uno radial.
        this.definitions.push(
          `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5" ${transform}>${stops}</radialGradient>`,
        );
        break;
      case 'angular':
        // SVG no tiene gradiente angular: se aproxima con uno lineal de las mismas paradas.
        this.definitions.push(
          `<linearGradient id="${id}" x1="0" y1="0.5" x2="1" y2="0.5" ${transform}>${stops}</linearGradient>`,
        );
        break;
    }
    return id;
  }

  // ── Texto ────────────────────────────────────────────────────────────────────

  private text(item: SceneItem, text: SceneText): string {
    const paint = item.fills[0];
    const fill = paint ? this.paintAttrs(paint, 'fill') : 'fill="none"';
    const characters = text.spans.map((span) => span.text).join('');
    const lines = this.lines(text, characters);
    // Las viñetas y números de las listas, cada uno como una línea más.
    const markers = this.markerTexts(text, characters)
      .map((marker) => this.textLines(marker.text, marker.characters, [marker.line]))
      .join('');
    return `<text xml:space="preserve" ${fill}>${this.textLines(text, characters, lines)}${markers}</text>`;
  }

  /** Cada tramo en su línea, como <tspan> con su estilo. */
  private textLines(
    text: SceneText,
    characters: string,
    lines: readonly { start: number; end: number; baseline: number; left: number }[],
  ): string {
    return lines
      .map((line) => {
        let offset = 0;
        const parts: string[] = [];
        for (const span of text.spans) {
          const start = Math.max(line.start, offset);
          const end = Math.min(line.end, offset + span.text.length);
          if (end > start) {
            const own = span.fills?.[0] ? ` ${this.paintAttrs(span.fills[0], 'fill')}` : '';
            parts.push(
              `<tspan ${fontAttrs(span.style)}${own}>${escapeXml(characters.slice(start, end))}</tspan>`,
            );
          }
          offset += span.text.length;
        }
        return `<tspan x="${n(line.left)}" y="${n(line.baseline)}">${parts.join('')}</tspan>`;
      })
      .join('');
  }

  /**
   * Las líneas del texto y, aparte, las viñetas y números de las listas (ADR 0069): cada una
   * como una línea de un texto propio, con el estilo del tramo del ítem.
   */
  private lines(
    text: SceneText,
    characters: string,
  ): { start: number; end: number; baseline: number; left: number }[] {
    return this.layoutLines(text, characters).lines;
  }

  private markerTexts(
    text: SceneText,
    characters: string,
  ): {
    text: SceneText;
    characters: string;
    line: { start: number; end: number; baseline: number; left: number };
  }[] {
    return this.layoutLines(text, characters).markers.flatMap((marker) => {
      const span = text.spans[marker.span];
      if (!span) return [];
      return [
        {
          text: { ...text, spans: [{ ...span, text: marker.text }] },
          characters: marker.text,
          line: { start: 0, end: marker.text.length, baseline: marker.baseline, left: marker.left },
        },
      ];
    });
  }

  private layoutLines(
    text: SceneText,
    characters: string,
  ): {
    lines: { start: number; end: number; baseline: number; left: number }[];
    markers: { text: string; left: number; baseline: number; span: number }[];
  } {
    if (this.options.text) {
      const geometry = this.options.text.geometry(text, characters);
      try {
        return {
          lines: geometry.lines.map((line) => ({
            start: line.start,
            end: line.end,
            baseline: line.baseline,
            left: line.left,
          })),
          markers: [...geometry.markers],
        };
      } finally {
        geometry.dispose();
      }
    }
    return { lines: this.approximateLines(text, characters), markers: [] };
  }

  /** Sin motor: una línea por salto, con el alto aproximado de la fuente. */
  private approximateLines(
    text: SceneText,
    characters: string,
  ): { start: number; end: number; baseline: number; left: number }[] {
    const size = text.spans[0]?.style.fontSize ?? 16;
    const height = text.spans[0]?.style.lineHeight ?? size * 1.2;
    let start = 0;
    return characters.split('\n').map((part, i) => {
      const line = { start, end: start + part.length, baseline: height * i + size, left: 0 };
      start += part.length + 1;
      return line;
    });
  }

  // ── Ids ──────────────────────────────────────────────────────────────────────

  private uniqueId(item: SceneItem): string {
    const base = slug(this.options.nameOf?.(item.id) || item.id);
    let id = base;
    for (let i = 2; this.usedIds.has(id); i++) id = `${base}-${i}`;
    this.usedIds.add(id);
    return id;
  }

  private newId(prefix: string): string {
    this.counter++;
    return `${prefix}-${this.counter}`;
  }
}

function fontAttrs(style: SceneText['spans'][number]['style']): string {
  return [
    `font-family="${escapeXml(style.fontFamily)}"`,
    `font-size="${n(style.fontSize)}"`,
    style.fontWeight !== 400 ? `font-weight="${style.fontWeight}"` : '',
    style.italic ? 'font-style="italic"' : '',
    style.letterSpacing !== 0 ? `letter-spacing="${n(style.letterSpacing)}"` : '',
    style.decoration === 'underline'
      ? 'text-decoration="underline"'
      : style.decoration === 'strikethrough'
        ? 'text-decoration="line-through"'
        : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Región del filtro: la caja del nodo agrandada por sus efectos (los grupos, por si acaso, el doble). */
function filterRegion(item: SceneItem, effects: readonly SceneEffect[]): string {
  if (!item.box) return 'x="-50%" y="-50%" width="200%" height="200%"';
  const box = effectBounds(item.box, effects);
  return `filterUnits="userSpaceOnUse" x="${n(box.x)}" y="${n(box.y)}" width="${n(box.width)}" height="${n(box.height)}"`;
}

/** Número corto: hasta tres decimales, sin ceros de más. */
function n(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function d(commands: readonly PathCommand[]): string {
  return pathToSvg(
    commands.map(
      (command) =>
        command.map((part) =>
          typeof part === 'number' ? Number(n(part)) : part,
        ) as unknown as PathCommand,
    ),
  );
}

function hex(color: RGBA): string {
  const channel = (value: number) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

function isIdentity(m: Matrix): boolean {
  return m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
}

function cssBlend(mode: BlendMode): string {
  return mode === 'pass-through' ? 'normal' : mode;
}

function blend(mode: BlendMode): string {
  return mode === 'normal' || mode === 'pass-through'
    ? ''
    : `style="mix-blend-mode:${cssBlend(mode)}"`;
}

/** Id válido de XML a partir de un nombre ("Botón 1" → "Boton-1"). */
function slug(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9_-]/g, '');
  return /^[A-Za-z_]/.test(clean) ? clean : `n${clean}`;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
