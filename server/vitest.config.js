import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.js',
    setupFiles: ['./tests/entorno.js'],
    fileParallelism: false,   // todas las pruebas comparten la base delivery_royale_test
    testTimeout: 30_000,
    hookTimeout: 60_000
  }
})
