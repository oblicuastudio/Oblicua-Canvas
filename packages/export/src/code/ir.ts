import type { DocumentStore, NodeId } from '@oblicua-canvas/core';
import type { Paint, TextNode, TextStyleOverride } from '@oblicua-canvas/format';
import {
  booleanResult,
  networkOutline,
  networkRegions,
  type PathBoolean,
  pathToSvg,
  shapeOutline,
} from '@oblicua-canvas/vector';
import { type CssDeclaration, type CssToken, cssColor, cssNumber, cssPx, nodeCss } from '../css';

/**
 * Representación intermedia de interfaz (H23, ADR 0040): el árbol de una capa traducido a
 * elementos con estilos resueltos, texto con tramos, SVG para las formas que CSS no dibuja y
 * componentes de código para las instancias vinculadas (`codeBindings`). Los generadores de
 * HTML y de React (y los de H24) la recorren sin volver a mirar el documento.
 */

export interface UiTextSpan {
  readonly text: string;
  /** Hipervínculo del tramo (formato 1.11). */
  readonly link?: string;
  /** Estilos propios del tramo (vacío si usa los del texto). */
  readonly styles: readonly CssDeclaration[];
  readonly className?: string;
}

export interface UiSvgPath {
  readonly d: string;
  readonly fill?: string;
  readonly fillRule?: 'nonzero' | 'evenodd';
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

export interface UiComponent {
  /** Nombre que se importa (`Button`). */
  readonly name: string;
  /** Paquete del que se importa (`@acme/ui`). */
  readonly package: string;
  readonly props: Readonly<Record<string, string | boolean>>;
}

/** Lugar y tamaño de un nodo respecto de su padre en el árbol (la raíz, en el origen). */
export interface UiBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Giro en grados, en el sentido del reloj. */
  readonly rotation: number;
}

export interface UiNode {
  readonly id: NodeId;
  readonly name: string;
  readonly className: string;
  readonly element: 'div' | 'text' | 'svg' | 'img' | 'component';
  readonly styles: readonly CssDeclaration[];
  readonly children: readonly UiNode[];
  /** Caja respecto del padre (H24: los destinos que no son CSS la usan directamente). */
  readonly box: UiBox;
  /** Lo acomoda el auto-layout del padre (si no, va en su posición). */
  readonly inFlow: boolean;
  /** Propiedades del nodo en el documento, sin hijos (rellenos, trazos, layout, texto…). */
  readonly source: Readonly<Record<string, unknown>> & { readonly type: string };
  /** Texto, en tramos (`element: 'text'`). */
  readonly text?: readonly UiTextSpan[];
  /** Contornos (`element: 'svg'`), en el espacio de la capa. */
  readonly svg?: { readonly width: number; readonly height: number; readonly paths: UiSvgPath[] };
  /** Archivo de la imagen (`element: 'img'`). */
  readonly src?: string;
  /** Componente de código (`element: 'component'`). */
  readonly component?: UiComponent;
}

export interface UiTree {
  readonly root: UiNode;
  readonly tokens: readonly CssToken[];
  /** Imágenes de los rellenos: su clave y el archivo al que apunta el CSS. */
  readonly assets: readonly { readonly key: string; readonly fileName: string }[];
}

export interface BuildUiOptions {
  /** Nombre del archivo de una imagen, por su clave (por defecto `assets/<clave>.png`). */
  assetFileName?: (key: string) => string;
  /** Operaciones booleanas exactas (PathOps); sin ellas, se dibujan los operandos juntos. */
  pathOps?: PathBoolean;
}

type Props = Record<string, unknown> & { type: string; name: string };

/** "Botón principal" → `botonPrincipal` (sin acentos, empieza con letra). */
export function camelIdentifier(name: string, fallback: string): string {
  const words = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  const [first = '', ...rest] = words;
  const id = [
    first.charAt(0).toLowerCase() + first.slice(1),
    ...rest.map((word) => word.charAt(0).toUpperCase() + word.slice(1)),
  ].join('');
  return /^[A-Za-z]/.test(id) ? id : `${fallback}${id.charAt(0).toUpperCase()}${id.slice(1)}`;
}

