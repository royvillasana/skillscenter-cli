import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
      include: ['src/**/*.ts'],
      // Exclude thin I/O wrappers and entry point from coverage
      exclude: ['src/__tests__/**', 'src/index.ts', 'src/fs.ts'],
    },
  },
});
