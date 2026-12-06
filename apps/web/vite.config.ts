/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { lingui } from '@lingui/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    lingui({
      configPath: fileURLToPath(new URL('../../lingui.config.ts', import.meta.url)),
      macroTransform: true,
    }),
    react(),
  ],
  resolve: {
    // En el navegador, Loro se inicializa de forma asíncrona (no bloquea la interfaz).
    alias: [{ find: /^loro-crdt$/, replacement: 'loro-crdt/web' }],
  },
  optimizeDeps: { exclude: ['loro-crdt', 'loro-crdt/web'] },
  build: {
    target: 'es2024',
    sourcemap: true,
  },
  server: { port: 5173 },
  preview: { port: 4173, strictPort: true },
  test: {
    name: 'web',
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
