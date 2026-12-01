import { expect, type Page } from '@playwright/test';
import { workspaceURL } from './environment';
import { previewAccessCookies } from '../../scripts/browser-preview-cookies.mjs';

/** Preserve the owner session in memory while exercising public guest access in this tab. */
export async function asAnonymousGuest(page: Page, visit: (page: Page) => Promise<void>, allowSeparateIdentity = false) {
  const context = page.context();
  const origin = workspaceURL();
  const owner = await context.storageState();
  const ownerToken = owner.origins.find(item => item.origin === origin)?.localStorage.find(item => item.name === 'messmaster-token')?.value;
  const ownerDrafts = await page.evaluate(() => Object.entries(sessionStorage));
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('about:blank');
  await context.clearCookies();
  // Deployment protection is independent of the application owner's session.
  await context.addCookies(previewAccessCookies(owner.cookies, origin));
  const leaks: string[] = [];
  const onRequest = (request: import('@playwright/test').Request) => {
    const url = new URL(request.url());
    if (url.origin === 'http://127.0.0.1:3001' || url.origin === origin) {
      const authorization = request.headers().authorization;
      if (authorization && (!allowSeparateIdentity || authorization === `Bearer ${ownerToken}`)) leaks.push(url.pathname);
    }
  };
  page.on('request', onRequest);
  try {
    await visit(page);
    expect(leaks, 'Guest requests must not carry the owner authorization header').toEqual([]);
  } finally {
    page.off('request', onRequest);
    await page.goto('about:blank');
    await context.clearCookies();
    await context.addCookies(owner.cookies);
    // Restore before booting app code: login-page auth initialization can otherwise
    // race with restoration and clear the saved owner session.
    const restoreURL = `${origin}/__browser_session_restore`;
    await page.route(restoreURL, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Restoring test session</title>' }));
    try {
      await page.goto(restoreURL);
      await page.evaluate(({ items, drafts }) => {
        localStorage.clear(); sessionStorage.clear();
        for (const { name, value } of items) localStorage.setItem(name, value);
        for (const [name, value] of drafts) sessionStorage.setItem(name, value);
      }, { items: owner.origins.find(item => item.origin === origin)?.localStorage ?? [], drafts: ownerDrafts });
    } finally { await page.unroute(restoreURL); }
    // UI readiness is asserted by the caller; restore only needs to commit the
    // workspace navigation. A slow protected preview must not turn cleanup into
    // a false guest-flow failure after cookies and storage have been restored.
    try {
      await page.goto(`${origin}/platform`, { waitUntil: 'commit', timeout: 15_000 });
    } catch (error) {
      if (new URL(page.url()).origin !== origin) throw error;
    }
  }
}
