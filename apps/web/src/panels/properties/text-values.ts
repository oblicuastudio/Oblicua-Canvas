import type { LetterSpacing, LineHeight } from '@oblicua-canvas/format';

/** Valores del interlineado y del espaciado entre letras como texto del panel, y de vuelta. */
const trim = (value: number) => String(Math.round(value * 100) / 100);

export function formatLineHeight(value: LineHeight): string {
  if (value.unit === 'auto') return 'auto';
  return value.unit === 'percent' ? `${trim(value.value)}%` : trim(value.value);
}

/** "Auto", "24" (px) o "120%". */
export function parseLineHeight(raw: string): LineHeight | undefined {
  const text = raw.trim().toLowerCase().replace(',', '.');
  if (text === '' || text === 'auto' || /^a/.test(text)) return { unit: 'auto' };
  const number = Number.parseFloat(text);
  if (!Number.isFinite(number) || number <= 0) return undefined;
  return text.endsWith('%') ? { unit: 'percent', value: number } : { unit: 'px', value: number };
}

export function formatLetterSpacing(value: LetterSpacing): string {
  return value.unit === 'percent' ? `${trim(value.value)}%` : `${trim(value.value)} px`;
}

/** "2" o "2px" (px), "5%" (del tamaño de la fuente). Vacío es 0 %. */
export function parseLetterSpacing(raw: string): LetterSpacing | undefined {
  const text = raw.trim().toLowerCase().replace(',', '.');
  if (text === '') return { unit: 'percent', value: 0 };
  const number = Number.parseFloat(text);
  if (!Number.isFinite(number)) return undefined;
  return text.endsWith('%') ? { unit: 'percent', value: number } : { unit: 'px', value: number };
}
