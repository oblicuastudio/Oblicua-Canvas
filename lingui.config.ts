import { defineConfig } from '@lingui/conf';
import { formatter } from '@lingui/format-po';

/**
 * Idiomas de Oblicua Canvas. El español es el idioma fuente: los textos se escriben en español
 * en el código y se extraen con `pnpm i18n:extract`.
 */
export default defineConfig({
  sourceLocale: 'es',
  locales: ['es', 'pt-BR', 'en'],
  fallbackLocales: { default: 'es' },
  catalogs: [
    {
      path: '<rootDir>/packages/i18n/locales/{locale}',
      include: ['<rootDir>/apps/web/src', '<rootDir>/packages/*/src'],
      exclude: ['**/node_modules/**', '**/*.test.*'],
    },
  ],
  format: formatter({ lineNumbers: false }),
});
