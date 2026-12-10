import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);

/** Cuentas de prueba (H38): el servidor confía en esta clave en lugar de la de OBLICUA. */
const testAccount = JSON.parse(
  readFileSync(join(import.meta.dirname, 'e2e/fixtures/cuenta-de-prueba.json'), 'utf8'),
) as { url: string; publicKey: JsonWebKey };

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
      command: 'node ../sync-server/src/node.ts',
      url: 'http://localhost:8787/health',
      reuseExistingServer: !isCI,
      timeout: 30_000,
      env: {
        NODE_ENV: 'development',
        PORT: '8787',
        OBLICUA_SYNC_DATA: join(tmpdir(), 'oblicua-canvas-e2e-sync'),
        OBLICUA_AUTH_URL: testAccount.url,
        OBLICUA_AUTH_KEYS: JSON.stringify({ keys: [testAccount.publicKey] }),
      },
    },
  ],
});
