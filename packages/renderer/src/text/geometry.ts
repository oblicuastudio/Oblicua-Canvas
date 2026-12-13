import type { Rect, Vec2 } from '@oblicua-canvas/core';
import type { CanvasKit, LineMetrics } from 'canvaskit-wasm';
import { disposeLayout, type TextBlock, type TextLayout } from './engine';

/** Cursor: una línea vertical en el espacio local del texto. */
export interface Caret {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

/** Una línea del texto: su rango (en UTF-16) y su posición vertical. */
export interface TextLine {
  readonly start: number;
  /** Fin sin el salto de línea ni los espacios del final (adonde va Fin). */
  readonly end: number;
  /** Fin incluyendo el salto de línea. */
  readonly next: number;
  readonly top: number;
  readonly bottom: number;
  /** Línea de base y borde izquierdo (para exportar a SVG). */
  readonly baseline: number;
  readonly left: number;
  readonly hardBreak: boolean;
}

/** Viñeta o número de un ítem de lista, para exportar (ADR 0069). */
export interface TextMarkerLine {
  readonly text: string;
  readonly left: number;
  readonly baseline: number;
  /** Tramo del que toma el estilo y el relleno. */
  readonly span: number;
}

interface PlacedLine extends TextLine {
  /** Bloque al que pertenece. */
  readonly block: number;
  /** Métricas de SkParagraph (en la línea vacía agregada, las de la anterior). */
  readonly metric: LineMetrics | undefined;
}

/**
 * Consultas de posición sobre un texto armado (bloques de SkParagraph, ADR 0069): dónde va el
 * cursor, qué cubre una selección y qué carácter está bajo un punto. Todo en el espacio local
 * del nodo (ya incluye la alineación vertical y la sangría de cada bloque). Es dueño de los
 * párrafos: hay que liberarlo con `dispose`.
 */
export class TextGeometry {
  private readonly ck: CanvasKit;
  private readonly layout: TextLayout;
  private readonly characters: string;
  private readonly placed: PlacedLine[];
  readonly lines: readonly TextLine[];
  readonly markers: readonly TextMarkerLine[];

  constructor(ck: CanvasKit, layout: TextLayout, characters: string) {
    this.ck = ck;
    this.layout = layout;
    this.characters = characters;
    this.placed = [];
    for (const [index, block] of layout.blocks.entries()) this.placeBlock(block, index);
    this.lines = this.placed;
    this.markers = layout.blocks.flatMap((block) =>
      block.marker
        ? [
            {
              text: block.marker.text,
              left: block.marker.x,
              baseline: layout.y + block.marker.baseline,
              span: block.marker.span,
            },
          ]
        : [],
    );
  }

  /** Las líneas de un bloque, en índices y posiciones del texto entero. */
  private placeBlock(block: TextBlock, index: number): void {
    const characters = this.characters;
    const y = this.layout.y + block.y;
    const metrics = block.paragraph.getLineMetrics();
    const lastBlock = index === this.layout.blocks.length - 1;
    // Fin del bloque: el del texto, o el salto de línea que lo separa del siguiente.
    const blockNext = lastBlock ? characters.length : block.end + 1;
    const lines: PlacedLine[] = metrics.map((line, i) => {
      const last = i === metrics.length - 1;
      const start = block.start + line.startIndex;
      const endIndex = block.start + line.endIndex;
      const next = last ? blockNext : block.start + line.endIncludingNewline;
      const hardBreak = last ? !lastBlock : line.isHardBreak && characters[endIndex] === '\n';
      return {
        start,
        end:
          hardBreak || last
            ? Math.min(endIndex, block.end)
            : Math.min(block.start + line.endExcludingWhitespaces, next),
        next,
        top: y + line.baseline - line.ascent,
        bottom: y + line.baseline + line.descent,
        baseline: y + line.baseline,
        left: block.x + line.left,
        hardBreak,
        block: index,
        metric: line,
      };
    });
    if (lines.length === 0) {
      lines.push({
        start: block.start,
        end: block.start,
        next: blockNext,
        top: y,
        bottom: y + block.height,
        baseline: y + block.height * 0.8,
        left: block.x,
        hardBreak: !lastBlock,
        block: index,
        metric: undefined,
      });
    }
    this.placed.push(...lines);
  }

