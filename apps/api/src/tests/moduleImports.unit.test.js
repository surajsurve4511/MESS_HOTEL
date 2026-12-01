/** Import isolation regression; no storage or network; Codex, 2026-10-02. */
import { expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => ({ listBuckets: vi.fn(), createBucket: vi.fn() }));
vi.mock('../platform/data/supabase.js', () => ({ default: { storage } }));
import router from '../operations/menu/upload.routes.js';
it('test-environment route import does not provision or contact storage', () => {
  expect(router).toBeDefined();
  expect(storage.listBuckets).not.toHaveBeenCalled();
  expect(storage.createBucket).not.toHaveBeenCalled();
});
