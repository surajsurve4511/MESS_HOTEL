/** Local public-site acceptance: block external traffic and surface runtime/hydration failures. */
import { test as base, expect } from '@playwright/test';

export const test = base.extend<{ browserDiagnostics: void }>({
  browserDiagnostics: [async ({ context, page }, use, testInfo) => {
    const errors: string[] = [];
    const blocked: string[] = [];
    const mocks: string[] = [];
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === 'http://127.0.0.1:3100') return route.continue();
      if (url.origin === 'https://fonts.googleapis.com' && url.pathname === '/css2') {
        mocks.push('Google Fonts stylesheet: local system font fallback');
        return route.fulfill({ status: 200, contentType: 'text/css', body: '/* Offline acceptance uses system fonts. */' });
      }
      blocked.push(`${url.origin}${url.pathname}`);
      await route.abort('blockedbyclient');
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('response', response => {
      if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${new URL(response.url()).pathname}`);
    });
    await use();
    await testInfo.attach('browser-diagnostics', {
      body: JSON.stringify({ viewport: page.viewportSize(), errors, mocks, blockedExternalRequests: blocked }, null, 2),
      contentType: 'application/json',
    });
    expect(blocked, 'Unexpected external requests; no provider or production traffic is allowed').toEqual([]);
    expect(errors, 'Browser runtime, hydration, console or HTTP errors').toEqual([]);
  }, { auto: true }],
});
export { expect };
