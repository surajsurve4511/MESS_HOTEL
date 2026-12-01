/** Local admin filtering and theme checks; no external services. Codex, 2026-10-02. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolveApiBase } from '../apps/admin/src/lib/apiBase.ts';
import { filterClients } from '../apps/admin/src/lib/clients.ts';
const clients = [
  { id: 'one', name: 'Pilot Hotel', business_tag: 'pilot-hotel', approval_status: 'pending', owner: { name: 'Owner One', email: 'owner@example.invalid' } },
  { id: 'two', name: 'Pilot Mess', business_tag: null, approval_status: 'active', owner: null },
];
test('status filters do not mix pending and approved clients', () => {
  assert.deepEqual(filterClients(clients, '', 'pending').map(client => client.id), ['one']);
  assert.deepEqual(filterClients(clients, '', 'active').map(client => client.id), ['two']);
});
test('search matches business, business ID, owner and email case-insensitively', () => {
  for (const term of [' HOTEL ', 'pilot-hotel', 'OWNER ONE', 'owner@example']) assert.equal(filterClients(clients, term, 'all')[0]?.id, 'one');
});
test('empty directory, missing owner and unmatched searches are safe', () => {
  assert.deepEqual(filterClients([], '', 'all'), []);
  assert.equal(filterClients(clients, 'mess', 'all')[0].id, 'two');
  assert.deepEqual(filterClients(clients, 'not-found', 'all'), []);
});
test('admin stylesheet is valid and shares the original brand tokens', () => {
  const require = createRequire(new URL('../apps/workspace/package.json', import.meta.url));
  const css = readFileSync(new URL('../apps/admin/src/styles/admin.css', import.meta.url), 'utf8');
  assert.doesNotThrow(() => require('postcss').parse(css));
  assert.ok(css.includes('@hospitalityos/ui/theme.css'));
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
});

// Production admin must never manufacture an HTTP endpoint on the hosted domain.
test('admin API uses the hosted origin by default and preserves explicit HTTPS backends', () => {
  for (const value of [undefined, '', '  ', '/api', '/api/']) {
    assert.equal(resolveApiBase(value, true, 'admin.example.invalid'), '/api');
  }
  assert.equal(resolveApiBase('https://api.example.invalid/api/', true), 'https://api.example.invalid/api');
  assert.equal(resolveApiBase('https://api.example.invalid/gateway/api', true), 'https://api.example.invalid/gateway/api');
});
test('admin production API refuses HTTP, local addresses and embedded credentials', () => {
  for (const value of ['http://admin.example.invalid:3001/api', 'https://localhost/api',
    'https://127.0.0.1/api', 'https://[::1]/api', 'https://0.0.0.0/api',
    'https://user:password@example.invalid/api', 'https://example.invalid/api?key=private',
    'https://example.invalid/api#fragment', '//example.invalid/api', 'javascript:alert(1)',
    'https://example.invalid/wrong']) {
    assert.throws(() => resolveApiBase(value, true), undefined, value);
  }
});
test('admin local development supports the API port and LAN hostname substitution', () => {
  assert.equal(resolveApiBase(undefined, false), 'http://localhost:3001/api');
  assert.equal(resolveApiBase('http://localhost:3001/api', false, '192.168.1.15'), 'http://192.168.1.15:3001/api');
});
