import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    setupFiles: ['./src/tests/setup.ts'],
    testTimeout: 15000,
    fileParallelism: false,
  },
})
