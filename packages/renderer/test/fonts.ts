/**
 * Fuentes para las pruebas de texto: Manrope variable (la de reemplazo de Oblicua Canvas) y Noto Sans
 * Arabic y Hebrew como reemplazo de esos alfabetos. Todas OFL-1.1, solo de desarrollo.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { type FontFace, FontLibrary } from '../src/index';

const require = createRequire(import.meta.url);

function file(path: string) {
  return { key: path, bytes: new Uint8Array(readFileSync(require.resolve(path))) };
}

export const MANROPE: FontFace = {
  family: 'Manrope',
  italic: false,
  weight: [200, 800],
  variable: true,
  files: [
    file('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
    file('@fontsource-variable/manrope/files/manrope-latin-ext-wght-normal.woff2'),
  ],
};

export const NOTO_ARABIC: FontFace = {
  family: 'Noto Sans Arabic',
  italic: false,
  weight: [400, 400],
  variable: false,
  files: [file('@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-400-normal.woff2')],
};

export const NOTO_HEBREW: FontFace = {
  family: 'Noto Sans Hebrew',
  italic: false,
  weight: [400, 400],
  variable: false,
  files: [file('@fontsource/noto-sans-hebrew/files/noto-sans-hebrew-hebrew-400-normal.woff2')],
};

/** Biblioteca con Manrope y los reemplazos de árabe y hebreo. */
export function testFontLibrary(): FontLibrary {
  const library = new FontLibrary();
  library.add(MANROPE);
  library.add(NOTO_ARABIC);
  library.add(NOTO_HEBREW);
  library.addFallback('Noto Sans Arabic');
  library.addFallback('Noto Sans Hebrew');
  return library;
}
