/**
 * Regenera el catálogo de Google Fonts que trae el editor (apps/web/src/fonts/google-catalog.json).
 * Así el selector de fuentes busca sin hacer pedidos: solo se descarga la fuente que se usa
 * (ADR 0023). Se corre a mano cuando se quiere actualizar el catálogo.
 * Uso: pnpm fonts:catalog
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const target = join(root, 'apps/web/src/fonts/google-catalog.json');

interface Family {
  family: string;
  category: string;
  fonts: Record<string, unknown>;
  axes: { tag: string; min: number; max: number }[];
  popularity: number;
  isBrandFont: boolean;
}

const CATEGORIES: Record<string, string> = {
  'Sans Serif': 's',
  Serif: 'r',
  Display: 'd',
  Handwriting: 'h',
  Monospace: 'm',
};

const response = await fetch('https://fonts.google.com/metadata/fonts');
if (!response.ok) throw new Error(`No se pudo leer el catálogo: ${response.status}`);
const metadata = (await response.json()) as { familyMetadataList: Family[] };

/** Pesos de 100 a 900 como máscara de 9 bits (bit 0: 100). */
const mask = (fonts: Record<string, unknown>, italic: boolean) => {
  let bits = 0;
  for (const key of Object.keys(fonts)) {
    const match = /^(\d{3})(i?)$/.exec(key);
    if (!match || (match[2] === 'i') !== italic) continue;
    bits |= 1 << (Number(match[1]) / 100 - 1);
  }
  return bits;
};

const families = metadata.familyMetadataList
  // Las fuentes de marca de Google no se sirven por la API pública.
  .filter((family) => !family.isBrandFont)
  .sort((a, b) => a.popularity - b.popularity)
  .map((family) => {
    const wght = family.axes.find((axis) => axis.tag === 'wght');
    return [
      family.family,
      CATEGORIES[family.category] ?? 's',
      mask(family.fonts, false),
      mask(family.fonts, true),
      ...(wght ? [wght.min, wght.max] : []),
    ];
  });

writeFileSync(
  target,
  `${JSON.stringify({
    $comment:
      'Catálogo de Google Fonts: [familia, categoría (s r d h m), pesos normales, pesos itálicos (máscara de 100 a 900), y el rango del eje wght si es variable]. Ordenado por popularidad. Se regenera con pnpm fonts:catalog.',
    date: new Date().toISOString().slice(0, 10),
    families,
  })}\n`,
);
console.log(`Catálogo de Google Fonts: ${families.length} familias en ${target}`);
