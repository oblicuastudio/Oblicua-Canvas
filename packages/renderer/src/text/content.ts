import { type CharacterStyle, paragraphLists, resolveCharacterStyle } from '@oblicua-canvas/core';
import type { NodePropsOf, Paint, TextRun, TextStyle } from '@oblicua-canvas/format';
import { paintsOf } from '../scene/build';
import type { SceneParagraph, SceneText, SceneTextSpan, SceneTextStyle } from '../scene/types';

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
  const paragraphs = listParagraphs(node, runs);
  return {
    spans,
    ...(paragraphs ? { paragraphs } : {}),
    align: node.style.textAlign,
    verticalAlign: node.style.verticalAlign,
    autoResize: node.autoResize,
    width: node.size.width,
    height: node.size.height,
  };
}

/**
 * Viñetas por nivel. Son caracteres que traen casi todas las fuentes (los círculos huecos y
 * cuadrados de otros editores dependen de una fuente de símbolos de reemplazo).
 */
const BULLETS = ['•', '–', '•'] as const;

/**
 * Los párrafos con su lista, sangría y viñeta o número (ADR 0069), o `undefined` si ninguno
 * tiene lista ni sangría. La numeración sigue por nivel; un párrafo sin lista la corta, y un
 * nivel más afuera reinicia los de adentro.
 */
function listParagraphs(node: TextProps, runs: readonly TextRun[]): SceneParagraph[] | undefined {
  const lists = paragraphLists({
    characters: node.characters,
    style: node.style,
    styleRuns: runs,
    fills: node.fills ?? [],
  });
  if (!lists.some((paragraph) => paragraph.list !== 'none' || paragraph.indent > 0)) {
    return undefined;
  }
  const counters: number[] = [];
  const kinds: string[] = [];
  return lists.map((paragraph) => {
    if (paragraph.list === 'none') {
      counters.length = 0;
      kinds.length = 0;
      return paragraph;
    }
    const level = paragraph.indent;
    counters.length = level + 1;
    kinds.length = level + 1;
    if (kinds[level] !== paragraph.list) {
      kinds[level] = paragraph.list;
      counters[level] = 0;
    }
    const count = (counters[level] ?? 0) + 1;
    counters[level] = count;
    const marker =
      paragraph.list === 'bullet'
        ? (BULLETS[level % BULLETS.length] as string)
        : `${ordinal(count, level % 3)}.`;
    return { ...paragraph, marker };
  });
}

/** Número del ítem según el nivel: 1, 2, 3 · a, b, c · i, ii, iii. */
export function ordinal(value: number, style: number): string {
  if (style === 1) {
    let result = '';
    let n = value;
    while (n > 0) {
      n -= 1;
      result = String.fromCharCode(97 + (n % 26)) + result;
      n = Math.floor(n / 26);
    }
    return result;
  }
  if (style === 2) {
    const numerals: [number, string][] = [
      [1000, 'm'],
      [900, 'cm'],
      [500, 'd'],
      [400, 'cd'],
      [100, 'c'],
      [90, 'xc'],
      [50, 'l'],
      [40, 'xl'],
      [10, 'x'],
      [9, 'ix'],
      [5, 'v'],
      [4, 'iv'],
      [1, 'i'],
    ];
    let result = '';
    let n = value;
    for (const [amount, numeral] of numerals) {
      while (n >= amount) {
        result += numeral;
        n -= amount;
      }
    }
    return result;
  }
  return String(value);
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
