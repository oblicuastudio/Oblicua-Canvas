/** Idiomas disponibles. El primero es el idioma fuente. */
export const LOCALES = ['es', 'pt-BR', 'en'] as const;

export type Locale = (typeof LOCALES)[number];

export const SOURCE_LOCALE: Locale = 'es';

/** Nombre de cada idioma en su propio idioma (no se traduce). */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  en: 'English',
};

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/**
 * Elige el idioma disponible que mejor coincide con la lista de preferencias
 * (por ejemplo `navigator.languages`). Primero busca coincidencia exacta y después
 * por idioma base, así `es-AR` → `es` y `pt-PT` → `pt-BR`. Si no hay ninguna, español.
 */
export function matchLocale(preferences: readonly string[]): Locale {
  for (const preference of preferences) {
    const tag = preference.toLowerCase();
    const exact = LOCALES.find((locale) => locale.toLowerCase() === tag);
    if (exact) return exact;
    const base = tag.split('-')[0];
    const sameBase = LOCALES.find((locale) => locale.toLowerCase().split('-')[0] === base);
    if (sameBase) return sameBase;
  }
  return SOURCE_LOCALE;
}
