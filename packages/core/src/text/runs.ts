import {
  jsonEqual,
  type Paint,
  type TextRun,
  type TextStyle,
  type TextStyleOverride,
} from '@oblicua-canvas/format';

/**
 * Tramos de estilo de un texto (`styleRuns`). Son funciones puras: los comandos de edición
 * las usan para escribir, borrar y dar estilo a una parte del texto. Los índices son en
 * unidades UTF-16 (como `String.length` y la selección de un `<textarea>`).
 */

/** Campos que un tramo puede cambiar. */
export const OVERRIDE_KEYS = [
  'fontFamily',
  'fontWeight',
  'fontStyle',
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'textDecoration',
  'textCase',
  'fills',
  'link',
  'list',
  'indent',
] as const satisfies readonly (keyof TextStyleOverride)[];

export type OverrideKey = (typeof OVERRIDE_KEYS)[number];

/** Estilo completo de un carácter: el del texto con lo que cambia su tramo. */
export type CharacterStyle = Pick<TextStyle, Exclude<OverrideKey, 'fills'>> & {
  fills: readonly Paint[];
};

/** Lo mínimo de un texto que necesitan estas funciones. */
export interface StyledText {
  readonly characters: string;
  readonly style: TextStyle;
  readonly styleRuns: readonly TextRun[];
  readonly fills: readonly Paint[];
}

/**
 * Deja los tramos en forma canónica: dentro del texto, ordenados, sin superponerse, sin
 * campos iguales al estilo del texto, sin tramos vacíos y con los vecinos iguales unidos.
 */
export function normalizeRuns(
  runs: readonly TextRun[],
  length: number,
  base?: Pick<StyledText, 'style' | 'fills'>,
): TextRun[] {
  const result: TextRun[] = [];
  const sorted = [...runs].sort((a, b) => a.start - b.start);
  let covered = 0;
  for (const run of sorted) {
    const start = Math.max(run.start, covered, 0);
    const end = Math.min(run.end, length);
    if (end <= start) continue;
    covered = end;
    const style = base ? stripBase(run.style, base) : cleanOverride(run.style);
    if (Object.keys(style).length === 0) continue;
    const last = result.at(-1);
    if (last && last.end === start && jsonEqual(last.style, style)) {
      result[result.length - 1] = { ...last, end };
    } else {
      result.push({ start, end, style });
    }
  }
  return result;
}

/** Lo que cambia el tramo del carácter en `index` (vacío si no tiene tramo). */
export function overrideAt(runs: readonly TextRun[], index: number): TextStyleOverride {
  return runs.find((run) => index >= run.start && index < run.end)?.style ?? {};
}

/** Estilo completo del carácter en `index`. */
export function styleAt(text: StyledText, index: number): CharacterStyle {
  return resolve(text, overrideAt(text.styleRuns, index));
}

export function resolve(
  text: Pick<StyledText, 'style' | 'fills'>,
  override: TextStyleOverride,
): CharacterStyle {
  const { style } = text;
  return {
    fontFamily: override.fontFamily ?? style.fontFamily,
    fontWeight: override.fontWeight ?? style.fontWeight,
    fontStyle: override.fontStyle ?? style.fontStyle,
    fontSize: override.fontSize ?? style.fontSize,
    lineHeight: override.lineHeight ?? style.lineHeight,
    letterSpacing: override.letterSpacing ?? style.letterSpacing,
    textDecoration: override.textDecoration ?? style.textDecoration,
    textCase: override.textCase ?? style.textCase,
    fills: override.fills ?? text.fills,
    list: override.list ?? style.list,
    indent: override.indent ?? style.indent,
    // Un vínculo vacío en un tramo quita el del texto entero en esa parte.
    ...((override.link ?? style.link) ? { link: override.link ?? style.link } : {}),
  };
}

/**
 * Estilos distintos que aparecen entre `start` y `end` (para mostrar "Mixto" en el panel).
 * Con un rango vacío, el del carácter anterior (el que se usaría al escribir).
 */
