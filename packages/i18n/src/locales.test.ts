import { describe, expect, it } from 'vitest';
import { isLocale, LOCALES, matchLocale, SOURCE_LOCALE } from './locales';

describe('matchLocale', () => {
  it('usa la coincidencia exacta cuando existe', () => {
    expect(matchLocale(['pt-BR'])).toBe('pt-BR');
    expect(matchLocale(['EN'])).toBe('en');
  });

  it('cae al idioma base para variantes regionales', () => {
    expect(matchLocale(['es-AR'])).toBe('es');
    expect(matchLocale(['es-MX'])).toBe('es');
    expect(matchLocale(['pt-PT'])).toBe('pt-BR');
    expect(matchLocale(['en-GB'])).toBe('en');
  });

  it('respeta el orden de preferencia', () => {
    expect(matchLocale(['fr-FR', 'en-US', 'es'])).toBe('en');
  });

  it('usa español si nada coincide', () => {
    expect(matchLocale(['fr', 'de-DE'])).toBe(SOURCE_LOCALE);
    expect(matchLocale([])).toBe(SOURCE_LOCALE);
  });
});

describe('isLocale', () => {
  it('reconoce solo los idiomas disponibles', () => {
    for (const locale of LOCALES) expect(isLocale(locale)).toBe(true);
    expect(isLocale('pt')).toBe(false);
    expect(isLocale('fr')).toBe(false);
  });
});
