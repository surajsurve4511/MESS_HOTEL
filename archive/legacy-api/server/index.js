/** Compatibility entrypoint: only the Supabase backend may run. Codex, 2026-10-02. */
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../messmaster/', import.meta.url)));
await import('../../../apps/api/src/index.js');