/** "tarjeta de producto" → `TarjetaDeProducto`. */
export function pascalIdentifier(name: string, fallback: string): string {
  const camel = camelIdentifier(name, fallback);
  return camel.charAt(0).toUpperCase() + camel.slice(1);
}

const SVG_KINDS = new Set(['vector', 'polygon', 'star', 'line', 'boolean']);
/** Lo que el SVG ya dibuja: no va también como CSS. */
const PAINT_PROPERTIES = new Set([
  'background',
  'border',
  'outline',
  'outline-offset',
  'border-radius',
]);

function firstSolid(paints: readonly Paint[] | undefined): string | undefined {
  const paint = paints?.find((candidate) => candidate.visible && candidate.type === 'solid');
  return paint?.type === 'solid' ? cssColor(paint.color, paint.opacity) : undefined;
}

/** CSS de un tramo de texto: solo lo que cambia respecto del texto. */
function spanCss(style: TextStyleOverride): CssDeclaration[] {
  const result: CssDeclaration[] = [];
  const add = (property: string, value: string) => result.push({ property, value });
  if (style.fontFamily) add('font-family', `"${style.fontFamily}"`);
  if (style.fontSize) add('font-size', cssPx(style.fontSize));
  if (style.fontWeight) add('font-weight', String(style.fontWeight));
  if (style.fontStyle) add('font-style', style.fontStyle);
  if (style.textDecoration) {
    add(
      'text-decoration',
      style.textDecoration === 'strikethrough'
        ? 'line-through'
        : style.textDecoration === 'underline'
          ? 'underline'
          : 'none',
    );
  }
  if (style.textCase) {
    const cases = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize', original: 'none' };
    add('text-transform', cases[style.textCase]);
  }
  if (style.letterSpacing) {
    add(
      'letter-spacing',
      style.letterSpacing.unit === 'px'
        ? cssPx(style.letterSpacing.value)
        : `${cssNumber(style.letterSpacing.value / 100)}em`,
    );
  }
  const color = firstSolid(style.fills);
  if (color) add('color', color);
  return result;
}

/** Valores de variante de un componente por su nombre: "Tamaño=Grande, Estado=Activo". */
function variantValues(name: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const part of name.split(',')) {
    const [key, value] = part.split('=').map((piece) => piece.trim());
    if (key && value !== undefined) values[key] = value;
  }
  return values;
}

type CodeBindings = { package: string; export: string; props?: Record<string, string> };

