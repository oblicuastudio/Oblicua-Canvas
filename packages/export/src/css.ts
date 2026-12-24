import type { DocumentStore, NodeId } from '@oblicua-canvas/core';
import type {
  Color,
  DocumentNode,
  Effect,
  GradientPaint,
  Paint,
  TextNode,
  TextStyle,
} from '@oblicua-canvas/format';

/**
 * CSS de una capa (H22, ADR 0039), como el panel Inspeccionar del Dev Mode de Figma: medidas,
 * auto-layout, pinturas, bordes, radios, efectos y tipografía. Donde la propiedad está vinculada
 * a una variable, el valor es `var(--nombre, valor)` y la variable aparece en `tokens`.
 *
 * Es una traducción aproximada: CSS no dibuja todo igual que el lienzo (trazos de afuera,
 * gradientes angulares o en diamante, varias pinturas con modos de fusión). H23 suma la
 * representación intermedia y el HTML completo.
 */

export interface CssDeclaration {
  readonly property: string;
  readonly value: string;
}

export interface CssToken {
  /** Nombre de la variable en el documento ("Color/Primario"). */
  readonly name: string;
  /** Propiedad personalizada de CSS (`--color-primario`). */
  readonly cssName: string;
  /** Valor resuelto en el modo de la capa. */
  readonly value: string;
}

export interface NodeCss {
  readonly declarations: readonly CssDeclaration[];
  readonly tokens: readonly CssToken[];
}

type AnyProps = Record<string, unknown> & { type: string };

/** Número de CSS: hasta dos decimales, sin ceros de más. */
export function cssNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** Píxeles de CSS: `12px`, o `0` sin unidad. */
export const cssPx = (value: number) => (cssNumber(value) === '0' ? '0' : `${cssNumber(value)}px`);
const px = cssPx;

const channel = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);

/** `#rrggbb`, o `rgba(…)` si tiene transparencia. */
export function cssColor(color: Color, opacity = 1): string {
  const alpha = (color.a ?? 1) * opacity;
  const [r, g, b] = [channel(color.r), channel(color.g), channel(color.b)];
  if (alpha >= 1) {
    return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
  }
  return `rgba(${r}, ${g}, ${b}, ${cssNumber(alpha)})`;
}

/** Nombre de propiedad personalizada para una variable: "Color/Primario" → `--color-primario`. */
export function cssVariableName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `--${slug || 'variable'}`;
}

