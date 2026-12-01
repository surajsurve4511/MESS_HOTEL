/** Real hosted recovery request; inbox delivery remains a separate acceptance step. */
import { test, expect } from './fixtures';
import { asAnonymousGuest } from './same-tab-guest';
import { openPage } from './shared-tab';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile, chmod } from 'node:fs/promises';

test('@auth hosted confirmed account completes business setup', async ({ page }) => {
  test.skip(!process.env.E2E_BASE_URL?.startsWith('https://') || !process.env.E2E_LIFECYCLE_EMAIL, 'Requires the hosted confirmed test identity.');
  const account = JSON.parse(await readFile('.playwright/hosted-lifecycle-account.json', 'utf8'));
  await asAnonymousGuest(page, async guest => {
    await openPage(guest, '/login');
    await guest.getByLabel('Email', { exact: true }).fill(account.email);
    try { await guest.getByLabel('Password', { exact: true }).fill(account.password); }
    catch { throw Error('Private lifecycle password entry failed; value suppressed.'); }
    await guest.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(guest).toHaveURL(/\/(setup-business|pending-approval)$/, { timeout: 30000 });
    if (new URL(guest.url()).pathname === '/setup-business') {
      await guest.getByLabel('Your name', { exact: true }).fill('Hosted lifecycle acceptance');
      await guest.getByLabel('Business name', { exact: true }).fill('Hosted lifecycle acceptance business');
      await guest.getByLabel('Unique business ID', { exact: true }).fill(`hosted-lifecycle-${Date.now()}`);
      await guest.getByLabel('Billing contact email', { exact: true }).fill(account.email);
      await guest.getByRole('button', { name: 'Save business setup', exact: true }).click();
      await expect(guest).toHaveURL(/\/pending-approval$/, { timeout: 30000 });
    }
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await expect(guest).toHaveURL(/\/pending-approval$/);
    await expect(guest.getByRole('button', { name: 'Refresh business status' })).toBeVisible();
    await openPage(guest, '/mess/members');
    await expect(guest).toHaveURL(/\/pending-approval$/);
  }, true);
});

test('@auth hosted registration requests real email confirmation', async ({ page }) => {
  test.skip(!process.env.E2E_BASE_URL?.startsWith('https://') || !process.env.E2E_LIFECYCLE_EMAIL, 'Requires the hosted user-controlled test inbox.');
  const path = '.playwright/hosted-lifecycle-account.json';
  let account: { email: string; password: string };
  try { account = JSON.parse(await readFile(path, 'utf8')); }
  catch {
    account = { email: process.env.E2E_LIFECYCLE_EMAIL!, password: `Test!${randomBytes(24).toString('hex')}` };
    await writeFile(path, JSON.stringify(account), { mode: 0o600 });
    await chmod(path, 0o600);
  }
  expect(account.email).toBe(process.env.E2E_LIFECYCLE_EMAIL);
  await asAnonymousGuest(page, async guest => {
    await openPage(guest, '/register');
    await guest.getByLabel('Your name', { exact: true }).fill('Hosted lifecycle acceptance');
    await guest.getByLabel('Email', { exact: true }).fill(account.email);
    try {
      await guest.getByLabel('Password', { exact: true }).fill(account.password);
      await guest.getByLabel('Confirm password', { exact: true }).fill(account.password);
    } catch { throw Error('Could not fill private lifecycle credentials; values suppressed.'); }
    await guest.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(guest.getByRole('status')).toContainText('Check your email to confirm your account');
  });
});

test('@auth hosted recovery request preserves owner session', async ({ page }) => {
  test.skip(!process.env.E2E_BASE_URL?.startsWith('https://') || !process.env.E2E_LIFECYCLE_EMAIL, 'Requires the hosted user-controlled test inbox.');
  await asAnonymousGuest(page, async guest => {
    await openPage(guest, '/forgot-password');
    await guest.getByLabel('Email', { exact: true }).fill(process.env.E2E_LIFECYCLE_EMAIL!);
    const response = guest.waitForResponse(r => new URL(r.url()).pathname === '/auth/v1/recover'
      && r.request().method() === 'POST', { timeout: 30000 });
    await guest.getByRole('button', { name: 'Send reset email', exact: true }).click();
    expect((await response).status(), 'Provider must accept the request; delivery is checked separately').toBe(200);
    await expect(guest.getByRole('status')).toContainText('If this email is registered, check your inbox');
  });
});
