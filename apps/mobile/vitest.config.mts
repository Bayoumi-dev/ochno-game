import { defineConfig } from 'vitest/config';

// Unit tests for plain TypeScript logic (no React Native imports).
export default defineConfig({
  test: {
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
