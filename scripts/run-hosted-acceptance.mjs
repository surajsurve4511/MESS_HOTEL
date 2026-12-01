/** Visible, rate-aware acceptance against an explicitly named hosted test business. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { hostedTestScope } from './hosted-test-scope.mjs';

const file = '.env.browser.hosted.local';
const settings = parse(readFileSync(file));
for (const key of ['E2E_BASE_URL', 'E2E_BUSINESS_ID', 'E2E_BUSINESS_NAME', 'E2E_LOCATION_ID']) {
  if (!settings[key]?.trim()) throw Error(`Set ${key} in ${file}; do not use a real customer's business.`);
}
const origin = new URL(settings.E2E_BASE_URL);
if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/'
  || origin.search || origin.hash || ['localhost', '127.0.0.1', '::1'].includes(origin.hostname)) {
  throw Error('Hosted acceptance requires a bare HTTPS workspace origin.');
}
const slowMo = Number(settings.E2E_SLOW_MO || 750);
if (!Number.isFinite(slowMo) || slowMo < 250 || slowMo > 3000) throw Error('E2E_SLOW_MO must be 250–3000 milliseconds.');
// Staff signup relies on local auto-confirmation and must not be silently reused on hosting.
const { scope, selection, args } = hostedTestScope(process.argv.slice(2));
console.log(`Hosted scope: ${scope}. Recipient activation needs hosted email-confirmation coverage; it is not certified by this run.`);
const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
  '--config', 'playwright.business.config.ts', '--grep', selection,
  '--grep-invert', 'recipient activation', ...args], {
  stdio: 'inherit', env: { ...process.env, ...settings, E2E_ENV_FILE: file,
    E2E_HEADLESS: '0', E2E_SLOW_MO: String(slowMo), E2E_PUBLIC_URL: '' },
});
child.on('error', () => { console.error('Could not start hosted acceptance.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
