import { type CharacterStyle, resolveCharacterStyle } from '@oblicua-canvas/core';
import type { NodePropsOf, Paint, TextRun, TextStyle } from '@oblicua-canvas/format';
import { paintsOf } from '../scene/build';
import type { SceneText, SceneTextSpan, SceneTextStyle } from '../scene/types';

type TextProps = Pick<NodePropsOf<'text'>, 'characters' | 'style' | 'autoResize' | 'size'> & {
  /** Opcionales: un texto sin tramos (o sin rellenos propios) los puede omitir al medir. */
  styleRuns?: readonly TextRun[] | undefined;
  fills?: readonly Paint[] | undefined;
};

/**
 * Contenido de un nodo de texto para la escena: un tramo por cada parte con su propio estilo
 * (`styleRuns`), con los estilos resueltos y las mayúsculas aplicadas.
 */
export function sceneTextOf(node: TextProps): SceneText {
  const base = { style: node.style, fills: node.fills ?? [] };
  const length = node.characters.length;
  const runs = [...(node.styleRuns ?? [])]
    .filter((run) => run.end > run.start && run.start < length)
    .sort((a, b) => a.start - b.start);
  const spans: SceneTextSpan[] = [];
  const push = (start: number, end: number, override: TextRun['style'] | undefined) => {
    if (end <= start && !(length === 0 && spans.length === 0)) return;
    const style = resolveCharacterStyle(base, override ?? {});
    spans.push({
      text: applyCase(
        node.characters.slice(start, end),
        style.textCase,
        node.characters[start - 1],
      ),
      style: spanStyle(style),
      ...(override?.fills
        ? { fills: paintsOf(override.fills, node.size.width, node.size.height) }
        : {}),
    });
  };
  let index = 0;
  for (const run of runs) {
    const start = Math.max(run.start, index);
    const end = Math.min(run.end, length);
    if (end <= start) continue;
    if (start > index) push(index, start, undefined);
    push(start, end, run.style);
    index = end;
  }
  if (index < length || spans.length === 0) push(index, length, undefined);
  return {
    spans,
    align: node.style.textAlign,
    verticalAlign: node.style.verticalAlign,
    autoResize: node.autoResize,
    width: node.size.width,
    height: node.size.height,
  };
}

export function spanStyle(style: TextStyle | CharacterStyle): SceneTextStyle {
  return {
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    italic: style.fontStyle === 'italic',
    fontSize: style.fontSize,
    lineHeight: lineHeightPx(style),
    letterSpacing:
      style.letterSpacing.unit === 'px'
        ? style.letterSpacing.value
        : (style.letterSpacing.value * style.fontSize) / 100,
    decoration: style.textDecoration,
  };
}

/** Alto de línea en px, o `undefined` si es "Auto" (el de la fuente). */
export function lineHeightPx(
  style: Pick<TextStyle, 'lineHeight' | 'fontSize'>,
): number | undefined {
  switch (style.lineHeight.unit) {
    case 'px':
      return style.lineHeight.value;
    case 'percent':
      return (style.fontSize * style.lineHeight.value) / 100;
    case 'auto':
      return undefined;
  }
}

/**
 * Mayúsculas, minúsculas o tipo título, carácter por carácter. Si un carácter cambia de largo
 * al transformarlo (la ß pasa a SS), queda como estaba: así cada posición del texto que se
 * ve corresponde a la misma del texto guardado (lo necesita la edición).
 */
export function applyCase(
  text: string,
  textCase: TextStyle['textCase'],
  /** Carácter anterior (cuando el texto es un tramo de otro más largo). */
  before?: string,
): string {
  if (textCase === 'original') return text;
  let result = '';
  let wordStart = before === undefined || WORD_BREAK.test(before);
  for (const char of text) {
    const upper = textCase === 'upper' || (textCase === 'title' && wordStart);
    const changed = upper ? char.toLocaleUpperCase() : char.toLocaleLowerCase();
    const next = textCase === 'title' && !wordStart ? char : changed;
    result += next.length === char.length ? next : char;
    wordStart = WORD_BREAK.test(char);
  }
  return result;
}

const WORD_BREAK = /[\s\-–—/(¿¡"«]/u;
