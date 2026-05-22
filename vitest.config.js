import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
    setupFiles: ['./tests/unit/setup.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['js/**/*.js'],
      // Renderer/main are browser-only (Three.js + DOM) — covered by e2e instead.
      exclude: ['js/renderer.js', 'js/main.js'],
    },
  },
});
