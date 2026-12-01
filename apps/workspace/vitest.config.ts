/** Low-resource in-memory workspace tests; no browser server. Codex, 2026-10-02. */
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  esbuild: { jsx: 'automatic' },
  test: { environment: 'node', maxWorkers: 1, testTimeout: 10000 },
})
