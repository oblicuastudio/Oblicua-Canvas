import type { Rect, Vec2 } from '@oblicua-canvas/core';
import type { CanvasKit, LineMetrics, Paragraph } from 'canvaskit-wasm';
import type { TextLayout } from './engine';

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

/**
 * Consultas de posición sobre un texto armado (SkParagraph): dónde va el cursor, qué cubre
 * una selección y qué carácter está bajo un punto. Todo en el espacio local del nodo (ya
 * incluye la alineación vertical). Es dueño del párrafo: hay que liberarlo con `dispose`.
 */
export class TextGeometry {
  private readonly ck: CanvasKit;
  private readonly layout: TextLayout;
  private readonly characters: string;
  private readonly metrics: LineMetrics[];
  readonly lines: readonly TextLine[];

  constructor(ck: CanvasKit, layout: TextLayout, characters: string) {
    this.ck = ck;
    this.layout = layout;
    this.characters = characters;
    this.metrics = layout.paragraph.getLineMetrics();
    const y = layout.y;
    this.lines = this.metrics.map((line, i) => {
      const last = i === this.metrics.length - 1;
      const next = last ? characters.length : line.endIncludingNewline;
      const hardBreak = line.isHardBreak && characters[line.endIndex] === '\n';
      return {
        start: line.startIndex,
        end: hardBreak || last ? line.endIndex : Math.min(line.endExcludingWhitespaces, next),
        next,
        top: y + line.baseline - line.ascent,
        bottom: y + line.baseline + line.descent,
        baseline: y + line.baseline,
        left: line.left,
        hardBreak,
      };
    });
    // Un salto de línea al final deja una línea vacía que SkParagraph puede no listar.
    const lastLine = this.lines.at(-1);
    if (characters.endsWith('\n') && lastLine && lastLine.next <= characters.length - 1) {
      const height = lastLine.bottom - lastLine.top;
      this.lines = [
        ...this.lines,
        {
          start: characters.length,
          end: characters.length,
          next: characters.length,
          top: lastLine.bottom,
          bottom: lastLine.bottom + height,
          baseline: lastLine.baseline + height,
          left: lastLine.left,
          hardBreak: false,
        },
      ];
    }
  }

  get paragraph(): Paragraph {
    return this.layout.paragraph;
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
    const line = this.lines[this.lineIndexOf(index)];
    const top = line?.top ?? this.layout.y;
    const bottom = line?.bottom ?? this.layout.y + this.layout.height;
    if (!line) return { x: 0, top, bottom };
    const { RectHeightStyle, RectWidthStyle, TextDirection } = this.ck;
    const rectOf = (start: number, end: number) =>
      this.layout.paragraph.getRectsForRange(
        start,
        end,
        RectHeightStyle.Tight,
        RectWidthStyle.Tight,
      )[0];
    // Pegado al carácter anterior de la misma línea; si no, al siguiente.
    if (index > line.start) {
      const before = rectOf(index - 1, index);
      if (before) {
        const [left = 0, , right = 0] = before.rect;
        return { x: before.dir === TextDirection.RTL ? left : right, top, bottom };
      }
    }
    if (index < line.end) {
      const after = rectOf(index, index + 1);
      if (after) {
        const [left = 0, , right = 0] = after.rect;
        return { x: after.dir === TextDirection.RTL ? right : left, top, bottom };
      }
    }
    // Línea vacía: según la alineación del párrafo.
    const metric = this.metrics[this.lineIndexOf(index)];
    return { x: metric ? metric.left : 0, top, bottom };
  }

  /** Rectángulos que cubre la selección `[start, end)`, línea por línea. */
  selectionRects(start: number, end: number): Rect[] {
    if (end <= start) return [];
    const { RectHeightStyle, RectWidthStyle } = this.ck;
    const boxes = this.layout.paragraph.getRectsForRange(
      start,
      end,
      RectHeightStyle.Max,
      RectWidthStyle.Tight,
    );
    const rects = boxes.map(({ rect }) => {
      const [left = 0, top = 0, right = 0, bottom = 0] = rect;
      return {
        x: left,
        y: top + this.layout.y,
        width: Math.max(right - left, 0),
        height: bottom - top,
      };
    });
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
    const position = this.layout.paragraph.getGlyphPositionAtCoordinate(
      point.x,
      point.y - this.layout.y,
    );
    return Math.max(0, Math.min(this.characters.length, position.pos));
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
    this.layout.paragraph.delete();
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
