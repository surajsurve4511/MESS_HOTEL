import { test, expect } from './fixtures';
import { openPage } from './shared-tab';
import { environment } from './environment';

test('@read reports: displayed counts match the backend and failure recovers', async ({ page }) => {
  const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/analytics/dashboard' && r.status() === 200);
  await openPage(page, '/mess/reports');
  const body = await (await response).json();
  const data = body.data ?? body;
  await expect(page.getByText(`${data.subscribers.active} active members out of ${data.subscribers.total} registered.`, { exact: true })).toBeVisible();
  const periodResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/api/analytics/dashboard' && new URL(r.url()).searchParams.get('timeline') === '7d');
  await page.getByLabel('Attendance period').selectOption('7d');
  const period = await (await periodResponse).json();
  const trend = (period.data ?? period).timelineTrend;
  await expect(page.locator('tbody tr')).toHaveCount(trend.length);
  for (const day of trend) {
    const row = page.locator('tbody tr').filter({ has: page.getByRole('cell', { name: day.date, exact: true }) });
    await expect(row.locator('td')).toHaveText([day.date, String(day.present), String(day.absent)]);
  }
  const pattern = '**/api/analytics/dashboard?*';
  await page.route(pattern, route => route.abort('failed'));
  try {
    await page.getByLabel('Attendance period').selectOption('90d');
    await expect(page.getByRole('alert')).toContainText('Reports could not be verified');
    await expect(page.getByRole('heading', { name: 'Member register' })).toHaveCount(0);
    await page.unroute(pattern);
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Member register' })).toBeVisible();
    await expect(page.getByText(/View individual statements and fee credits in Members/)).toBeVisible();
    await page.getByRole('link', { name: 'Open member bills & collections' }).click();
    await expect(page).toHaveURL(/\/mess\/dues$/);
  } finally { await page.unroute(pattern); }
});

test('@write menu: dish selection, save, publish, lock and unpublish persist', async ({ page, runName }) => {
  test.setTimeout(180_000);
  const location = `${runName} Menu`;
  await openPage(page, '/messes');
  await page.getByRole('button', { name: 'Add location', exact: true }).click();
  await page.getByPlaceholder('e.g., Downtown Hostel Mess').fill(location);
  await page.getByPlaceholder('Building, Street, City').fill('Synthetic menu acceptance');
  await page.getByRole('button', { name: 'Create Mess', exact: true }).click();
  await expect(page.getByRole('heading', { name: location, exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Selected business location' }).selectOption({ label: location });
  try {
    await openPage(page, '/mess/dishes');
    await page.getByRole('button', { name: 'New Dish', exact: true }).click();
    await page.getByPlaceholder('e.g., Paneer Butter Masala').fill(runName);
    await page.getByRole('button', { name: 'Save Dish', exact: true }).click();
    await expect(page.getByRole('heading', { name: runName, exact: true })).toBeVisible();
    await openPage(page, '/mess/meals');
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
    const slot = page.getByRole('button', { name: 'Monday lunch menu', exact: true });
    await slot.click();
    const panel = page.locator('.slide-panel');
    await panel.getByText(runName, { exact: true }).click();
    await panel.getByLabel('Expected Portions').fill('17');
    await panel.getByPlaceholder('e.g., Less spicy, VIP visit...').fill('Synthetic persisted menu note');
    await panel.getByRole('button', { name: 'Save Slot' }).click();
    await expect(panel).toHaveCount(0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(slot).toContainText(runName);
    await expect(slot).toContainText('17 ptns');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Unpublish', exact: true })).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(slot).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Unpublish', exact: true }).click();
    await expect(slot).toHaveAttribute('aria-disabled', 'false');
    await slot.click();
    await expect(panel.getByLabel('Expected Portions')).toHaveValue('17');
    await expect(panel.getByPlaceholder('e.g., Less spicy, VIP visit...')).toHaveValue('Synthetic persisted menu note');
    await panel.getByLabel('Expected Portions').fill('19');
    await panel.getByRole('button', { name: 'Save Slot' }).click();
    await expect(panel).toHaveCount(0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(slot).toContainText('19 ptns');
    await page.getByRole('button', { name: 'Preview timings' }).click();
    await expect(page.getByText(/changes reset when you leave or reload/)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  } finally {
    await openPage(page, '/messes');
    await page.getByRole('combobox', { name: 'Selected business location' }).selectOption(environment().locationId);
  }
});
