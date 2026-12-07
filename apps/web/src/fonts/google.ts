/**
 * Google Fonts por su API oficial (ADR 0023). El catálogo va incluido en la app (se
 * regenera con `pnpm fonts:catalog`), así buscar no hace pedidos. Al usar una fuente se pide
 * su CSS a `fonts.googleapis.com` y los archivos WOFF2 a `fonts.gstatic.com`: Google ve la IP
 * de quien usa el editor. Todo queda guardado en el navegador para usarlo sin conexión.
 */
import type { FaceSource } from './sources';
import { parseFontFaceCss } from './sources';

export type FontCategory = 'sans-serif' | 'serif' | 'display' | 'handwriting' | 'monospace';

export interface GoogleFamily {
  readonly family: string;
  readonly category: FontCategory;
  /** Pesos estáticos disponibles, de 100 a 900. */
  readonly weights: readonly number[];
  readonly italicWeights: readonly number[];
  /** Rango del eje `wght` si es variable. */
  readonly variable: readonly [number, number] | undefined;
}

type RawEntry = [string, string, number, number, number?, number?];

const CATEGORIES: Record<string, FontCategory> = {
  s: 'sans-serif',
  r: 'serif',
  d: 'display',
  h: 'handwriting',
  m: 'monospace',
};

const fromMask = (mask: number) =>
  Array.from({ length: 9 }, (_, i) => (i + 1) * 100).filter((_, i) => (mask & (1 << i)) !== 0);

/** Convierte las entradas compactas del catálogo. */
export function decodeCatalog(entries: readonly RawEntry[]): GoogleFamily[] {
  return entries.map(([family, category, normal, italic, min, max]) => ({
    family,
    category: CATEGORIES[category] ?? 'sans-serif',
    weights: fromMask(normal),
    italicWeights: fromMask(italic),
    variable: min !== undefined && max !== undefined ? [min, max] : undefined,
  }));
}

let catalog: Promise<GoogleFamily[]> | undefined;

/** El catálogo completo (se carga aparte, la primera vez que hace falta). */
export function loadGoogleCatalog(): Promise<GoogleFamily[]> {
  catalog ??= import('./google-catalog.json').then((module) =>
    decodeCatalog((module.default as unknown as { families: RawEntry[] }).families),
  );
  return catalog;
}

/**
 * URL del CSS de una cara. Si la familia es variable se pide el rango completo del eje
 * `wght`: un solo archivo sirve para todos los pesos.
 */
export function cssUrl(entry: GoogleFamily, weight: number, italic: boolean): string {
  const family = encodeURIComponent(entry.family).replaceAll('%20', '+');
  const available = italic ? entry.italicWeights : entry.weights;
  const hasItalic = entry.italicWeights.length > 0;
  const wght = entry.variable
    ? `${entry.variable[0]}..${entry.variable[1]}`
    : String(nearest(available.length > 0 ? available : entry.weights, weight));
  const axes = hasItalic ? `ital,wght@${italic && hasItalic ? 1 : 0},${wght}` : `wght@${wght}`;
  return `https://fonts.googleapis.com/css2?family=${family}:${axes}&display=block`;
}

/** El peso disponible más cercano al pedido. */
export function nearest(weights: readonly number[], weight: number): number {
  let best = weights[0] ?? 400;
  for (const candidate of weights) {
    if (Math.abs(candidate - weight) < Math.abs(best - weight)) best = candidate;
  }
  return best;
}

/** Lee el CSS de una cara de Google y devuelve sus archivos. */
export async function googleFace(
  entry: GoogleFamily,
  weight: number,
  italic: boolean,
  fetchText: (url: string) => Promise<string>,
): Promise<FaceSource | undefined> {
  const css = await fetchText(cssUrl(entry, weight, italic));
  const faces = parseFontFaceCss(css, entry.family);
  return faces.find((face) => face.italic === italic) ?? faces[0];
}
