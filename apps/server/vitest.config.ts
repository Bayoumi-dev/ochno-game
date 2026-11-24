import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Colyseus test servers bind a fixed port, so run files one at a time.
    fileParallelism: false,
    testTimeout: 15000,
  },
});
