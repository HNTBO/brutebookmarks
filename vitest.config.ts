import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Unit tests import extension sources before WXT has generated its tsconfigs.
  tsconfig: './tsconfig.json',
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
