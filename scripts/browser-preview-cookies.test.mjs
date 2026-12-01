/** Anonymous browser boundary regression tests. Codex, 2026-10-30. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { previewAccessCookies } from './browser-preview-cookies.mjs';

test('guest retains only the exact protected preview cookie', () => {
  const access = { name: '_vercel_jwt', domain: 'test.vercel.app', secure: true, value: 'synthetic' };
  assert.deepEqual(previewAccessCookies([
    access, { ...access, name: 'app-session' }, { ...access, name: 'sb-auth-token' },
    { ...access, domain: '.vercel.app' }, { ...access, domain: 'other.vercel.app' },
    { ...access, secure: false },
  ], 'https://test.vercel.app'), [access]);
});

test('local and other deployments retain no cookies', () => {
  const cookies = [{ name: '_vercel_jwt', domain: 'test.example', secure: true }];
  for (const origin of ['http://127.0.0.1:5173', 'https://test.example', 'http://test.vercel.app']) {
    assert.deepEqual(previewAccessCookies(cookies, origin), []);
  }
});
