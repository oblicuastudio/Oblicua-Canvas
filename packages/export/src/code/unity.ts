import type { CodeFile } from './generators';
import { pascalIdentifier, type UiNode, type UiTree } from './ir';
import {
  characters,
  cornerRadius,
  effects,
  fills,
  firstColor,
  layout,
  layoutChild,
  num,
  opacity,
  type Rgba,
  strokes,
  strokeWeight,
  textStyle,
} from './shared';

/**
 * Unity UI Toolkit (H24, ADR 0041): un UXML con la estructura (`VisualElement`, `Label`,
 * `Image`) y un USS con los estilos. USS usa flexbox (Yoga), así que el auto-layout pasa casi
 * igual. Lo que USS no tiene queda anotado en el USS: `gap` (va como margen de los hijos),
 * sombras, gradientes (va el primer color), desenfoques, modos de fusión y vectores (van como
 * `Image` para reemplazar por un sprite).
 */

const escapeXml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\n', '&#10;');

const px = (value: number) => (num(value) === '0' ? '0' : `${num(value)}px`);

const uss = (color: Rgba) =>
  color.a >= 1
    ? `rgb(${color.r}, ${color.g}, ${color.b})`
    : `rgba(${color.r}, ${color.g}, ${color.b}, ${num(color.a)})`;

const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  'space-between': 'space-between',
};
const ALIGN: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end' };

/** `-unity-text-align` junta la alineación horizontal y la vertical. */
function textAlign(horizontal: string, vertical: string): string {
  const v = vertical === 'center' ? 'middle' : vertical === 'bottom' ? 'lower' : 'upper';
  const h = horizontal === 'center' ? 'center' : horizontal === 'right' ? 'right' : 'left';
  return `${v}-${h}`;
}

function rules(node: UiNode, parent: UiNode | undefined, index: number): string[] {
  const out: string[] = [];
  const notes: string[] = [];
  const add = (property: string, value: string) => out.push(`  ${property}: ${value};`);
  const source = node.source;
  const child = layoutChild(node);
  const parentLayout = parent ? layout(parent) : undefined;
  const inRow = parentLayout?.mode === 'horizontal';

  // Tamaño y lugar.
  const fillMain =
    node.inFlow && parentLayout && child?.[inRow ? 'horizontal' : 'vertical'] === 'fill';
  const fillCross =
    node.inFlow && parentLayout && child?.[inRow ? 'vertical' : 'horizontal'] === 'fill';
  if (fillMain) add('flex-grow', '1');
  if (fillCross) add('align-self', 'stretch');
  if (!(fillMain && inRow) && !(fillCross && !inRow)) add('width', px(node.box.width));
  if (!(fillMain && !inRow) && !(fillCross && inRow)) add('height', px(node.box.height));
  if (parent && !node.inFlow) {
    add('position', 'absolute');
    add('left', px(node.box.x));
    add('top', px(node.box.y));
  }
  // USS no tiene `gap`: cada hijo después del primero lleva el espacio como margen.
  if (
    node.inFlow &&
    parentLayout &&
    parentLayout.mode !== 'grid' &&
    index > 0 &&
    parentLayout.gap
  ) {
    add(inRow ? 'margin-left' : 'margin-top', px(parentLayout.gap));
  }
  if (Math.abs(node.box.rotation) > 0.01) add('rotate', `${num(node.box.rotation)}deg`);
  if (opacity(node) < 1) add('opacity', num(opacity(node)));

  // Auto-layout.
  const auto = layout(node);
  if (auto) {
    if (auto.mode === 'grid') {
      add('flex-direction', 'row');
      add('flex-wrap', 'wrap');
      notes.push('USS no tiene grilla: va como filas que se envuelven.');
    } else {
      add('flex-direction', auto.mode === 'horizontal' ? 'row' : 'column');
      if (auto.wrap) add('flex-wrap', 'wrap');
      add('justify-content', JUSTIFY[auto.primaryAlign] ?? 'flex-start');
      add('align-items', ALIGN[auto.counterAlign] ?? 'flex-start');
    }
    const { top, right, bottom, left } = auto.padding;
    if (top) add('padding-top', px(top));
    if (right) add('padding-right', px(right));
    if (bottom) add('padding-bottom', px(bottom));
    if (left) add('padding-left', px(left));
  }

  // Pinturas.
  const paints = fills(node);
  if (node.element === 'text') {
    const style = textStyle(node);
    const color = firstColor(paints);
    if (color) add('color', uss(color));
    add('font-size', px(style.fontSize));
    const bold = style.fontWeight >= 600;
    const italic = style.fontStyle === 'italic';
    add(
      '-unity-font-style',
      bold && italic ? 'bold-and-italic' : bold ? 'bold' : italic ? 'italic' : 'normal',
    );
    add('-unity-text-align', textAlign(style.textAlign, style.verticalAlign));
    add('white-space', 'normal');
    if (style.letterSpacing.value !== 0) {
      add(
        'letter-spacing',
        style.letterSpacing.unit === 'px'
          ? px(style.letterSpacing.value)
          : `${num(style.letterSpacing.value / 100)}em`,
      );
    }
    notes.push(`Fuente "${style.fontFamily}": asígnala con -unity-font-definition.`);
  } else if (node.element === 'svg' || paints.some((paint) => paint.type === 'image')) {
    notes.push('Imagen o vector: asigna un sprite con background-image.');
  } else {
    const color = firstColor(paints);
    if (color) add('background-color', uss(color));
    if (paints.some((paint) => paint.type !== 'solid')) {
      notes.push('USS no tiene gradientes: va el primer color.');
    }
  }

  const stroke = firstColor(strokes(node));
  if (stroke && strokeWeight(node) > 0 && node.element !== 'svg' && node.element !== 'text') {
    add('border-width', px(strokeWeight(node)));
    add('border-color', uss(stroke));
  }
  const radius = cornerRadius(node);
  if (source.type === 'ellipse') {
    add('border-radius', px(Math.min(node.box.width, node.box.height) / 2));
  } else if (Array.isArray(radius)) {
    add('border-top-left-radius', px(radius[0]));
    add('border-top-right-radius', px(radius[1]));
    add('border-bottom-right-radius', px(radius[2]));
    add('border-bottom-left-radius', px(radius[3]));
  } else if (radius > 0) {
    add('border-radius', px(radius));
  }
  if (source.clipsContent === true) add('overflow', 'hidden');
  if (effects(node).length > 0) notes.push('USS no tiene sombras ni desenfoques.');

  const comments = [...new Set(notes)].map((note) => `  /* Oblicua Canvas: ${note} */`);
  return [`.${node.className} {`, ...out, ...comments, '}'];
}

