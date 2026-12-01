import { type Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { openPage } from './shared-tab';
import { environment } from './environment';

async function createLocation(page: Page, name: string) {
  await openPage(page, '/messes');
  await page.getByRole('button', { name: 'Add location', exact: true }).click();
  await page.getByPlaceholder('e.g., Downtown Hostel Mess').fill(name);
  await page.getByPlaceholder('Building, Street, City').fill('Synthetic browser acceptance location');
  await page.getByRole('button', { name: 'Create Mess', exact: true }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Selected business location' }).selectOption({ label: name });
}
async function restoreLocation(page: Page) {
  await openPage(page, '/messes');
  await page.getByRole('combobox', { name: 'Selected business location' }).selectOption(environment().locationId);
}

test('@write meals: credit eligibility, unpaid denial, skip/attend, duplicate redemption and close', async ({ page, runName }) => {
  // Hosted API latency plus visible pacing and the real preparation-cutoff wait
  // exceed the local four-minute journey budget. Assertion deadlines stay intact.
  test.setTimeout(environment().baseURL === 'http://127.0.0.1:5173' ? 240_000 : 480_000);
  const site = `${runName} Meals`, member = `${runName} Credit`, unpaid = `${runName} Unpaid`, plan = `${runName} Plan`;
  await createLocation(page, site);
  try {
    const selected = await page.getByRole('combobox', { name: 'Selected business location' }).inputValue();
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Selected business location' })).toHaveValue(selected);
    await openPage(page, '/mess/plans');
    await page.getByRole('button', { name: 'New Plan', exact: true }).click();
    await page.getByPlaceholder('e.g., Full Day, Lunch Only').fill(plan);
    await page.getByPlaceholder('3000', { exact: true }).fill('100');
    await page.getByRole('button', { name: 'Create Plan', exact: true }).click();
    await expect(page.getByRole('heading', { name: plan, exact: true })).toBeVisible();
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    let unpaidId = '';
    for (const [name, credit] of [[member, true], [unpaid, false]] as const) {
      await openPage(page, '/mess/members');
      await page.getByRole('button', { name: 'Add Member', exact: true }).click();
      const modal = page.getByRole('dialog');
      await modal.getByLabel('Member name', { exact: true }).fill(name);
      await modal.getByLabel('Fixed-fee template').selectOption({ label: `${plan} — ₹100.00` });
      await modal.getByLabel('First service date').fill(today);
      await modal.getByLabel('Last service date').fill(today);
      if (credit) {
        await modal.getByLabel(/Approve access before full payment/).check();
        await modal.getByLabel('Credit approval reason').fill('Synthetic approved credit for meal acceptance');
      }
      await modal.getByLabel(/I confirm the full fixed fee/).check();
      const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/mess/contracts' && r.request().method() === 'POST');
      await modal.getByRole('button', { name: 'Create contract and bill' }).click();
      const created = await (await response).json();
      if (!credit) unpaidId = created.data.subscriberId;
      await expect(modal.getByRole('status')).toContainText(credit ? 'Credit approval was recorded.' : 'requires full collection');
      await modal.getByRole('button', { name: 'Close', exact: true }).click();
    }
    await openPage(page, '/mess/attendance');
    const service = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Fixed member meal service', exact: true }) });
    const times = await page.evaluate(() => {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const end = new Date(start); end.setDate(end.getDate() + 1);
      const local = (time: number) => { const d = new Date(time); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0,16); };
      const cutoff = local(Math.min(Date.now() + 90_000, end.getTime() - 120_000));
      return { open: local(Math.max(Date.now() - 600_000, start.getTime())), cutoff,
        cutoffEpoch: new Date(cutoff).getTime(), close: local(Math.min(Date.now() + 600_000, end.getTime() - 60_000)) };
    });
    await service.getByRole('combobox', { name: /^Meal/ }).selectOption('lunch');
    await service.getByLabel('Opens', { exact: true }).fill(times.open);
    await service.getByLabel('Preparation cutoff', { exact: true }).fill(times.cutoff);
    await service.getByLabel('Closes', { exact: true }).fill(times.close);
    await service.getByLabel('Extra late places', { exact: true }).fill('1');
    const configured = page.waitForResponse(r => new URL(r.url()).pathname === '/api/mess/sessions'
      && r.request().method() === 'POST', { timeout: 60_000 });
    await service.getByRole('button', { name: 'Create session', exact: true }).click();
    expect((await configured).status(), 'Meal session creation must be confirmed by the server').toBe(200);
    await expect(service).toContainText('Served 0');
    await service.getByRole('combobox', { name: /^Session/ }).selectOption({ label: 'lunch' });
    expect(unpaidId).toMatch(/^[a-f0-9-]{36}$/);
    await service.getByLabel('Staff lookup').fill(unpaidId);
    await service.getByRole('button', { name: 'Redeem meal', exact: true }).click();
    await expect(service.getByRole('alert')).toContainText('No funded, uncancelled contract');
    await expect(service).toContainText('Served 0');
    await service.getByLabel('Staff lookup').fill('');
    await service.getByRole('combobox', { name: /^Member/ }).selectOption({ label: `${member} ` });
    await service.getByRole('button', { name: 'Skip before cutoff' }).click();
    await expect(service.getByRole('status')).toContainText('Skip recorded; fixed fee and validity unchanged.');
    await service.getByRole('button', { name: 'Attend before cutoff' }).click();
    await expect(service.getByRole('status')).toContainText('Participation recorded; fixed fee and validity unchanged.');
    await service.getByRole('button', { name: 'Redeem meal', exact: true }).click();
    await expect(service.getByRole('status').filter({ hasText: 'Meal redeemed' })).toBeVisible();
    await expect(service).toContainText('Served 1');
    await service.getByRole('button', { name: 'Redeem meal', exact: true }).click();
    await expect(service.getByRole('status').filter({ hasText: 'Already served' })).toBeVisible();
    await expect(service).toContainText('Served 1');
    await expect.poll(() => Date.now(), { timeout: 120_000, intervals: [1000] }).toBeGreaterThan(times.cutoffEpoch);
    await page.reload();
    await expect(service).toContainText('Preparation 1');
    // These contracts are created only after the preparation roster has frozen.
    for (const suffix of ['Late allowed', 'Late full']) {
      await openPage(page, '/mess/members');
      await page.getByRole('button', { name: 'Add Member', exact: true }).click();
      const modal = page.getByRole('dialog');
      await modal.getByLabel('Member name', { exact: true }).fill(`${runName} ${suffix}`);
      await modal.getByLabel('Fixed-fee template').selectOption({ label: `${plan} — ₹100.00` });
      await modal.getByLabel('First service date').fill(today);
      await modal.getByLabel('Last service date').fill(today);
      await modal.getByLabel(/Approve access before full payment/).check();
      await modal.getByLabel('Credit approval reason').fill('Synthetic late-arrival acceptance credit');
      await modal.getByLabel(/I confirm the full fixed fee/).check();
      await modal.getByRole('button', { name: 'Create contract and bill' }).click();
      await expect(modal.getByRole('status')).toContainText('Credit approval was recorded.');
      await modal.getByRole('button', { name: 'Close', exact: true }).click();
    }
    await openPage(page, '/mess/attendance');
    await service.getByRole('combobox', { name: /^Session/ }).selectOption({ label: 'lunch' });
    await service.getByRole('combobox', { name: /^Member/ }).selectOption({ label: `${runName} Late allowed ` });
    await service.getByRole('button', { name: 'Redeem meal', exact: true }).click();
    await expect(service.getByRole('alert')).toContainText('Record a reason');
    await service.getByLabel('Late admission reason').fill('Synthetic acceptance: one extra place');
    await service.getByRole('button', { name: 'Redeem meal', exact: true }).click();
    await expect(service.getByRole('status')).toContainText('Meal redeemed · Late arrival');
    await expect(service).toContainText('Preparation 1 · Served 2 · Late 1');
    await service.getByRole('combobox', { name: /^Member/ }).selectOption({ label: `${runName} Late full ` });
    await service.getByRole('button', { name: 'Redeem meal', exact: true }).click();
    await expect(service.getByRole('alert')).toContainText('No configured extra meal places remain');
    await expect(service).toContainText('Preparation 1 · Served 2 · Late 1');
    await service.getByRole('button', { name: 'Close session', exact: true }).click();
    await expect(service).toContainText('Closed');
    await page.reload();
    await expect(service).toContainText('Preparation 1 · Served 2 · Late 1');
    await expect(service).toContainText('Closed');
    await openPage(page, '/mess/dues');
    for (const name of [member, unpaid]) {
      const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) });
      await expect(row.getByRole('cell', { name: '₹100.00', exact: true })).toBeVisible();
    }
  } finally { await restoreLocation(page); }
});

