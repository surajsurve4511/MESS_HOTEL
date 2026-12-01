/** Publication guard regressions with synthetic credentials only. Codex, 2026-10-14. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathProblems, contentProblems } from './check-repository.mjs';

test('private files and generated outputs cannot become publication candidates', () => {
  for (const file of ['.env', 'apps/api/.env.production', 'apps/api/src/uploads/image.png', 'apps/workspace/tests/report/index.html', 'node_modules/file.js', 'apps/workspace/dist/index.html', 'dist-ssr/index.js', 'docs/generated/index.html', 'razorpay_test_api_keys_export.csv', 'apps/workspace/messes.csv', 'apps/workspace/provision-pranit.js']) {
    assert.ok(pathProblems(file).length, file);
  }
});
test('source, templates, public certificates and evidence remain publishable', () => {
  for (const file of ['apps/api/.env.example', 'apps/workspace/.env.production', 'prod-ca-2021.crt', 'docs/testing/example.evidence.json', 'apps/api/src/index.js']) {
    assert.deepEqual(pathProblems(file), [], file);
  }
});
test('public committed environment accepts only the same-origin API base', () => {
  assert.deepEqual(contentProblems('apps/workspace/.env.production', '# public\nVITE_API_URL=/api\n'), []);
  assert.ok(contentProblems('apps/workspace/.env.production', 'JWT_SESSION_SECRET=synthetic').length);
});
test('hosted browser template allows blank credentials but rejects populated account fields', () => {
  assert.deepEqual(pathProblems('.env.browser.hosted.example'), []);
  assert.ok(pathProblems('.env.browser.hosted.local').length);
  assert.deepEqual(contentProblems('.env.browser.hosted.example', 'E2E_EMAIL=\nE2E_PASSWORD=\n'), []);
  assert.ok(contentProblems('.env.browser.hosted.example', 'E2E_PASSWORD=synthetic').length);
});
test('JWT credentials are detected without returning any credential value', () => {
  const token = [JSON.stringify({ alg: 'HS256', typ: 'JWT' }), JSON.stringify({ role: 'service_role', synthetic: true })]
    .map(value => Buffer.from(value).toString('base64url')).concat('synthetic_signature_only_12345').join('.');
  assert.deepEqual(contentProblems('helper.js', `const credential = '${token}'`), ['literal JWT credential']);
  assert.deepEqual(contentProblems('helper.js', 'const credential = process.env.SUPABASE_SERVICE_ROLE_KEY'), []);
});
test('recognizable provider secrets and private keys fail without value disclosure', () => {
  const fixtures = [
    ['nv' + 'api-' + 'x'.repeat(40), 'provider secret'],
    ['sb_' + 'secret_' + 'x'.repeat(24), 'provider secret'],
    ['gl' + 'pat-' + 'x'.repeat(24), 'provider secret'],
    ['-----BEGIN ' + 'PRIVATE KEY-----', 'private key'],
    ['postgresql://' + 'user:synthetic-password@localhost/database', 'credentialed database URL'],
  ];
  for (const [value, category] of fixtures) assert.deepEqual(contentProblems('helper.js', value), [category]);
});
