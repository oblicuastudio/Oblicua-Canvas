import { defineConfig, devices } from '@playwright/test';

/**
 * Medición de fps del lienzo (no es un test de aceptación): Chromium contra la build de
 * producción, con un documento sintético de 10.000 nodos. Para medir con la GPU real se
 * corre con ventana (`OBLICUA_FPS_HEADED=1`); sin ventana Chromium dibuja por software y
 * los números solo sirven para seguir la tendencia. Ver ADR 0020.
 */
export default defineConfig({
  testDir: './perf',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 120_000,
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'es-AR',
    viewport: { width: 1440, height: 900 },
    headless: process.env.OBLICUA_FPS_HEADED !== '1',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
