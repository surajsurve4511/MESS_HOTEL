import { randomBytes } from 'node:crypto';
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { environment } from './environment';
import { openPage } from './shared-tab';

async function snapshot(page: Page) {
  return { storage: await page.context().storageState(), drafts: await page.evaluate(() => Object.entries(sessionStorage)) };
}
async function restore(page: Page, saved?: Awaited<ReturnType<typeof snapshot>>) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  if (saved) await page.context().addCookies(saved.storage.cookies);
  await openPage(page, '/login');
  await page.evaluate(({ items, drafts }) => {
    localStorage.clear(); sessionStorage.clear();
    for (const { name, value } of items) localStorage.setItem(name, value);
    for (const [name, value] of drafts) sessionStorage.setItem(name, value);
  }, { items: saved?.storage.origins.find(o => o.origin === environment().baseURL)?.localStorage ?? [], drafts: saved?.drafts ?? [] });
}
async function api(page: Page, path: string) {
  return page.evaluate(async path => {
    const response = await fetch(`http://127.0.0.1:3001/api${path}`, { headers: { Authorization: `Bearer ${localStorage.getItem('messmaster-token')}` } });
    return { status: response.status, body: await response.json() };
  }, path);
}

test('@auth @write team: recipient activation, scoped reads, role replacement and revoked session', async ({ page, runName }) => {
  test.setTimeout(240_000);
  expect(environment().baseURL, 'Automatic email confirmation is only a local fixture').toBe('http://127.0.0.1:5173');
  const location = `${runName} Staff`, email = `${runName.toLowerCase()}@example.invalid`;
  await openPage(page, '/messes');
  await page.getByRole('button', { name: 'Add location', exact: true }).click();
  await page.getByPlaceholder('e.g., Downtown Hostel Mess').fill(location);
  await page.getByPlaceholder('Building, Street, City').fill('Synthetic staff acceptance');
  await page.getByRole('button', { name: 'Create Mess', exact: true }).click();
  await expect(page.getByRole('heading', { name: location, exact: true })).toBeVisible();
  await openPage(page, '/team');
  await page.getByRole('combobox', { name: /^Location/ }).selectOption({ label: location });
  const locationId = await page.getByRole('combobox', { name: /^Location/ }).inputValue();
  await page.getByRole('combobox', { name: /^Role/ }).selectOption({ label: 'staff' });
  await page.getByLabel('Staff name').fill(runName);
  await page.getByLabel('Invited email').fill(email);
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  const link = page.locator('a.hos-stay-link');
  await expect(link).toBeVisible();
  const invitation = (await link.getAttribute('href'))!;
  const owner = await snapshot(page);
  const ownerToken = await page.evaluate(() => localStorage.getItem('messmaster-token'));
  try {
    await restore(page);
    await page.goto(invitation);
    await page.getByRole('button', { name: 'New here? Create account' }).click();
    await page.getByLabel('Invited email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(`Test!${randomBytes(18).toString('hex')}`);
    await page.getByRole('button', { name: 'Create staff account', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Accept invitation' })).toBeVisible();
    await page.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(page.getByRole('heading', { name: 'You’re part of the team' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('messmaster-token'))).not.toBe(ownerToken);
    await page.getByRole('link', { name: 'Open workspace →' }).click();
    await expect(page.getByRole('combobox', { name: 'Selected business location' })).toHaveValue(locationId);
    const locations = await api(page, '/messes');
    expect(locations.status).toBe(200);
    expect((locations.body.data ?? locations.body).map((m: { id: string }) => m.id)).toEqual([locationId]);
    const week = new Date(); week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
    const date = week.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    expect((await api(page, `/menu?messId=${locationId}&startDate=${date}`)).status).toBe(200);
    expect((await api(page, `/menu?messId=${environment().locationId}&startDate=${date}`)).status).toBe(403);
    expect((await api(page, '/team')).status).toBe(403);
    const staff = await snapshot(page);
    await restore(page, owner);
    await openPage(page, '/team');
    await page.getByRole('combobox', { name: 'Member', exact: true }).selectOption({ label: runName });
    await page.getByRole('combobox', { name: /^Location/ }).selectOption(locationId);
    await page.getByRole('combobox', { name: /^Role/ }).selectOption({ label: 'chef' });
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Assign role', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Location role assigned' })).toBeVisible();
    await page.reload();
    const directory = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Existing directory' }) });
    await expect(directory.locator('.hos-row').filter({ hasText: email })).toContainText(`${location} · chef`);
    await openPage(page, '/messes');
    const card = page.locator('.glass-card').filter({ has: page.getByRole('heading', { name: location, exact: true }) });
    await card.getByRole('button', { name: 'Closure checklist' }).click();
    const checklist = page.locator('.hos-location-checklist');
    await checklist.getByLabel('Closure reason', { exact: true }).fill('Synthetic staff revocation acceptance');
    await checklist.getByLabel(/I understand new commitments/).check();
    await checklist.getByRole('button', { name: 'Start closing', exact: true }).click();
    await expect(checklist.getByRole('heading', { name: 'Resolve obligations and archive' })).toBeVisible();
    await checklist.getByLabel('Reason', { exact: true }).fill('Synthetic revoke active staff session');
    await checklist.getByLabel(/I have reviewed the obligations/).check();
    const revoked = page.waitForResponse(r => r.url().endsWith('/resolve-access') && r.request().method() === 'POST');
    await checklist.getByRole('button', { name: 'Resolve staff access' }).click();
    expect((await revoked).status()).toBe(200);
    await restore(page, staff);
    await openPage(page, '/mess/meals');
    await expect(page.getByRole('heading', { name: 'No location selected', exact: true })).toBeVisible();
    expect((await api(page, `/menu?messId=${locationId}&startDate=${date}`)).status).toBe(403);
    const remaining = await api(page, '/messes');
    expect(remaining.status).toBe(200);
    expect(remaining.body.data ?? remaining.body).toEqual([]);
  } finally {
    await restore(page, owner);
    await openPage(page, '/platform');
    expect((await api(page, '/auth/me')).status).toBe(200);
  }
});
