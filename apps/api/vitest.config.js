/** Isolated unit-test configuration; Codex, 2026-10-02. */
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { maxWorkers: 1, testTimeout: 10000, hookTimeout: 10000 } });
