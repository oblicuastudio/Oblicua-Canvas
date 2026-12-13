import type { TextStyle } from '@oblicua-canvas/format';
import { type StyledText, styleAt } from './runs';

/**
 * Párrafos y listas de un texto (formato 1.12, ADR 0069). Un párrafo va de un salto de línea al
 * siguiente; su lista y su sangría son las de su primer carácter. Un párrafo vacío al final
 * (después de un Enter) toma las del salto de línea que lo empieza: así, Enter en un ítem de
 * lista deja otro ítem.
 */

export type ListKind = TextStyle['list'];

/** Máximo nivel de sangría. */
export const MAX_INDENT = 5;

export interface ParagraphRange {
  start: number;
  /** Fin sin el salto de línea. */
  end: number;
}

export interface ParagraphList extends ParagraphRange {
  list: ListKind;
  indent: number;
}

export function paragraphRanges(characters: string): ParagraphRange[] {
  const result: ParagraphRange[] = [];
  let start = 0;
  for (;;) {
    const breakAt = characters.indexOf('\n', start);
    if (breakAt === -1) {
      result.push({ start, end: characters.length });
      return result;
    }
    result.push({ start, end: breakAt });
    start = breakAt + 1;
  }
}

/** El carácter que define la lista del párrafo (o `undefined` si el texto está vacío). */
export function paragraphKey(characters: string, paragraph: ParagraphRange): number | undefined {
  if (paragraph.start < characters.length) return paragraph.start;
  return paragraph.start > 0 ? paragraph.start - 1 : undefined;
}

/** Cada párrafo con su lista y su sangría. */
export function paragraphLists(text: StyledText): ParagraphList[] {
  return paragraphRanges(text.characters).map((paragraph) => {
    const key = paragraphKey(text.characters, paragraph);
    const style = key === undefined ? text.style : styleAt(text, key);
    return { ...paragraph, list: style.list, indent: style.indent };
  });
}

/** Los párrafos que toca `[start, end]` (con el cursor quieto, el que lo contiene). */
export function paragraphsTouching(text: StyledText, start: number, end: number): ParagraphList[] {
  return paragraphLists(text).filter(
    (paragraph) => paragraph.end >= start && paragraph.start <= Math.max(start, end),
  );
}

/** El rango de caracteres que hay que estilar para cambiar la lista de un párrafo. */
export function paragraphStyleRange(
  characters: string,
  paragraph: ParagraphRange,
): { start: number; end: number } | undefined {
  if (paragraph.start < characters.length) {
    return { start: paragraph.start, end: Math.min(characters.length, paragraph.end + 1) };
  }
  return paragraph.start > 0 ? { start: paragraph.start - 1, end: paragraph.start } : undefined;
}
