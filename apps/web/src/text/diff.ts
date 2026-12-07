/**
 * Qué cambió entre dos versiones de un texto: el rango reemplazado del anterior y lo que
 * entró en su lugar. Sirve para traducir lo que hace el `<textarea>` (escribir, borrar,
 * pegar, componer con IME) en un comando `replaceText`. No parte pares sustitutos (emoji).
 */
export interface TextChange {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export function diffText(before: string, after: string, caret?: number): TextChange | undefined {
  if (before === after) return undefined;
  const max = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < max && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix++;
  // Con el cursor conocido, lo nuevo termina ahí (o, al borrar, empieza ahí): "aa" → "aaa"
  // con el cursor en 1 es escribir en 0, no al final.
  if (caret !== undefined) {
    prefix = Math.min(prefix, Math.max(0, caret - Math.max(0, after.length - before.length)));
  }
  let suffix = 0;
  while (
    suffix < max - prefix &&
    before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
  ) {
    suffix++;
  }
  // No cortar un par sustituto por la mitad.
  if (prefix > 0 && isHighSurrogate(after.charCodeAt(prefix - 1))) prefix--;
  if (suffix > 0 && isLowSurrogate(after.charCodeAt(after.length - suffix))) suffix--;
  return {
    start: prefix,
    end: before.length - suffix,
    text: after.slice(prefix, after.length - suffix),
  };
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;
