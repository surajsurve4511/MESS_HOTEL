import { sharedTest, expect } from './shared-tab';
import { environment } from './environment';
import { verifyLocalOwnerMfa } from './mfa';
import { prepareOwnerPage } from './session';

export const test = sharedTest.extend<{ verifiedBusiness: void; requestAllowance: void; runName: string }>({
  runName: async ({}, use) => { await use(`E2E-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`); },
  requestAllowance: [async ({ sharedTab }, use, info) => {
    const delay = sharedTab.requestBudget.delay();
    if (delay) {
      console.log(`API request budget: cooling down ${Math.ceil(delay / 1000)}s before ${info.title}`);
      const until = Date.now() + delay;
      while (Date.now() < until) await new Promise(resolve => setTimeout(resolve, Math.min(30_000, until - Date.now())));
    }
    await use();
  }, { timeout: 960_000 }],
  verifiedBusiness: [async ({ page, context, sharedTab, requestAllowance }, use, info) => {
    void requestAllowance;
    if (!sharedTab.ownerReady) {
      // No trace/video while credentials are entered in this very same tab.
      await prepareOwnerPage(page, false, true);
      sharedTab.ownerReady = true;
    }
    // A retained password session can outlive the recent-owner MFA window.
    // Recheck before sensitive journeys, before recording any trace.
    if (/@write (team:|fixed membership:|location:)|@smoke \/team /.test(info.title)) {
      await verifyLocalOwnerMfa(page);
    }
    const env = environment();
    const errors: string[] = [];
    const consoleErrors: string[] = [];
    const onConsole = (message: import('@playwright/test').ConsoleMessage) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    };
    page.on('console', onConsole);
    const failedResponses: { path: string; status: number }[] = [];
    const onResponse = (response: import('@playwright/test').Response) => {
      if (response.status() >= 400) failedResponses.push({ path: new URL(response.url()).pathname, status: response.status() });
    };
    let failed = false;
    page.on('response', onResponse);
    const onError = (error: Error) => errors.push(error.stack ?? error.message);
    page.on('pageerror', onError);
    const traceEnabled = !info.title.includes('@auth') && process.env.E2E_TRACE !== '0';
    if (traceEnabled) await context.tracing.start({ screenshots: true, snapshots: true });
    try {
      // Verify current server identity without repeatedly opening the billing dashboard.
      // All feature actions below still run through the visible UI in the same tab.
      const response = await page.evaluate(async ({ businessId, locationId, apiURL }) => {
        localStorage.setItem('messmaster-auth', JSON.stringify({ version: 1, state: {
          locationPreference: { organizationId: businessId, locationId },
        } }));
        const token = localStorage.getItem('messmaster-token');
        if (!token) return { status: 401, body: null };
        const result = await fetch(apiURL, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        return { status: result.status, body: await result.json() };
      }, { ...env, apiURL: env.baseURL === 'http://127.0.0.1:5173'
        ? 'http://127.0.0.1:3001/api/auth/me' : `${env.baseURL}/api/auth/me` });
      expect(response.status, 'Account verification must succeed before business actions').toBe(200);
      const raw = response.body;
      const me = raw.data ?? raw;
      expect(me.organization.id, 'Refusing to operate in a different business').toBe(env.businessId);
      expect(me.organization.name).toBe(env.businessName);
      expect(me.organization.owner_id, 'These journeys require the dedicated test owner').toBe(me.user.id);
      expect(me.organization.approval_status).toBe('active');
      expect(me.messes.some((m: { id: string; org_id: string; is_active: boolean; lifecycle_state?: string }) =>
        m.id === env.locationId && m.org_id === env.businessId && m.is_active && m.lifecycle_state !== 'closing')).toBeTruthy();
      await use();
      expect(errors, 'Unhandled browser exceptions').toEqual([]);
      expect(failedResponses.filter(r => r.status >= 500), 'Backend failures must not pass as working screens').toEqual([]);
      if (info.title.includes('@smoke') || info.title.includes('public site:')) {
        expect(failedResponses, 'Screen reads must succeed').toEqual([]);
        expect(consoleErrors, 'Rendered screens must not hide console errors').toEqual([]);
      }
      expect(sharedTab.pagesOpened, 'All workflows must use the original tab').toBe(1);
    } catch (error) { failed = true; throw error; } finally {
      page.off('pageerror', onError);
      page.off('response', onResponse);
      page.off('console', onConsole);
      await info.attach('console-errors', { body: JSON.stringify(consoleErrors), contentType: 'application/json' });
      await info.attach('failed-responses', { body: JSON.stringify(failedResponses), contentType: 'application/json' });
      await info.attach('runtime-errors', { body: JSON.stringify(errors), contentType: 'application/json' });
      if (traceEnabled && (failed || info.status !== info.expectedStatus)) {
        const path = info.outputPath('trace.zip');
        await context.tracing.stop({ path });
        await info.attach('trace', { path, contentType: 'application/zip' });
        await info.attach('failure', { body: await page.screenshot(), contentType: 'image/png' });
      } else if (traceEnabled) await context.tracing.stop();
    }
  }, { auto: true, timeout: 600_000 }],
});
export { expect };