function element(node: UiNode, depth: number): string {
  const pad = '  '.repeat(depth);
  const attrs = `name="${escapeXml(node.name || node.className)}" class="${node.className}"`;
  if (node.element === 'text') {
    return `${pad}<ui:Label ${attrs} text="${escapeXml(characters(node))}" />`;
  }
  if (node.element === 'svg' || node.element === 'img') {
    return `${pad}<ui:Image ${attrs} />`;
  }
  if (node.children.length === 0 || node.element === 'component') {
    return `${pad}<ui:VisualElement ${attrs} />`;
  }
  const children = node.children.map((child) => element(child, depth + 1)).join('\n');
  return `${pad}<ui:VisualElement ${attrs}>\n${children}\n${pad}</ui:VisualElement>`;
}

/** `<Nombre>.uxml` y `<Nombre>.uss` para UI Toolkit. */
export function exportUnity(tree: UiTree): CodeFile[] {
  const name = pascalIdentifier(tree.root.name, 'Diseno');
  const uxml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<ui:UXML xmlns:ui="UnityEngine.UIElements">',
    `  <Style src="${name}.uss" />`,
    element(tree.root, 1),
    '</ui:UXML>',
    '',
  ].join('\n');

  const blocks: string[] = [];
  if (tree.tokens.length > 0) {
    blocks.push(
      [':root {', ...tree.tokens.map((token) => `  ${token.cssName}: ${token.value};`), '}'].join(
        '\n',
      ),
    );
  }
  const visit = (node: UiNode, parent: UiNode | undefined, index: number) => {
    blocks.push(rules(node, parent, index).join('\n'));
    if (node.element === 'component') return;
    node.children.forEach((child, i) => {
      visit(child, node, i);
    });
  };
  visit(tree.root, undefined, 0);
  return [
    { name: `${name}.uxml`, content: uxml },
    { name: `${name}.uss`, content: `${blocks.join('\n\n')}\n` },
  ];
}
