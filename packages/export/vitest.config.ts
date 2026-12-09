import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: '@oblicua-canvas/export',
    // El SVG se valida con el DOMParser de happy-dom.
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
  },
});
