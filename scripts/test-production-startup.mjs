/** Isolated production/serverless imports; no provider traffic or checkout secrets. Codex, 2026-10-10. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = `
import assert from 'node:assert/strict';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
let attempts = 0;
const forbidden = () => { attempts++; throw Error('NETWORK_FORBIDDEN'); };
globalThis.fetch = forbidden;
net.connect = net.createConnection = tls.connect = forbidden;
net.Socket.prototype.connect = forbidden;
net.Server.prototype.listen = forbidden;
http.request = http.get = https.request = https.get = forbidden;
syncBuiltinESMExports();
const { default: app } = await import('./api/index.js');
assert.equal(typeof app, 'function');
assert.equal(typeof app.handle, 'function');
assert.equal(attempts, 0);
assert.equal(process.env.DATABASE_URL, undefined);
assert.equal(process.env.RAZORPAY_KEY_SECRET, undefined);
console.log('PASS: production app imported with zero network/listen attempts and no private dotenv fallback');
`;

/** Spawn with an explicit synthetic environment; successful imports must exit naturally. */
function startup(overrides = {}) {
    return spawnSync(process.execPath, ['--max-old-space-size=384', '--input-type=module', '-e', source], {
        cwd: root, encoding: 'utf8', timeout: 10000,
        env: { PATH: process.env.PATH, NODE_ENV: 'production', VERCEL: '1',
            SUPABASE_URL: 'https://synthetic-project.example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-only',
            JWT_SESSION_SECRET: 'synthetic-startup-key-only-32-bytes-minimum', ...overrides },
    });
}
test('production serverless startup performs no provider I/O and exits without a forced shutdown', () => {
    const result = startup();
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /zero network/);
});
test('missing hosted Supabase configuration cannot fall back to the private checkout file', () => {
    const result = startup({ SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required/);
    assert.doesNotMatch(result.stdout, /PASS/);
});
test('missing hosted session key refuses startup rather than accepting instance-specific guest tokens', () => {
    const result = startup({ JWT_SESSION_SECRET: '' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /JWT_SESSION_SECRET/);
    assert.doesNotMatch(result.stdout, /PASS/);
});
test('serverless import outside production mode still refuses private dotenv fallback', () => {
    const result = startup({ NODE_ENV: 'development', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required/);
});
