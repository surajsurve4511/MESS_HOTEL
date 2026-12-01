import { openPage } from './shared-tab';
import { test, expect } from './fixtures';

test('@write restaurant reservation remains visible after reload', async ({ page, runName }) => {
  await openPage(page, '/restaurant/reservations');
  await page.getByRole('button', { name: 'New Reservation', exact: true }).click();
  await page.getByPlaceholder('Guest name', { exact: true }).fill(runName);
  await page.getByPlaceholder('+91 98765 43210', { exact: true }).fill('0000000000');
  await page.getByPlaceholder('Birthday cake, high chair, window seat...').fill('Automated test reservation');
  await page.getByRole('button', { name: 'Book Table', exact: true }).click();
  await expect(page.getByText(runName, { exact: true }).first()).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText(runName, { exact: true }).first()).toBeVisible();
});

test('@write restaurant expense is recorded with its amount and vendor', async ({ page, runName }) => {
  await openPage(page, '/restaurant/expenses');
  await page.getByRole('button', { name: 'Record Expense', exact: true }).click();
  await page.getByPlaceholder('0', { exact: true }).fill('12.50');
  await page.getByPlaceholder('e.g. 5kg tomatoes, LPG cylinder refill...').fill(runName);
  await page.getByPlaceholder('Vendor name (optional)').fill('E2E Supplier');
  await page.getByRole('button', { name: 'Save Expense', exact: true }).click();
  const row = page.locator('.re-expense-card').filter({ hasText: runName });
  await expect(row).toContainText('12.5');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(row).toContainText('12.5');
  await expect(row).toContainText('E2E Supplier');
});

test('@write restaurant table creation persists its identity', async ({ page, runName }) => {
  await openPage(page, '/restaurant/tables');
  await page.getByRole('button', { name: 'Add Table', exact: true }).click();
  await page.getByPlaceholder('e.g. T1, A3, Booth-2').fill(runName.slice(-16));
  await page.locator('.ro-modal').getByRole('button', { name: 'Add Table', exact: true }).click();
  await expect(page.getByText(runName.slice(-16), { exact: true })).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText(runName.slice(-16), { exact: true })).toBeVisible();
});

test('@write dish catalogue creation and search preserve recipe notes', async ({ page, runName }) => {
  await openPage(page, '/restaurant/menu');
  await page.getByRole('button', { name: 'New Dish', exact: true }).click();
  await page.getByPlaceholder('e.g., Paneer Butter Masala').fill(runName);
  await page.getByPlaceholder('Optional cooking instructions or notes for the chef...').fill('E2E recipe instructions');
  await page.getByRole('button', { name: 'Save Dish', exact: true }).click();
  await expect(page.getByRole('heading', { name: runName, exact: true })).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('Search dishes by name or category...').fill(runName);
  const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: runName, exact: true }) });
  await expect(card).toHaveCount(1);
  await card.getByTitle('Edit dish', { exact: true }).click();
  await expect(page.getByPlaceholder('Optional cooking instructions or notes for the chef...')).toHaveValue('E2E recipe instructions');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('@write restaurant order: cart arithmetic, kitchen states, bill download and payment', async ({ page, runName }) => {
  test.setTimeout(240_000);
  await openPage(page, '/restaurant/menu');
  await page.getByRole('button', { name: 'New Dish', exact: true }).click();
  await page.getByPlaceholder('e.g., Paneer Butter Masala').fill(runName);
  // These legacy fields have visual labels without htmlFor associations.
  await page.locator('#dish-form input[type=number]').nth(1).fill('100');
  await page.getByRole('button', { name: 'Save Dish', exact: true }).click();
  await expect(page.getByRole('heading', { name: runName, exact: true })).toBeVisible();
  await openPage(page, '/restaurant/orders');
  await page.getByRole('button', { name: 'New Order', exact: true }).first().click();
  await page.getByRole('button', { name: 'Takeaway', exact: true }).click();
  await page.getByPlaceholder('Customer name', { exact: true }).fill(runName);
  await page.getByPlaceholder('Search menu...').fill(runName);
  await page.locator('.ro-dish-card').filter({ hasText: runName }).click();
  await expect(page.locator('.ro-summary-line.total')).toContainText('₹105');
  await page.getByRole('button', { name: 'Place Order & Send to Kitchen', exact: true }).click();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const order = page.locator('.ro-order-card').filter({ hasText: runName });
  await expect(order).toHaveCount(1);
  await expect(order).toContainText('₹105');
  const orderNumber = await order.locator('strong').first().innerText();
  // Staff acceptance may already confirm atomically; guest/pending orders expose Confirm.
  const state = await order.getAttribute('class');
  expect(state).toMatch(/\b(pending|confirmed)\b/);
  if (state?.split(' ').includes('pending')) await order.getByRole('button', { name: 'Confirm', exact: true }).click();
  for (const [action, status] of [['Mark Preparing', 'preparing'], ['Mark Ready', 'ready'], ['Mark Served', 'served']]) {
    await order.getByRole('button', { name: action, exact: true }).click();
    await expect(order).toHaveClass(new RegExp(`\\b${status}\\b`));
  }
  const download = page.waitForEvent('download');
  await order.getByRole('button', { name: 'Generate Bill', exact: true }).click();
  const receipt = await download;
  expect(await receipt.failure()).toBeNull();
  expect(receipt.suggestedFilename()).toMatch(/\.pdf$/i);
  await order.getByRole('button', { name: 'Mark Paid', exact: true }).click();
  await page.locator('.ro-modal').getByRole('button', { name: 'Cash', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Payment', exact: true }).click();
  await expect(order).toHaveClass(/\bpaid\b/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(order).toHaveClass(/\bpaid\b/);
  await expect(order).toContainText('₹105');
  await expect(order.getByRole('button', { name: 'Mark Paid', exact: true })).toHaveCount(0);
  await test.step('Audit log shows the paid transition for this order', async () => {
    await openPage(page, '/restaurant/reports');
    await page.getByLabel('Audit status', { exact: true }).selectOption('paid');
    await expect(page.getByText('Loading audit log...', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    const entry = page.getByRole('row').filter({ has: page.getByRole('cell', { name: orderNumber, exact: true }) });
    await expect(entry).toHaveCount(1);
    await expect(entry).toContainText('Paid');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByLabel('Audit status', { exact: true }).selectOption('paid');
    await expect(entry).toHaveCount(1);
  });

});