/** El componente de código de una instancia, si su componente (o su conjunto) lo declara. */
function boundComponent(doc: DocumentStore, instance: Props): UiComponent | undefined {
  const componentId = instance.componentId as string | undefined;
  if (!componentId || !doc.has(componentId)) return undefined;
  const component = doc.require(componentId) as unknown as Props;
  const parentId = doc.parentOf(componentId);
  const set =
    parentId !== undefined && (doc.require(parentId) as { type: string }).type === 'componentSet'
      ? (doc.require(parentId) as unknown as Props)
      : undefined;
  const bindings = (set?.codeBindings ?? component.codeBindings) as CodeBindings | undefined;
  if (!bindings?.export || !bindings.package) return undefined;
  const definitions = ((set ?? component).propertyDefinitions ?? {}) as Record<
    string,
    { type: string; defaultValue: unknown }
  >;
  const values = (instance.propertyValues ?? {}) as Record<string, string | boolean>;
  const propName = (name: string) => bindings.props?.[name] ?? camelIdentifier(name, 'prop');
  const props: Record<string, string | boolean> = {};
  if (set) {
    for (const [key, value] of Object.entries(variantValues(component.name))) {
      props[propName(key)] = value;
    }
  }
  for (const [name, definition] of Object.entries(definitions)) {
    // El nombre de una propiedad puede llevar un sufijo de id ("Texto#12"): se lo quita.
    const clean = name.replace(/#[^#]*$/, '');
    const value = values[name] ?? definition.defaultValue;
    if (definition.type === 'instance-swap') continue;
    if (typeof value === 'boolean' || typeof value === 'string') props[propName(clean)] = value;
  }
  return { name: bindings.export, package: bindings.package, props };
}

/** Arma la representación intermedia del árbol de `rootId`. */
export function buildUi(doc: DocumentStore, rootId: NodeId, options: BuildUiOptions = {}): UiTree {
  const tokens = new Map<string, CssToken>();
  const assets = new Map<string, string>();
  const usedClasses = new Map<string, number>();
  const assetFileName =
    options.assetFileName ?? ((key: string) => `assets/${key.slice(0, 16)}.png`);
  const imageUrl = (key: string) => {
    const name = assets.get(key) ?? assetFileName(key);
    assets.set(key, name);
    return name;
  };
  const classFor = (name: string, fallback: string) => {
    const base = camelIdentifier(name, fallback);
    const count = (usedClasses.get(base) ?? 0) + 1;
    usedClasses.set(base, count);
    return count === 1 ? base : `${base}${count}`;
  };

  /** Agrega a lo que arma `buildNode` su caja, si va en el flujo y sus propiedades. */
  const build = (id: NodeId, isRoot: boolean, groupOffset?: { x: number; y: number }): UiNode => {
    const built = buildNode(id, isRoot, groupOffset);
    const source = doc.require(id) as unknown as Props;
    const transform = (source.transform as number[] | undefined) ?? [1, 0, 0, 1, 0, 0];
    const local = doc.localBounds(id);
    const size = source.size as { width: number; height: number } | undefined;
    const isGroup = source.type === 'group' || source.type === 'boolean';
    const shiftX = isGroup && local ? local.x : 0;
    const shiftY = isGroup && local ? local.y : 0;
    const parentId = doc.parentOf(id);
    const parent = parentId !== undefined ? (doc.require(parentId) as unknown as Props) : undefined;
    const child = source.layoutChild as { absolute?: boolean } | undefined;
    const box: UiBox = {
      x: isRoot ? 0 : (transform[4] ?? 0) + shiftX - (groupOffset?.x ?? 0),
      y: isRoot ? 0 : (transform[5] ?? 0) + shiftY - (groupOffset?.y ?? 0),
      width: size?.width ?? local?.width ?? 0,
      height: size?.height ?? local?.height ?? 0,
      rotation: (Math.atan2(transform[1] ?? 0, transform[0] ?? 1) * 180) / Math.PI,
    };
    return {
      ...built,
      box,
      inFlow: !isRoot && parent?.layout !== undefined && !child?.absolute,
      source,
    };
  };

  const buildNode = (
    id: NodeId,
    isRoot: boolean,
    groupOffset?: { x: number; y: number },
  ): Omit<UiNode, 'box' | 'inFlow' | 'source'> => {
    const node = doc.require(id) as unknown as Props;
    const css = nodeCss(doc, id, { position: !isRoot, imageUrl });
    for (const token of css.tokens) tokens.set(token.cssName, token);
    let styles = [...css.declarations];
    const className = classFor(node.name, node.type === 'text' ? 'texto' : 'capa');

    // Dentro de un grupo, la posición es respecto de la caja del grupo.
    if (groupOffset) {
      styles = styles.map((declaration) =>
        declaration.property === 'left' || declaration.property === 'top'
          ? {
              property: declaration.property,
              value: cssPx(
                Number.parseFloat(declaration.value) -
                  (declaration.property === 'left' ? groupOffset.x : groupOffset.y),
              ),
            }
          : declaration,
      );
    }

    const childrenOf = (offset?: { x: number; y: number }) =>
      doc
        .childrenOf(id)
        .filter((child) => (doc.require(child) as { visible?: boolean }).visible !== false)
        .filter((child) => !(doc.require(child) as { isMask?: boolean }).isMask)
        .map((child) => build(child, false, offset));

    // Instancias con un componente de código: van como ese componente.
    if (node.type === 'instance') {
      const component = boundComponent(doc, node);
      if (component) {
        return {
          id,
          name: node.name,
          className,
          element: 'component',
          styles,
          children: [],
          component,
        };
      }
    }

    if (node.type === 'text') {
      const text = node as unknown as TextNode;
      const characters = text.characters;
      const runs = [...(text.styleRuns ?? [])].sort((a, b) => a.start - b.start);
      const spans: UiTextSpan[] = [];
      let cursor = 0;
      let spanIndex = 0;
      for (const run of runs) {
        if (run.start > cursor) {
          spans.push({
            text: characters.slice(cursor, run.start),
            styles: [],
            ...(text.style.link ? { link: text.style.link } : {}),
          });
        }
        const runStyles = spanCss(run.style);
        const runLink = run.style.link ?? text.style.link;
        spans.push({
          text: characters.slice(run.start, run.end),
          styles: runStyles,
          ...(runLink ? { link: runLink } : {}),
          ...(runStyles.length > 0 ? { className: `${className}Tramo${++spanIndex}` } : {}),
        });
        cursor = Math.max(cursor, run.end);
      }
      if (cursor < characters.length) {
        spans.push({
          text: characters.slice(cursor),
          styles: [],
          ...(text.style.link ? { link: text.style.link } : {}),
        });
      }
      styles.push(
        { property: 'margin', value: '0' },
        { property: 'white-space', value: 'pre-wrap' },
      );
      return { id, name: node.name, className, element: 'text', styles, children: [], text: spans };
    }

    if (SVG_KINDS.has(node.type)) {
      const local = doc.localBounds(id);
      const width = (node.size as { width: number } | undefined)?.width ?? local?.width ?? 0;
      const height = (node.size as { height: number } | undefined)?.height ?? local?.height ?? 0;
      const fill = firstSolid(node.fills as Paint[] | undefined);
      const stroke = firstSolid(node.strokes as Paint[] | undefined);
      const strokeWidth = (node.strokeWeight as number | undefined) ?? 1;
      const paths: UiSvgPath[] = [];
      if (node.type === 'vector') {
        const network = node.network as Parameters<typeof networkRegions>[0];
        for (const region of networkRegions(network)) {
          paths.push({
            d: pathToSvg(region.commands),
            ...(fill ? { fill } : { fill: 'none' }),
            fillRule: region.fillRule,
          });
        }
        if (stroke) {
          paths.push({ d: pathToSvg(networkOutline(network)), fill: 'none', stroke, strokeWidth });
        }
      } else if (node.type === 'boolean') {
        // Los contornos van en el espacio del nodo booleano.
        for (const area of booleanResult(doc, id, options.pathOps)) {
          paths.push({
            d: pathToSvg(area.commands),
            fill: fill ?? 'none',
            fillRule: area.fillRule,
          });
        }
      } else {
        const outline = shapeOutline(node as never);
        if (outline) {
          paths.push({
            d: pathToSvg(outline.commands),
            fill: outline.open ? 'none' : (fill ?? 'none'),
            ...(stroke ? { stroke, strokeWidth } : {}),
          });
        }
      }
      styles = styles.filter((declaration) => !PAINT_PROPERTIES.has(declaration.property));
      if (node.type === 'boolean' && local) {
        styles.push(
          { property: 'width', value: cssPx(local.width) },
          { property: 'height', value: cssPx(local.height) },
        );
      }
      return {
        id,
        name: node.name,
        className,
        element: 'svg',
        styles,
        children: [],
        svg: { width, height, paths },
      };
    }

    // Grupos: una caja con el tamaño de sus hijos, que se ubican respecto de ella.
    let offset: { x: number; y: number } | undefined;
    if (node.type === 'group') {
      const local = doc.localBounds(id);
      if (local) {
        offset = { x: local.x, y: local.y };
        styles = styles.map((declaration) =>
          declaration.property === 'left' || declaration.property === 'top'
            ? {
                property: declaration.property,
                value: cssPx(
                  Number.parseFloat(declaration.value) +
                    (declaration.property === 'left' ? local.x : local.y),
                ),
              }
            : declaration,
        );
        styles.push(
          { property: 'width', value: cssPx(local.width) },
          { property: 'height', value: cssPx(local.height) },
        );
      }
    }

    const children = childrenOf(offset);
    // Los hijos con posición absoluta se ubican respecto de este contenedor.
    const hasAbsolute = children.some((child) =>
      child.styles.some((d) => d.property === 'position' && d.value === 'absolute'),
    );
    if (hasAbsolute && !styles.some((d) => d.property === 'position')) {
      styles.push({ property: 'position', value: 'relative' });
    }
    return { id, name: node.name, className, element: 'div', styles, children };
  };

  const root = build(rootId, true);
  return {
    root,
    tokens: [...tokens.values()],
    assets: [...assets.entries()].map(([key, fileName]) => ({ key, fileName })),
  };
}
