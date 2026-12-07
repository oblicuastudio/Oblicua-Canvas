import type { NodePropsOf, TextStyle } from '@oblik/format';
import type { SceneText, SceneTextStyle } from '../scene/types';

type TextProps = Pick<NodePropsOf<'text'>, 'characters' | 'style' | 'autoResize' | 'size'>;

/** Contenido de un nodo de texto para la escena: estilos resueltos y mayúsculas aplicadas. */
export function sceneTextOf(node: TextProps): SceneText {
  const style = node.style;
  return {
    spans: [{ text: applyCase(node.characters, style.textCase), style: spanStyle(style) }],
    align: style.textAlign,
    verticalAlign: style.verticalAlign,
    autoResize: node.autoResize,
    width: node.size.width,
    height: node.size.height,
  };
}

export function spanStyle(style: TextStyle): SceneTextStyle {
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
export function lineHeightPx(style: TextStyle): number | undefined {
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
 * ve corresponde a la misma del texto guardado (lo necesita la edición, H7).
 */
export function applyCase(text: string, textCase: TextStyle['textCase']): string {
  if (textCase === 'original') return text;
  let result = '';
  let wordStart = true;
  for (const char of text) {
    const upper = textCase === 'upper' || (textCase === 'title' && wordStart);
    const changed = upper ? char.toLocaleUpperCase() : char.toLocaleLowerCase();
    const next = textCase === 'title' && !wordStart ? char : changed;
    result += next.length === char.length ? next : char;
    wordStart = /[\s\-–—/(¿¡"«]/u.test(char);
  }
  return result;
}
