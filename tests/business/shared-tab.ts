import { test as base, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { workspaceURL } from './environment';
import { RequestBudget } from './request-budget';

type SharedTab = { context: BrowserContext; page: Page; ownerReady: boolean; pagesOpened: number; requestBudget: RequestBudget };
export async function openPage(page: Page, path: string) {
  return page.goto(new URL(path, workspaceURL()).href, { waitUntil: 'domcontentloaded' });
}

// The dedicated Chrome process and its only tab survive test failures/reruns.
export const sharedTest = base.extend<{}, { sharedTab: SharedTab }>({
  browser: [async ({}, use) => {
    const { endpoint } = JSON.parse(await readFile('.playwright/business-browser.json', 'utf8'));
    const browser = await chromium.connectOverCDP(endpoint, { slowMo: Number(process.env.E2E_SLOW_MO ?? 250) });
    try { await use(browser); }
    finally { await browser.close(); } // CDP disconnect only; Chrome remains open.
  }, { scope: 'worker' }],
  sharedTab: [async ({ browser }, use) => {
    const context = browser.contexts()[0];
    expect(context, 'Dedicated persistent Chrome context').toBeTruthy();
    expect(context.pages(), 'Keep exactly one tab in the test Chrome window').toHaveLength(1);
    const page = context.pages()[0];
    let pagesOpened = 1, passwordLogins = 0;
    const requestBudget = new RequestBudget();
    const onResponse = (response: import('@playwright/test').Response) => {
      const url = new URL(response.url());
      if (url.pathname.startsWith('/api/')) requestBudget.observe(response.headers());
    };
    const onPage = () => { pagesOpened++; };
    const onRequest = (request: import('@playwright/test').Request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith('/auth/v1/token') && url.searchParams.get('grant_type') === 'password') passwordLogins++;
    };
    context.on('page', onPage);
    context.on('request', onRequest);
    context.on('response', onResponse);
    await page.setViewportSize({ width: 1440, height: 960 });
    context.setDefaultTimeout(new URL(workspaceURL()).protocol === 'https:' ? 45_000 : 20_000);
    context.setDefaultNavigationTimeout(30_000);
    const tab: SharedTab = { context, page, requestBudget, ownerReady: false, get pagesOpened() { return pagesOpened; } };
    try { await use(tab); }
    finally {
      context.off('page', onPage); context.off('request', onRequest);
      context.off('response', onResponse);
      expect(pagesOpened, 'The complete run must use exactly one browser tab').toBe(1);
      expect(passwordLogins, 'Never repeatedly sign in during a test run').toBeLessThanOrEqual(1);
      console.log(`Single-tab evidence: ${pagesOpened} tab; ${passwordLogins} password sign-ins; browser kept open.`);
    }
  }, { scope: 'worker' }],
  page: async ({ sharedTab }, use) => { await use(sharedTab.page); },
  context: async ({ sharedTab }, use) => { await use(sharedTab.context); },
});
export { expect };