  /** Línea en la que queda el cursor en `index` (al final de una línea cortada, la siguiente). */
  lineIndexOf(index: number): number {
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i] as TextLine;
      if (index < line.next || (line.hardBreak && index === line.next - 1)) return i;
      if (index === line.next && i === this.lines.length - 1) return i;
    }
    return Math.max(0, this.lines.length - 1);
  }

  caret(index: number): Caret {
    const line = this.placed[this.lineIndexOf(index)];
    if (!line) return { x: 0, top: this.layout.y, bottom: this.layout.y + this.layout.height };
    const { top, bottom } = line;
    const block = this.layout.blocks[line.block] as TextBlock;
    const { RectHeightStyle, RectWidthStyle, TextDirection } = this.ck;
    const rectOf = (start: number, end: number) =>
      block.paragraph.getRectsForRange(
        start - block.start,
        end - block.start,
        RectHeightStyle.Tight,
        RectWidthStyle.Tight,
      )[0];
    // Pegado al carácter anterior de la misma línea; si no, al siguiente.
    if (index > line.start) {
      const before = rectOf(index - 1, index);
      if (before) {
        const [left = 0, , right = 0] = before.rect;
        return { x: block.x + (before.dir === TextDirection.RTL ? left : right), top, bottom };
      }
    }
    if (index < line.end) {
      const after = rectOf(index, index + 1);
      if (after) {
        const [left = 0, , right = 0] = after.rect;
        return { x: block.x + (after.dir === TextDirection.RTL ? right : left), top, bottom };
      }
    }
    // Línea vacía: según la alineación del párrafo.
    return { x: line.left, top, bottom };
  }

  /** Rectángulos que cubre la selección `[start, end)`, línea por línea. */
  selectionRects(start: number, end: number): Rect[] {
    if (end <= start) return [];
    const { RectHeightStyle, RectWidthStyle } = this.ck;
    const rects: Rect[] = [];
    for (const block of this.layout.blocks) {
      const from = Math.max(start, block.start);
      const to = Math.min(end, block.end);
      if (to <= from) continue;
      const boxes = block.paragraph.getRectsForRange(
        from - block.start,
        to - block.start,
        RectHeightStyle.Max,
        RectWidthStyle.Tight,
      );
      for (const { rect } of boxes) {
        const [left = 0, top = 0, right = 0, bottom = 0] = rect;
        rects.push({
          x: block.x + left,
          y: top + this.layout.y + block.y,
          width: Math.max(right - left, 0),
          height: bottom - top,
        });
      }
    }
    // Los saltos de línea seleccionados se ven como un espacio angosto (como en Figma).
    for (const line of this.lines) {
      if (line.hardBreak && line.end >= start && line.end < end) {
        const caret = this.caret(line.end);
        rects.push({ x: caret.x, y: caret.top, width: 4, height: caret.bottom - caret.top });
      }
    }
    return rects.filter((rect) => rect.height > 0);
  }

  /** Posición del cursor más cercana a un punto (en el espacio local del texto). */
  indexAt(point: Vec2): number {
    const blocks = this.layout.blocks;
    const y = point.y - this.layout.y;
    const block = blocks.find((candidate) => y < candidate.y + candidate.height) ?? blocks.at(-1);
    if (!block) return 0;
    const position = block.paragraph.getGlyphPositionAtCoordinate(point.x - block.x, y - block.y);
    const index = block.start + position.pos;
    return Math.max(block.start, Math.min(block.end, this.characters.length, index));
  }

  /** El cursor una línea arriba (-1) o abajo (1), lo más cerca posible de `x`. */
  verticalMove(index: number, direction: -1 | 1, x: number): number {
    const target = this.lineIndexOf(index) + direction;
    if (target < 0) return 0;
    if (target >= this.lines.length) return this.characters.length;
    const line = this.lines[target] as TextLine;
    const found = this.indexAt({ x, y: (line.top + line.bottom) / 2 });
    return Math.max(line.start, Math.min(found, line.end));
  }

  dispose(): void {
    disposeLayout(this.layout);
  }
}

/** Palabra que contiene `index` (para el doble clic). */
export function wordAt(characters: string, index: number): { start: number; end: number } {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  for (const segment of segmenter.segment(characters)) {
    const start = segment.index;
    const end = start + segment.segment.length;
    if (index >= start && index < end) return { start, end };
    if (index === end && index === characters.length) return { start, end };
  }
  return { start: index, end: index };
}

/** Párrafo (entre saltos de línea) que contiene `index` (para el triple clic). */
export function paragraphAt(characters: string, index: number): { start: number; end: number } {
  const start = characters.lastIndexOf('\n', Math.max(0, index - 1)) + 1;
  const breakAt = characters.indexOf('\n', index);
  return { start: index === 0 ? 0 : start, end: breakAt === -1 ? characters.length : breakAt };
}

/** Inicio de la palabra anterior o fin de la siguiente (Ctrl/Alt + flechas). */
export function wordBoundary(characters: string, index: number, direction: -1 | 1): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  const words = [...segmenter.segment(characters)].filter((segment) => segment.isWordLike);
  if (direction < 0) {
    for (let i = words.length - 1; i >= 0; i--) {
      const word = words[i] as Intl.SegmentData;
      if (word.index < index) return word.index;
    }
    return 0;
  }
  for (const word of words) {
    const end = word.index + word.segment.length;
    if (end > index) return end;
  }
  return characters.length;
}
