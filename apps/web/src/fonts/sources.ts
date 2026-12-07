/**
 * Piezas comunes de las fuentes: de dónde sale cada archivo y qué caracteres cubre.
 * Sin DOM: se prueba en Node.
 */

/** Un archivo de una cara: las fuentes web vienen partidas por alfabeto. */
export interface FontPart {
  readonly url: string;
  /** `unicode-range` de CSS ("U+0000-00FF,U+0131"); vacío si cubre todo. */
  readonly ranges: string;
}

/** Una cara (familia, estilo y pesos) y sus archivos, todavía sin descargar. */
export interface FaceSource {
  readonly family: string;
  readonly italic: boolean;
  readonly weight: readonly [number, number];
  readonly variable: boolean;
  readonly parts: readonly FontPart[];
}

export type Range = readonly [number, number];

/** Lee un `unicode-range` de CSS. */
export function parseUnicodeRange(value: string): Range[] {
  const ranges: Range[] = [];
  for (const raw of value.split(',')) {
    const item = raw.trim().replace(/^U\+/i, '');
    if (!item) continue;
    if (item.includes('?')) {
      ranges.push([
        Number.parseInt(item.replaceAll('?', '0'), 16),
        Number.parseInt(item.replaceAll('?', 'F'), 16),
      ]);
      continue;
    }
    const [from, to] = item.split('-');
    const start = Number.parseInt(from ?? '', 16);
    const end = to === undefined ? start : Number.parseInt(to, 16);
    if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([start, end]);
  }
  return ranges;
}

/** ¿Alguno de los caracteres cae en los rangos? Sin rangos, la parte cubre todo. */
export function coversAny(ranges: string, codepoints: ReadonlySet<number>): boolean {
  if (!ranges.trim()) return true;
  const parsed = parseUnicodeRange(ranges);
  for (const code of codepoints) {
    if (parsed.some(([start, end]) => code >= start && code <= end)) return true;
  }
  return false;
}

/** Caracteres de un texto (sin espacios ni saltos, que no piden una parte propia). */
export function codepointsOf(text: string): Set<number> {
  const result = new Set<number>();
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code !== undefined && code > 0x20) result.add(code);
  }
  return result;
}

/**
 * Partes que hacen falta para dibujar `text`: las que cubren alguno de sus caracteres, y
 * siempre la primera (el alfabeto latino), que trae los espacios y la puntuación.
 */
export function partsFor(face: FaceSource, text: string): FontPart[] {
  const codes = codepointsOf(text);
  return face.parts.filter((part, index) => index === 0 || coversAny(part.ranges, codes));
}

/**
 * Lee el CSS de la API de Google Fonts (`css2`): una regla `@font-face` por alfabeto, con
 * su archivo WOFF2 y su `unicode-range`. Agrupa las reglas por estilo y peso.
 */
export function parseFontFaceCss(css: string, family: string): FaceSource[] {
  const faces = new Map<string, FaceSource & { parts: FontPart[] }>();
  for (const block of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const body = block[1] ?? '';
    const url = /src:\s*url\(([^)]+)\)/.exec(body)?.[1]?.replace(/^['"]|['"]$/g, '');
    if (!url) continue;
    const italic = /font-style:\s*(italic|oblique)/.test(body);
    const weightText = /font-weight:\s*([\d\s]+);/.exec(body)?.[1]?.trim() ?? '400';
    const [min = 400, max = min] = weightText.split(/\s+/).map(Number);
    const ranges = /unicode-range:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? '';
    const key = `${italic}|${min}|${max}`;
    const face = faces.get(key) ?? {
      family,
      italic,
      weight: [min, max] as const,
      variable: min !== max,
      parts: [],
    };
    face.parts.push({ url, ranges });
    faces.set(key, face);
  }
  // El alfabeto latino primero: es el que siempre se descarga.
  for (const face of faces.values()) {
    face.parts.sort((a, b) => latinFirst(b) - latinFirst(a));
  }
  return [...faces.values()];
}

/** Ordena primero la parte que cubre "A" (la latina), después la latina extendida. */
function latinFirst(part: FontPart): number {
  const ranges = parseUnicodeRange(part.ranges);
  if (ranges.some(([start, end]) => 0x41 >= start && 0x41 <= end)) return 2;
  if (ranges.some(([start, end]) => 0x100 >= start && 0x100 <= end)) return 1;
  return 0;
}

/** Peso de una cara por su nombre de estilo ("Bold Italic" → 700), para las fuentes del equipo. */
export function weightFromStyleName(style: string): number {
  const name = style.toLowerCase().replace(/[\s_-]/g, '');
  const table: [RegExp, number][] = [
    [/(hairline|thin)/, 100],
    [/(extralight|ultralight)/, 200],
    [/(semibold|demibold)/, 600],
    [/(extrabold|ultrabold)/, 800],
    [/(black|heavy)/, 900],
    [/light/, 300],
    [/medium/, 500],
    [/bold/, 700],
  ];
  for (const [pattern, weight] of table) if (pattern.test(name)) return weight;
  return 400;
}

/** Nombres de los pesos estándar (como en Figma), para el selector de estilo. */
export const WEIGHT_NAMES: Readonly<Record<number, string>> = {
  100: 'Thin',
  200: 'ExtraLight',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
};
