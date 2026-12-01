import { openPage } from './shared-tab';
import { test, expect } from './fixtures';

// Route rendering is smoke coverage, not proof of a completed business transaction.
export const screens = [
  ['/messes', 'Business locations'], ['/settings', 'Account settings'], ['/team', 'Your people & access'],
  ['/mess/today', 'MessMaster · Today'], ['/mess/members', 'Members'], ['/mess/plans', 'Meal plans'],
  ['/mess/meals', 'Weekly Menu Planner'], ['/mess/dishes', 'Dish Library'], ['/mess/attendance', 'Attendance'],
  ['/mess/dues', 'Member dues & collections'], ['/mess/reports', 'Member & meal reports'],
  ['/restaurant/today', 'DineMaster · Today'], ['/restaurant/orders', 'Orders'],
  ['/restaurant/tables', 'Table Management'], ['/restaurant/menu', 'Dish Library'],
  ['/restaurant/inventory', 'Ingredients & Stock'], ['/restaurant/kds', 'Kitchen Display'],
  ['/restaurant/finance', 'Finance & P&L'], ['/restaurant/reports', 'Audit Log'],
  ['/restaurant/customers', 'Customers & Loyalty'], ['/restaurant/reservations', 'Reservations'],
  ['/restaurant/expenses', 'Daily Expenses'], ['/room-service/today', 'Today at your property'],
  ['/room-service/rooms', 'Rooms & stays'], ['/room-service/orders', 'Guest orders'],
  ['/room-service/menu', 'Service menu'], ['/room-service/delivery', 'Kitchen & delivery'],
  ['/room-service/folios', 'Food-service folios'],
] as const;
for (const [path, heading] of screens) {
  test(`@smoke ${path} opens the correct business screen`, async ({ page }) => {
    await openPage(page, path);
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    if (path === '/room-service/rooms') {
      await expect(page.getByRole('heading', { name: 'Check in a guest', exact: true })).toBeVisible();
      await expect(page.getByText(/QloApps/i)).toHaveCount(0);
    }
    if (path === '/restaurant/reports') {
      await expect(page.getByText('Loading audit log...', { exact: true })).toHaveCount(0);
      await expect(page.locator('.ro-audit-table-wrap, .ro-audit-empty')).toBeVisible();
    }
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}
test('@smoke unknown address offers a route back to the workspace', async ({ page }) => {
  await openPage(page, '/nonexistent-e2e-screen');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Choose your product' }).click();
  await expect(page).toHaveURL(/\/platform$/);
});
test('@read attendance date navigation restores today', async ({ page }) => {
  await openPage(page, '/mess/attendance');
  const date = page.locator('input[type=date]');
  await expect(date).toBeVisible();
  const today = await date.inputValue();
  await page.getByRole('button', { name: '← Prev', exact: true }).click();
  await expect(date).not.toHaveValue(today);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(date).toHaveValue(today);
});
test('@read plan modal cancel clears unsaved input', async ({ page }) => {
  await openPage(page, '/mess/plans');
  await page.getByRole('button', { name: 'New Plan', exact: true }).click();
  await page.getByPlaceholder('e.g., Full Day, Lunch Only').fill('Unsaved E2E plan');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'New Meal Plan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'New Plan', exact: true }).click();
  await expect(page.getByPlaceholder('e.g., Full Day, Lunch Only')).toHaveValue('');
});
