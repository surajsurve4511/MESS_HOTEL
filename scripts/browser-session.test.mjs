import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareOwnerSession } from '../tests/business/session.ts';

// Synthetic browser adapter tests: no browser, provider or application requests.
async function scenario(run) {
  const previous = process.cwd();
  const keys = ['E2E_BASE_URL', 'E2E_EMAIL', 'E2E_PASSWORD', 'E2E_BUSINESS_ID', 'E2E_BUSINESS_NAME', 'E2E_LOCATION_ID'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const directory = await mkdtemp(join(tmpdir(), 'browser-session-'));
  try {
    process.chdir(directory);
    for (const k of keys) delete process.env[k];
    Object.assign(process.env, { E2E_BASE_URL: 'https://test.example.invalid', E2E_EMAIL: 'owner@example.invalid', E2E_PASSWORD: 'synthetic-test-value' });
    const fills = [], contexts = [];
    let closed = false;
    const page = {
      on: () => {}, url: () => 'https://test.example.invalid/login',
      waitForResponse: async () => ({ json: async () => ({ user: { id: 'owner' }, organization: { id: 'test-org', name: 'Test business', owner_id: 'owner', approval_status: 'active' }, messes: [{ id: 'location', name: 'Test site', org_id: 'test-org', is_active: true }] }) }),
      goto: async () => {}, waitForURL: async () => {},
      getByLabel: name => ({ fill: async value => { fills.push([name, value]); } }),
      getByRole: () => ({ click: async () => {} }),
    };
    const browser = { newContext: async options => {
      contexts.push(options);
      const context = { newPage: async () => page, storageState: async ({ path }) => writeFile(path, '{}'), close: async () => { closed = true; } };
      page.context = () => context;
      return context;
    } };
    await run({ browser, page, fills, contexts, closed: () => closed });
  } finally {
    process.chdir(previous);
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
    await rm(directory, { recursive: true, force: true });
  }
}
test('fresh session signs in and saves verified business context', () => scenario(async ({ browser, fills, contexts, closed }) => {
  await prepareOwnerSession(browser);
  assert.equal(fills.length, 2);
  assert.deepEqual(contexts, [{}]);
  assert.equal(JSON.parse(await readFile('.playwright/business-context.json', 'utf8')).businessId, 'test-org');
  assert.equal(closed(), true);
}));
test('restored session needs no password entry', () => scenario(async ({ browser, fills, contexts }) => {
  await mkdir('.playwright'); await writeFile('.playwright/business-owner.json', '{}');
  await prepareOwnerSession(browser);
  assert.equal(fills.length, 0);
  assert.equal(contexts[0].storageState, '.playwright/business-owner.json');
}));
test('wrong business is refused', () => scenario(async ({ browser, closed }) => {
  process.env.E2E_BUSINESS_ID = 'different-org';
  await assert.rejects(prepareOwnerSession(browser), /does not match E2E_BUSINESS_ID/);
  assert.equal(closed(), true);
}));
test('missing credentials fail with local setup instructions', () => scenario(async ({ browser }) => {
  delete process.env.E2E_PASSWORD;
  await assert.rejects(prepareOwnerSession(browser), /Set E2E_EMAIL and E2E_PASSWORD/);
}));
test('fill failure does not leak credentials from Playwright call logs', () => scenario(async ({ browser, page, closed }) => {
  page.getByLabel = () => ({ fill: async () => { throw new Error(process.env.E2E_PASSWORD); } });
  await assert.rejects(prepareOwnerSession(browser), error => !error.message.includes(process.env.E2E_PASSWORD) && /Automatic sign-in/.test(error.message));
  assert.equal(closed(), true);
}));

test('account context is reread after login document navigation', () => scenario(async ({ browser, page }) => {
  const successful = page.waitForResponse;
  let calls = 0, reloads = 0;
  page.waitForResponse = async () => ++calls === 1
    ? { json: async () => { throw new Error('Old document gone'); } }
    : successful();
  page.url = () => 'https://test.example.invalid/platform';
  page.reload = async () => { reloads++; };
  await prepareOwnerSession(browser);
  assert.equal(reloads, 1);
}));

test('expired saved session automatically signs in with local credentials', () => scenario(async ({ browser, page, fills }) => {
  await mkdir('.playwright'); await writeFile('.playwright/business-owner.json', '{}');
  const successful = page.waitForResponse;
  let calls = 0;
  page.waitForResponse = async () => {
    if (++calls === 1) throw new Error('No verified session');
    return successful();
  };
  await prepareOwnerSession(browser);
  assert.equal(fills.length, 2);
}));

test('slow account verification preserves the current session without password login', () => scenario(async ({ browser, page, fills }) => {
  await mkdir('.playwright'); await writeFile('.playwright/business-owner.json', '{}');
  page.waitForResponse = async () => { throw new Error('Account response timed out'); };
  page.url = () => 'https://test.example.invalid/platform';
  await assert.rejects(prepareOwnerSession(browser), /keeping the current session/);
  assert.equal(fills.length, 0);
}));

// Verified account responses, rather than unrelated assets, determine session readiness.
test('restored session verifies account while full resource loading remains unfinished', () => scenario(async ({ browser, page, fills }) => {
  await mkdir('.playwright'); await writeFile('.playwright/business-owner.json', '{}');
  page.goto = async (_url, options) => {
    if (options?.waitUntil !== 'domcontentloaded') throw new Error('Resource load remains pending');
  };
  await prepareOwnerSession(browser);
  assert.equal(fills.length, 0);
}));
