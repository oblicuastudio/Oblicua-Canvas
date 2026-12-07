import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: '@oblik/export',
    // El SVG se valida con el DOMParser de happy-dom.
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
  },
});
