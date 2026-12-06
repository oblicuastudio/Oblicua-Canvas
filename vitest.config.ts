import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: ['packages/*', 'apps/web', 'tools'],
    coverage: {
      provider: 'v8',
      include: ['**/src/**'],
      exclude: ['**/testing/**', '**/bench/**', '**/*.test.*', '**/*.bench.*', '**/*.d.ts'],
      // El modelo y el formato son la base de todo: cobertura mínima exigida (docs/arquitectura.md §6).
      thresholds: {
        '**/format/src/**': { statements: 90, branches: 85, functions: 90, lines: 90 },
        '**/core/src/**': { statements: 90, branches: 80, functions: 90, lines: 90 },
        '**/sync/src/**': { statements: 85, branches: 75, functions: 85, lines: 85 },
      },
    },
  },
});