export function stylesInRange(text: StyledText, start: number, end: number): CharacterStyle[] {
  if (end <= start) return [styleAt(text, Math.max(0, start - 1))];
  const found: CharacterStyle[] = [];
  let index = start;
  while (index < end) {
    const run = text.styleRuns.find(
      (candidate) => index >= candidate.start && index < candidate.end,
    );
    const next = run
      ? Math.min(run.end, end)
      : Math.min(end, ...text.styleRuns.filter((r) => r.start > index).map((r) => r.start));
    const style = resolve(text, run?.style ?? {});
    if (!found.some((other) => jsonEqual(other, style))) found.push(style);
    index = Math.max(next, index + 1);
  }
  return found;
}

/**
 * Reemplaza `[start, end)` por `inserted`. Lo escrito toma `style` si se da, o el estilo del
 * carácter anterior (o del primero, al principio), como en cualquier editor de texto.
 */
export function spliceText(
  text: StyledText,
  start: number,
  end: number,
  inserted: string,
  style?: TextStyleOverride,
): { characters: string; styleRuns: TextRun[] } {
  const length = text.characters.length;
  const from = clamp(start, 0, length);
  const to = clamp(end, from, length);
  const characters = text.characters.slice(0, from) + inserted + text.characters.slice(to);
  const insertedStyle =
    style ?? overrideAt(text.styleRuns, from > 0 ? from - 1 : to < length ? to : 0);
  const shift = inserted.length - (to - from);
  const runs: TextRun[] = [];
  for (const run of text.styleRuns) {
    // Lo que queda antes del cambio.
    if (run.start < from) runs.push({ ...run, end: Math.min(run.end, from) });
    // Lo que queda después, corrido.
    if (run.end > to)
      runs.push({ ...run, start: Math.max(run.start, to) + shift, end: run.end + shift });
  }
  if (inserted.length > 0 && Object.keys(insertedStyle).length > 0) {
    runs.push({ start: from, end: from + inserted.length, style: insertedStyle });
  }
  return { characters, styleRuns: normalizeRuns(runs, characters.length, text) };
}

/** Aplica `patch` a los caracteres de `[start, end)`. */
export function applyRangeStyle(
  text: StyledText,
  start: number,
  end: number,
  patch: TextStyleOverride,
): TextRun[] {
  const length = text.characters.length;
  const from = clamp(start, 0, length);
  const to = clamp(end, from, length);
  if (to <= from) return normalizeRuns(text.styleRuns, length, text);
  // Cortes en los bordes del rango y de cada tramo: entre dos cortes el estilo es uno solo.
  const cuts = new Set([0, from, to, length]);
  for (const run of text.styleRuns) {
    cuts.add(clamp(run.start, 0, length));
    cuts.add(clamp(run.end, 0, length));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const runs: TextRun[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const segmentStart = points[i] as number;
    const segmentEnd = points[i + 1] as number;
    if (segmentEnd <= segmentStart) continue;
    const current = overrideAt(text.styleRuns, segmentStart);
    const inside = segmentStart >= from && segmentEnd <= to;
    runs.push({
      start: segmentStart,
      end: segmentEnd,
      style: inside ? { ...current, ...patch } : current,
    });
  }
  return normalizeRuns(runs, length, text);
}

/** Quita de los tramos los campos de `keys` (al cambiarlos para todo el texto). */
export function withoutKeys(runs: readonly TextRun[], keys: readonly string[]): TextRun[] {
  return runs
    .map((run) => {
      const style = { ...run.style } as Record<string, unknown>;
      for (const key of keys) delete style[key];
      return { ...run, style: style as TextStyleOverride };
    })
    .filter((run) => Object.keys(run.style).length > 0);
}

function stripBase(
  override: TextStyleOverride,
  base: Pick<StyledText, 'style' | 'fills'>,
): TextStyleOverride {
  const result: Record<string, unknown> = {};
  for (const key of OVERRIDE_KEYS) {
    const value = override[key];
    if (value === undefined) continue;
    // Un vínculo vacío es "sin vínculo": solo cuenta si el texto entero tiene uno.
    if (key === 'link' && value === '' && !base.style.link) continue;
    const baseValue = key === 'fills' ? base.fills : base.style[key];
    if (!jsonEqual(value, baseValue)) result[key] = value;
  }
  return result as TextStyleOverride;
}

function cleanOverride(override: TextStyleOverride): TextStyleOverride {
  const result: Record<string, unknown> = {};
  for (const key of OVERRIDE_KEYS) {
    if (override[key] === undefined || (key === 'link' && override[key] === '')) continue;
    result[key] = override[key];
  }
  return result as TextStyleOverride;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
