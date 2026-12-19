import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);

/** Pruebas de punta a punta contra la build de producción, en los tres motores. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'es-AR',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: [
    {
      command: 'pnpm build && pnpm preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    // Servidor de sync de Node (H19) en el puerto por defecto del editor, con un secreto de
    // desarrollo y las salas en una carpeta temporal.
    {
      command: 'node --import ../sync-server/src/resolve-ts.ts ../sync-server/src/node.ts',
      url: 'http://localhost:8787/health',
      reuseExistingServer: !isCI,
      timeout: 30_000,
      env: {
        NODE_ENV: 'development',
        PORT: '8787',
        OBLICUA_EDITOR_URL: 'http://localhost:4173',
        OBLICUA_SYNC_DATA: join(tmpdir(), 'oblicua-canvas-e2e-sync'),
      },
    },
  ],
});