test('@write location: create, pause, resume, close and archive an empty test location', async ({ page, runName }) => {
  test.setTimeout(150_000);
  const name = `${runName} Empty`;
  await createLocation(page, name);
  try {
    const card = page.locator('.glass-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
    // Edit inactive state without touching the original test branch.
    for (const active of [false, true]) {
      await card.getByTitle('Edit', { exact: true }).click();
      await page.locator('#is_active').setChecked(active);
      await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
      await page.reload();
      await expect(card).toContainText(active ? 'Active' : 'Inactive (Paused)');
    }
    await restoreLocation(page);
    await card.getByRole('button', { name: 'Closure checklist', exact: true }).click();
    const checklist = page.locator('.hos-location-checklist');
    await expect(checklist).not.toContainText('still need implementation');
    await checklist.getByLabel('Closure reason', { exact: true }).fill('Synthetic acceptance: close empty location');
    await checklist.getByLabel(/I understand new commitments/).check();
    await checklist.getByRole('button', { name: 'Start closing', exact: true }).click();
    await expect(checklist.getByRole('status').filter({ hasText: 'This location is closing' })).toBeVisible();
    await expect(checklist.getByRole('heading', { name: 'Resolve obligations and archive' })).toBeVisible();
    await checklist.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: archive empty location');
    await checklist.getByLabel(/I have reviewed the obligations/).check();
    await expect(checklist.getByRole('button', { name: 'Archive location', exact: true })).toBeEnabled();
    await checklist.getByRole('button', { name: 'Archive location', exact: true }).click();
    await page.reload();
    await expect(card).toHaveCount(0);
  } finally { await restoreLocation(page); }
});
