import { type Browser, type Page, type Response } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, chmod, writeFile } from 'node:fs/promises';
import { workspaceURL, authFile } from './environment.ts';

export function isOwnerContextResponse(response: Response) {
  const path = new URL(response.url()).pathname;
  return (path === '/api/auth/me' && response.request().method() === 'GET') ||
    (path === '/rest/v1/rpc/get_my_profile_context' && response.request().method() === 'POST');
}

/** Login runs in an unrecorded context so passwords never enter test traces/videos. */
export async function prepareOwnerSession(browser: Browser, interactive = false) {
  const baseURL = workspaceURL();
  const context = await browser.newContext({ ...(existsSync(authFile) ? { storageState: authFile } : {}) });
  try {
    await prepareOwnerPage(await context.newPage(), interactive, existsSync(authFile));
  } finally { await context.close(); }
}

/** Verify/sign in on the caller's existing tab; never creates or closes a page. */
export async function prepareOwnerPage(page: Page, interactive = false, restore = false) {
    const baseURL = workspaceURL();
    const context = page.context();
    const verifiedResponse = (timeout: number) => page.waitForResponse(r =>
      isOwnerContextResponse(r) && r.ok(), { timeout }).then(r => r.json()).catch(() => null);
    let response = null;
    if (restore) {
      const restored = verifiedResponse(45_000);
      await page.goto(`${baseURL}/platform`, { waitUntil: 'domcontentloaded' });
      response = await restored;
      if (!response && new URL(page.url()).pathname !== '/login') {
        throw new Error('Existing session could not be verified. Account service may be slow or unavailable; keeping the current session without another password sign-in.');
      }
    }
    if (!response) {
      const email = process.env.E2E_EMAIL?.trim();
      const password = process.env.E2E_PASSWORD;
      if ((!email || !password) && !interactive) throw new Error('Set E2E_EMAIL and E2E_PASSWORD in .env.browser.local, or run npm run test:business:login once.');
      const signedIn = verifiedResponse(email && password ? 45_000 : interactive ? 15 * 60_000 : 45_000);
      let authStatus: number | undefined;
      let contextStatus: number | undefined;
      page.on('response', r => {
        const path = new URL(r.url()).pathname;
        if (path.endsWith('/auth/v1/token')) authStatus = r.status();
        if (path === '/api/auth/me') contextStatus = r.status();
      });
      await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' });
      if (email && password) {
        // Do not propagate Playwright fill errors: call logs can contain filled values.
        try {
          await page.getByLabel('Email', { exact: true }).fill(email);
          await page.getByLabel('Password', { exact: true }).fill(password);
          await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        } catch { throw new Error('Automatic sign-in could not complete. Check the login page and local credentials.'); }
      } else console.log('Sign in in Chrome. Successful login is detected automatically.');
      response = await signedIn;
      // A hard redirect can invalidate response bodies from the login document.
      // Re-read account context on the settled workspace document instead.
      if (!response && ['/platform', '/pending-approval'].includes(new URL(page.url()).pathname)) {
        const settled = verifiedResponse(30_000);
        await page.reload({ waitUntil: 'domcontentloaded' });
        response = await settled;
      }
      if (!response) throw new Error(`No verified owner context. Auth HTTP: ${authStatus ?? 'not observed'}; account HTTP: ${contextStatus ?? 'not observed'}; page: ${new URL(page.url()).pathname}. Check credentials, email verification, business setup, or MFA.`);
    }
    const raw = response;
    const me = raw.data ?? raw;
    if (!me.user?.id || !me.organization?.id || me.organization.owner_id !== me.user.id) throw new Error('The signed-in account must own the dedicated test business.');
    for (const [key, actual] of [['E2E_BUSINESS_ID', me.organization.id], ['E2E_BUSINESS_NAME', me.organization.name]]) {
      if (process.env[key] && process.env[key] !== actual) throw new Error(`Signed-in business does not match ${key}.`);
    }
    const locations = (me.messes ?? []).filter((m: { org_id: string; is_active: boolean; lifecycle_state?: string }) => m.org_id === me.organization.id && m.is_active && m.lifecycle_state !== 'closing');
    if (process.env.E2E_LOCATION_ID && !locations.some((m: { id: string }) => m.id === process.env.E2E_LOCATION_ID)) throw new Error('Configured location is unavailable.');
    await page.waitForURL(url => ['/platform', '/pending-approval'].includes(url.pathname), { timeout: 60_000 });
    await mkdir('.playwright', { recursive: true, mode: 0o700 });
    await context.storageState({ path: authFile });
    await chmod(authFile, 0o600);
    await writeFile('.playwright/business-context.json', JSON.stringify({ baseURL, businessId: me.organization.id,
      businessName: me.organization.name, approvalStatus: me.organization.approval_status,
      locations: locations.map((m: { id: string; name: string }) => ({ id: m.id, name: m.name })) }, null, 2) + '\n', { mode: 0o600 });

}
