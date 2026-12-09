/// <reference path="./po.d.ts" />
/**
 * @oblicua-canvas/i18n
 *
 * Catálogos de mensajes (Lingui, formato ICU) y activación del idioma.
 * El español es el idioma fuente; portugués de Brasil e inglés se traducen
 * desde los catálogos en `locales/`.
 */
import { i18n, type Messages } from '@lingui/core';
import { isLocale, type Locale, matchLocale } from './locales';

export * from './locales';
export { i18n };

const STORAGE_KEY = 'oblik.idioma';

const catalogs: Readonly<Record<Locale, () => Promise<{ messages: Messages }>>> = {
  es: () => import('../locales/es.po'),
  'pt-BR': () => import('../locales/pt-BR.po'),
  en: () => import('../locales/en.po'),
};

/** El idioma que eligió la persona o, si nunca eligió, el del navegador. */
export function detectLocale(): Locale {
  return readStoredLocale() ?? matchLocale(navigator.languages);
}

/** Carga el catálogo, activa el idioma y actualiza el atributo `lang` del documento. */
export async function activateLocale(locale: Locale): Promise<void> {
  const { messages } = await catalogs[locale]();
  i18n.loadAndActivate({ locale, messages });
  document.documentElement.lang = locale;
}

/** Guarda la elección para la próxima visita. */
export function rememberLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Sin almacenamiento disponible (por ejemplo, navegación privada estricta): no se recuerda.
  }
}

function readStoredLocale(): Locale | undefined {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored && isLocale(stored) ? stored : undefined;
  } catch {
    return undefined;
  }
}
