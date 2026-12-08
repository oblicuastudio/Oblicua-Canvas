import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: ['packages/*', 'apps/web', 'apps/sync-server', 'tools'],
    coverage: {
      provider: 'v8',
      include: ['**/src/**'],
      exclude: ['**/testing/**', '**/bench/**', '**/*.test.*', '**/*.bench.*', '**/*.d.ts'],
      // Cobertura mínima exigida en la base del editor (docs/arquitectura.md §6).
      thresholds: {
        '**/format/src/**': { statements: 90, branches: 85, functions: 90, lines: 90 },
        '**/core/src/**': { statements: 90, branches: 80, functions: 90, lines: 90 },
        '**/sync/src/**': { statements: 85, branches: 75, functions: 85, lines: 85 },
        '**/vector/src/**': { statements: 90, branches: 85, functions: 90, lines: 90 },
        // La escena y el índice corren en Node; el backend WebGL lo cubren los E2E.
        '**/renderer/src/scene/**': { statements: 90, branches: 85, functions: 90, lines: 90 },
        '**/renderer/src/spatial/**': { statements: 85, branches: 75, functions: 85, lines: 85 },
      },
    },
  },
});
