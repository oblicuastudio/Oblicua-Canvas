import type { Color, Effect, Paint, TextStyle } from '@oblicua-canvas/format';
import type { UiNode } from './ir';

/**
 * Lecturas comunes de los generadores nativos (H24): pinturas, trazos, radios, layout y
 * tipografía de un nodo, desde sus propiedades en el documento.
 */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0 a 1, ya multiplicado por la opacidad de la pintura. */
  a: number;
}

export const rgba = (color: Color, opacity = 1): Rgba => ({
  r: Math.round(Math.min(1, Math.max(0, color.r)) * 255),
  g: Math.round(Math.min(1, Math.max(0, color.g)) * 255),
  b: Math.round(Math.min(1, Math.max(0, color.b)) * 255),
  a: (color.a ?? 1) * opacity,
});

const visible = <T extends { visible?: boolean }>(items: readonly T[] | undefined): T[] =>
  (items ?? []).filter((item) => item.visible !== false);

export function fills(node: UiNode): Paint[] {
  return visible(node.source.fills as Paint[] | undefined);
}

export function strokes(node: UiNode): Paint[] {
  return visible(node.source.strokes as Paint[] | undefined);
}

export function effects(node: UiNode): Effect[] {
  return visible(node.source.effects as Effect[] | undefined);
}

/** El color de la primera pintura sólida (o la primera parada de un gradiente). */
export function firstColor(paints: readonly Paint[]): Rgba | undefined {
  const paint = paints[0];
  if (!paint) return undefined;
  if (paint.type === 'solid') return rgba(paint.color, paint.opacity);
  if (paint.type === 'image') return undefined;
  const stop = paint.stops[0];
  return stop ? rgba(stop.color, paint.opacity) : undefined;
}

export function strokeWeight(node: UiNode): number {
  return (node.source.strokeWeight as number | undefined) ?? 1;
}

/** Radio único (el primero si son por esquina), o los cuatro. */
export function cornerRadius(node: UiNode): number | [number, number, number, number] {
  const radius = node.source.cornerRadius as number | [number, number, number, number] | undefined;
  return radius ?? 0;
}

export function opacity(node: UiNode): number {
  return (node.source.opacity as number | undefined) ?? 1;
}

export interface Layout {
  mode: 'horizontal' | 'vertical' | 'grid';
  gap: number;
  counterGap: number;
  padding: { top: number; right: number; bottom: number; left: number };
  primaryAlign: 'start' | 'center' | 'end' | 'space-between';
  counterAlign: 'start' | 'center' | 'end';
  wrap: boolean;
  columns: (number | string)[];
}

export function layout(node: UiNode): Layout | undefined {
  return node.source.layout as Layout | undefined;
}

export function layoutChild(node: UiNode): { horizontal: string; vertical: string } | undefined {
  return node.source.layoutChild as { horizontal: string; vertical: string } | undefined;
}

export function textStyle(node: UiNode): TextStyle {
  return node.source.style as TextStyle;
}

/** El texto completo de un nodo de texto. */
export function characters(node: UiNode): string {
  return (node.text ?? []).map((span) => span.text).join('');
}

/** Número sin ceros de más, con hasta dos decimales. */
export function num(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** Todos los nodos del árbol, en orden. */
export function walk(node: UiNode, visit: (node: UiNode, parent: UiNode | undefined) => void) {
  const go = (current: UiNode, parent: UiNode | undefined) => {
    visit(current, parent);
    for (const child of current.children) go(child, current);
  };
  go(node, undefined);
}