/** Ángulo de CSS (0° hacia arriba, 90° hacia la derecha) de un gradiente lineal en su capa. */
function gradientAngle(paint: GradientPaint, width: number, height: number): number {
  const [a, b, c, d, e, f] = paint.transform;
  // Con la identidad va de (0, 0,5) a (1, 0,5) en el espacio normalizado de la capa.
  const start = { x: a * 0 + c * 0.5 + e, y: b * 0 + d * 0.5 + f };
  const end = { x: a * 1 + c * 0.5 + e, y: b * 1 + d * 0.5 + f };
  const dx = (end.x - start.x) * width;
  const dy = (end.y - start.y) * height;
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

function gradient(paint: GradientPaint, width: number, height: number): string {
  const stops = paint.stops
    .map((stop) => `${cssColor(stop.color, paint.opacity)} ${cssNumber(stop.position * 100)}%`)
    .join(', ');
  switch (paint.type) {
    case 'linear-gradient':
      return `linear-gradient(${cssNumber(gradientAngle(paint, width, height))}deg, ${stops})`;
    case 'radial-gradient':
      return `radial-gradient(50% 50% at 50% 50%, ${stops})`;
    case 'angular-gradient':
      return `conic-gradient(from 90deg, ${stops})`;
    // CSS no tiene gradientes en diamante: el más parecido es uno radial.
    default:
      return `radial-gradient(50% 50% at 50% 50%, ${stops})`;
  }
}

/** Una pintura como capa de `background`. */
function backgroundLayer(
  paint: Paint,
  width: number,
  height: number,
  solid: string,
  imageUrl: (asset: string) => string,
): string {
  if (paint.type === 'solid') return solid;
  if (paint.type === 'image') {
    const size =
      paint.scaleMode === 'fit' ? 'contain' : paint.scaleMode === 'tile' ? 'auto' : 'cover';
    const repeat = paint.scaleMode === 'tile' ? 'repeat' : 'no-repeat';
    return `url("${imageUrl(paint.asset)}") center / ${size} ${repeat}`;
  }
  return gradient(paint, width, height);
}

function shadow(effect: Effect): string | undefined {
  if (effect.type !== 'drop-shadow' && effect.type !== 'inner-shadow') return undefined;
  const parts = [
    px(effect.offset.x),
    px(effect.offset.y),
    px(effect.radius),
    ...(effect.spread !== 0 ? [px(effect.spread)] : []),
    cssColor(effect.color),
  ];
  return `${effect.type === 'inner-shadow' ? 'inset ' : ''}${parts.join(' ')}`;
}

/** Valor de una variable en el modo que corresponde a la capa (siguiendo alias). */
function variableValue(
  doc: DocumentStore,
  id: NodeId,
  variableId: string,
): { name: string; value: unknown } | undefined {
  const root = doc.require(doc.rootId) as unknown as DocumentNode;
  const variables = root.variables ?? [];
  const byId = new Map(variables.map((variable) => [variable.id, variable]));
  const collections = new Map((root.variableCollections ?? []).map((c) => [c.id, c]));
  const variable = byId.get(variableId);
  if (!variable) return undefined;
  // El modo lo elige el contenedor más cercano; si ninguno, el de la colección.
  const modeFor = (collectionId: string): string | undefined => {
    let current: NodeId | undefined = id;
    while (current !== undefined) {
      const modes = (doc.require(current) as { variableModes?: Record<string, string> })
        .variableModes;
      if (modes?.[collectionId]) return modes[collectionId];
      current = doc.parentOf(current);
    }
    return collections.get(collectionId)?.defaultModeId;
  };
  let current = variable;
  for (let depth = 0; depth < 16; depth++) {
    const mode = modeFor(current.collectionId);
    const value = mode ? current.valuesByMode[mode] : Object.values(current.valuesByMode)[0];
    if (typeof value === 'object' && value !== null && 'alias' in value) {
      const next = byId.get((value as { alias: string }).alias);
      if (!next) return undefined;
      current = next;
      continue;
    }
    return { name: variable.name, value };
  }
  return undefined;
}

export interface NodeCssOptions {
  /** Incluir la posición (`position: absolute`, `left`, `top`). Por defecto, sí. */
  position?: boolean;
  /** Dirección de la imagen de un relleno (por su clave). Por defecto, `imagen.png`. */
  imageUrl?: (asset: string) => string;
}

/** CSS de una capa del documento. */
export function nodeCss(doc: DocumentStore, id: NodeId, options: NodeCssOptions = {}): NodeCss {
  const node = doc.require(id) as unknown as AnyProps;
  const declarations: CssDeclaration[] = [];
  const tokens = new Map<string, CssToken>();
  const bound = (node.boundVariables as Record<string, string> | undefined) ?? {};
  const add = (property: string, value: string) => declarations.push({ property, value });

  /** El valor, o `var(--token, valor)` si esa propiedad está vinculada a una variable. */
  const withToken = (key: string, value: string, format: (raw: unknown) => string): string => {
    const variableId = bound[key];
    if (!variableId) return value;
    const resolved = variableValue(doc, id, variableId);
    if (!resolved) return value;
    const cssName = cssVariableName(resolved.name);
    const tokenValue = format(resolved.value);
    tokens.set(cssName, { name: resolved.name, cssName, value: tokenValue });
    return `var(${cssName}, ${tokenValue})`;
  };
  const colorOf = (raw: unknown) =>
    typeof raw === 'object' && raw !== null && 'r' in raw ? cssColor(raw as Color) : String(raw);
  const pxOf = (raw: unknown) => (typeof raw === 'number' ? px(raw) : String(raw));

  const size = node.size as { width: number; height: number } | undefined;
  const parentId = doc.parentOf(id);
  const parent =
    parentId !== undefined ? (doc.require(parentId) as unknown as AnyProps) : undefined;
  const parentLayout = parent?.layout as { mode: 'horizontal' | 'vertical' | 'grid' } | undefined;
  const child = node.layoutChild as
    | { horizontal: string; vertical: string; absolute: boolean }
    | undefined;
  const inFlow = parentLayout !== undefined && !child?.absolute;

  // ── Medidas y posición ──────────────────────────────────────────────────────
  const transform = (node.transform as number[] | undefined) ?? [1, 0, 0, 1, 0, 0];
  const rotation = (Math.atan2(transform[1] ?? 0, transform[0] ?? 1) * 180) / Math.PI;
  if (size) {
    // Lo que llena un eje (con `flex` o `align-self: stretch`) no lleva tamaño fijo en ese eje.
    const fills = (axis: 'horizontal' | 'vertical') =>
      inFlow && parentLayout?.mode !== 'grid' && child?.[axis] === 'fill';
    if (!fills('horizontal')) add('width', withToken('width', px(size.width), pxOf));
    if (!fills('vertical')) add('height', withToken('height', px(size.height), pxOf));
  }
  const isPageChild = parent?.type === 'page';
  if (options.position !== false && !inFlow && !isPageChild && parentId !== undefined) {
    add('position', 'absolute');
    add('left', px(transform[4] ?? 0));
    add('top', px(transform[5] ?? 0));
  }
  // y hacia abajo: un ángulo positivo gira en el sentido del reloj, igual que `rotate()` de CSS.
  if (Math.abs(rotation) > 0.01) add('transform', `rotate(${cssNumber(rotation)}deg)`);
  if (inFlow && child && parentLayout && parentLayout.mode !== 'grid') {
    const main = parentLayout.mode;
    const counter = main === 'horizontal' ? 'vertical' : 'horizontal';
    if (child[main] === 'fill') add('flex', '1 0 0');
    if (child[counter] === 'fill') add('align-self', 'stretch');
  }

  // ── Auto-layout ─────────────────────────────────────────────────────────────
  const layout = node.layout as
    | {
        mode: 'horizontal' | 'vertical' | 'grid';
        gap: number;
        counterGap: number;
        padding: { top: number; right: number; bottom: number; left: number };
        primaryAlign: string;
        counterAlign: string;
        wrap: boolean;
        columns: (number | string)[];
        rows: (number | string)[];
      }
    | undefined;
  if (layout) {
    const align = (value: string) =>
      value === 'start' ? 'flex-start' : value === 'end' ? 'flex-end' : value;
    if (layout.mode === 'grid') {
      add('display', 'grid');
      const track = (t: number | string) => (typeof t === 'number' ? px(t) : t);
      if (layout.columns.length > 0)
        add('grid-template-columns', layout.columns.map(track).join(' '));
      if (layout.rows.length > 0) add('grid-template-rows', layout.rows.map(track).join(' '));
      if (layout.gap) add('column-gap', px(layout.gap));
      if (layout.counterGap) add('row-gap', px(layout.counterGap));
      if (layout.primaryAlign === 'center' || layout.primaryAlign === 'end') {
        add('justify-items', layout.primaryAlign);
      }
      if (layout.counterAlign !== 'start') add('align-items', layout.counterAlign);
    } else {
      add('display', 'flex');
      add('flex-direction', layout.mode === 'horizontal' ? 'row' : 'column');
      if (layout.wrap) add('flex-wrap', 'wrap');
      if (layout.primaryAlign !== 'start') add('justify-content', align(layout.primaryAlign));
      if (layout.counterAlign !== 'start') add('align-items', align(layout.counterAlign));
      if (layout.gap) add('gap', px(layout.gap));
      if (layout.wrap && layout.counterGap) {
        add(layout.mode === 'horizontal' ? 'row-gap' : 'column-gap', px(layout.counterGap));
      }
    }
    const { top, right, bottom, left } = layout.padding;
    if (top || right || bottom || left) {
      add(
        'padding',
        top === bottom && left === right
          ? top === left
            ? px(top)
            : `${px(top)} ${px(right)}`
          : `${px(top)} ${px(right)} ${px(bottom)} ${px(left)}`,
      );
    }
  }

  // ── Pinturas ────────────────────────────────────────────────────────────────
  const fills = ((node.fills as Paint[] | undefined) ?? []).filter((paint) => paint.visible);
  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  if (node.type === 'text') {
    const first = fills[0];
    if (first?.type === 'solid') {
      add('color', withToken('fills/0', cssColor(first.color, first.opacity), colorOf));
    }
  } else if (fills.length > 0) {
    // En CSS la primera capa de `background` va arriba: al revés que en el documento.
    const allFills = (node.fills as Paint[] | undefined) ?? [];
    const layers = [...fills].reverse().map((paint) => {
      const index = allFills.indexOf(paint);
      const solid =
        paint.type === 'solid'
          ? withToken(`fills/${index}`, cssColor(paint.color, paint.opacity), colorOf)
          : '';
      return backgroundLayer(paint, width, height, solid, options.imageUrl ?? (() => 'imagen.png'));
    });
    add('background', layers.join(', '));
  }

  const strokes = ((node.strokes as Paint[] | undefined) ?? []).filter((paint) => paint.visible);
  const stroke = strokes[0];
  const strokeWeight = (node.strokeWeight as number | undefined) ?? 1;
  if (stroke && strokeWeight > 0 && node.type !== 'text') {
    const index = ((node.strokes as Paint[]) ?? []).indexOf(stroke);
    const color =
      stroke.type === 'solid'
        ? withToken(`strokes/${index}`, cssColor(stroke.color, stroke.opacity), colorOf)
        : stroke.type === 'image'
          ? '#000000'
          : cssColor(stroke.stops[0]?.color ?? { r: 0, g: 0, b: 0, a: 1 }, stroke.opacity);
    const weight = withToken('strokeWeight', px(strokeWeight), pxOf);
    const style =
      ((node.strokeDashes as number[] | undefined) ?? []).length > 0 ? 'dashed' : 'solid';
    const align = node.strokeAlign as 'inside' | 'center' | 'outside' | undefined;
    if (align === 'inside') {
      add('border', `${weight} ${style} ${color}`);
    } else {
      // Un trazo centrado o de afuera no cambia el tamaño: con `outline`, como en Figma.
      add('outline', `${weight} ${style} ${color}`);
      if (align === 'center') add('outline-offset', px(-strokeWeight / 2));
    }
  }

  // ── Forma y efectos ─────────────────────────────────────────────────────────
  const radius = node.cornerRadius as number | [number, number, number, number] | undefined;
  if (node.type === 'ellipse') add('border-radius', '50%');
  else if (Array.isArray(radius) && radius.some((r) => r > 0)) {
    add('border-radius', radius.map(px).join(' '));
  } else if (typeof radius === 'number' && radius > 0) {
    add('border-radius', withToken('cornerRadius', px(radius), pxOf));
  }

  const opacity = (node.opacity as number | undefined) ?? 1;
  if (opacity < 1 || bound.opacity) {
    add(
      'opacity',
      withToken('opacity', cssNumber(opacity), (raw) => cssNumber(Number(raw))),
    );
  }
  const blendMode = node.blendMode as string | undefined;
  if (blendMode && blendMode !== 'normal' && blendMode !== 'pass-through') {
    add('mix-blend-mode', blendMode);
  }
  const effects = ((node.effects as Effect[] | undefined) ?? []).filter((e) => e.visible);
  const shadows = effects.map(shadow).filter((value): value is string => value !== undefined);
  if (shadows.length > 0) add('box-shadow', shadows.join(', '));
  // El desenfoque del lienzo usa sigma = radio / 2, igual que `blur()` de CSS.
  const layerBlur = effects.find((effect) => effect.type === 'layer-blur');
  if (layerBlur) add('filter', `blur(${px(layerBlur.radius / 2)})`);
  const backgroundBlur = effects.find((effect) => effect.type === 'background-blur');
  if (backgroundBlur) add('backdrop-filter', `blur(${px(backgroundBlur.radius / 2)})`);
  if (node.clipsContent === true) add('overflow', 'hidden');

  // ── Tipografía ──────────────────────────────────────────────────────────────
  if (node.type === 'text') {
    const style = (node as unknown as TextNode).style as TextStyle;
    add('font-family', `"${style.fontFamily}"`);
    add('font-size', px(style.fontSize));
    if (style.fontStyle === 'italic') add('font-style', 'italic');
    add('font-weight', String(style.fontWeight));
    const lineHeight = style.lineHeight;
    add(
      'line-height',
      lineHeight.unit === 'auto'
        ? 'normal'
        : lineHeight.unit === 'px'
          ? px(lineHeight.value)
          : `${cssNumber(lineHeight.value)}%`,
    );
    if (style.letterSpacing.value !== 0) {
      add(
        'letter-spacing',
        style.letterSpacing.unit === 'px'
          ? px(style.letterSpacing.value)
          : `${cssNumber(style.letterSpacing.value / 100)}em`,
      );
    }
    if (style.textAlign !== 'left') add('text-align', style.textAlign);
    if (style.textDecoration !== 'none') {
      add(
        'text-decoration',
        style.textDecoration === 'strikethrough' ? 'line-through' : 'underline',
      );
    }
    const textCase = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' } as const;
    if (style.textCase !== 'original') add('text-transform', textCase[style.textCase]);
  }

  return { declarations, tokens: [...tokens.values()] };
}

/** Las declaraciones como texto, una por línea. */
export function cssText(declarations: readonly CssDeclaration[]): string {
  return declarations.map(({ property, value }) => `${property}: ${value};`).join('\n');
}

/** Las variables usadas, como un bloque `:root`. */
export function tokensCss(tokens: readonly CssToken[]): string {
  if (tokens.length === 0) return '';
  return `:root {\n${tokens.map((token) => `  ${token.cssName}: ${token.value};`).join('\n')}\n}`;
}
