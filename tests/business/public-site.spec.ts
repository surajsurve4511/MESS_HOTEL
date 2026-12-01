import { test, expect } from './fixtures';
import { openPage } from './shared-tab';
import { asAnonymousGuest } from './same-tab-guest';

// Same-tab anonymous guards preserve the owner session in memory; no signOut or password request.
test('@auth anonymous route guards preserve the owner session', async ({ page }) => {
  test.setTimeout(120_000);
  await asAnonymousGuest(page, async guest => {
    for (const path of ['/platform','/messes','/settings','/team','/mess/members','/mess/dues','/restaurant/orders','/restaurant/finance','/room-service/rooms','/room-service/folios']) {
      await openPage(guest, path);
      await expect(guest).toHaveURL(/\/login$/);
      await expect(guest.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
      await expect(guest.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
    }
    let attempts = 0;
    const onRequest = (request: import('@playwright/test').Request) => {
      if (new URL(request.url()).pathname.endsWith('/token')) attempts++;
    };
    guest.on('request', onRequest);
    try {
      await guest.getByLabel('Password', { exact: true }).fill('');
      const email = guest.getByLabel('Email', { exact: true });
      await email.fill('invalid-address');
      await expect(email).toHaveValue('invalid-address');
      await expect.poll(() => email.evaluate((input: HTMLInputElement) => input.validity.typeMismatch)).toBe(true);
      await guest.getByRole('button', { name: 'Sign in', exact: true }).click();
      expect(await guest.getByLabel('Email', { exact: true }).evaluate((input: HTMLInputElement) => input.validity.typeMismatch)).toBe(true);
      expect(attempts).toBe(0);
    } finally { guest.off('request', onRequest); }
  });
  await openPage(page, '/mess/members');
  await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();
});

const publicURL = process.env.E2E_PUBLIC_URL;
if (publicURL) {
  if (new URL(publicURL).origin !== 'http://127.0.0.1:3100') throw Error('Public acceptance requires the local website at port 3100.');
  for (const viewport of [{ width: 1440, height: 960 }, { width: 360, height: 800 }]) {
    test(`@read public site: demo, policies, contact and navigation at ${viewport.width}px`, async ({ page }) => {
      test.setTimeout(180_000);
      // Offline font fallback only; no business responses are intercepted.
      const fonts = '**/fonts.googleapis.com/**';
      await page.route(fonts, route => route.fulfill({ status: 200, contentType: 'text/css', body: '/* Use system fonts in offline acceptance. */' }));
      try {
        await page.setViewportSize(viewport);
        await page.goto(`${publicURL}/demo`);
        await expect(page.getByRole('tab', { name: /MessMaster/ })).toHaveAttribute('aria-selected', 'true');
        await page.getByRole('tabpanel').getByRole('button', { name: 'Next chapter', exact: true }).click();
        await expect(page.getByRole('tabpanel').getByRole('status')).toContainText('2 /');
        await page.getByRole('tab', { name: /DineMaster/ }).click();
        await expect(page.getByRole('tabpanel').getByRole('status')).toContainText('1 /');
        await page.getByRole('tab', { name: /DineMaster/ }).press('ArrowRight');
        await expect(page.getByRole('tab', { name: /StayServe/ })).toHaveAttribute('aria-selected', 'true');
        for (const [path, title] of [['privacy','Privacy Policy'],['terms','Terms of Service'],['refund','Refund Policy'],['cookies','Cookie Policy']]) {
          await page.goto(`${publicURL}/${path}`);
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
          await expect(page.locator('article')).toContainText('SURVE COMPANY');
          await expect(page.locator('article')).toContainText('Shivaji Nagar, Pune');
          await expect(page.getByRole('heading', { name: 'Contact and complaints' })).toBeVisible();
          await expect(page.locator('article a[href="mailto:survecompany@gmail.com"]')).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
        }
        await page.goto(`${publicURL}/contact`);
        await expect(page.locator('main a[href^="mailto:"]').first()).toBeVisible();
        await expect(page.getByText('Message sent', { exact: true })).toHaveCount(0);
        if (viewport.width < 600) {
          const menu = page.locator('button[aria-controls="mobile-navigation"]');
          await menu.click();
          await expect(menu).toHaveAttribute('aria-expanded', 'true');
          await page.locator('#mobile-navigation').getByRole('link', { name: 'Explore demo', exact: true }).click();
          await expect(page).toHaveURL(/\/demo$/);
          await expect(menu).toHaveAttribute('aria-expanded', 'false');
        }
        // Next's off-screen route announcer is an accessibility live region, not an error.
        await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toHaveCount(0);
      } finally {
        await page.unroute(fonts);
        await page.setViewportSize({ width: 1440, height: 960 });
        await openPage(page, '/mess/members');
      }
    });
  }
}
