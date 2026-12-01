import { openPage } from './shared-tab';
import { sharedTest as test, expect } from './shared-tab';
import { workspaceURL } from './environment';
import { asAnonymousGuest } from './same-tab-guest';

// Signed-out checks are opt-in and must start with a signed-out test profile.
if (process.env.E2E_AUTH_CHECKS === '1') {
for (const path of ['/platform', '/messes', '/settings', '/team', '/mess/members', '/mess/dues', '/restaurant/orders', '/restaurant/finance', '/room-service/rooms', '/room-service/folios']) {
  test(`@auth signed-out visitor cannot open ${path}`, async ({ page }) => {
    await asAnonymousGuest(page, async guest => {
      workspaceURL();
      await openPage(guest, path);
      await expect(guest).toHaveURL(/\/login$/);
      await expect(guest.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
      await expect(guest.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
    });
  });
}

test('@auth empty login uses browser validation without an auth request', async ({ page }) => {
  await asAnonymousGuest(page, async guest => {
    workspaceURL();
    let requests = 0;
    const countAuthRequest = (r: import('@playwright/test').Request) => { if (new URL(r.url()).pathname.endsWith('/token')) requests++; };
    guest.on('request', countAuthRequest);
    try {
      await openPage(guest, '/login');
      // Chrome can restore credentials into this persistent visible test profile.
      // Clear them explicitly so this remains an empty-form validation, without
      // transmitting a credential or changing the saved owner session.
      await guest.getByLabel('Email', { exact: true }).fill('');
      await guest.getByLabel('Password', { exact: true }).fill('');
      await guest.getByRole('button', { name: 'Sign in', exact: true }).click();
      expect(await guest.getByLabel('Email', { exact: true }).evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
      expect(requests).toBe(0);
    } finally { guest.off('request', countAuthRequest); }
  });
});

}
