import { test, expect } from './fixtures';
import { openPage } from './shared-tab';

test('@read finance: unavailable totals stay hidden until a real retry succeeds', async ({ page }) => {
  const unavailable = '**/api/restaurant/dashboard?*';
  await page.route(unavailable, route => route.abort('failed'));
  try {
    await openPage(page, '/restaurant/finance');
    const error = page.getByRole('alert').filter({ hasText: 'Financial totals could not be verified' });
    await expect(error).toBeVisible();
    await expect(page.locator('.rf-pl-row')).toHaveCount(0);
    await page.unroute(unavailable);
    await error.getByRole('button', { name: 'Retry financial totals' }).click();
    await expect(page.locator('.rf-pl-row')).toBeVisible();
    await expect(error).toHaveCount(0);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    await expect(page.locator('input[type="date"]')).toHaveValue(today);
    await expect(page.locator('.rf-pl-row')).toContainText('Revenue');
    await expect(page.locator('.rf-pl-row')).toContainText('Expenses');
  } finally { await page.unroute(unavailable); }
});
