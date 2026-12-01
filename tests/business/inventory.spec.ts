import { openPage } from './shared-tab';
import { test, expect } from './fixtures';

test('@write inventory: receive, consume, waste and persist exact stock', async ({ page, runName }) => {
  await openPage(page, '/restaurant/inventory');
  await page.getByLabel('Name', { exact: true }).fill(runName);
  await page.getByLabel('Stock unit').selectOption('kg');
  await page.getByLabel('Category', { exact: true }).fill('E2E');
  await page.getByRole('button', { name: 'Add ingredient', exact: true }).click();
  const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: runName, exact: true }) });
  await expect(row).toBeVisible();
  for (const [type, qty, stock] of [['in', '10', '10'], ['out', '2.125', '7.875'], ['waste', '0.875', '7']]) {
    await test.step(`${type} ${qty} kg leaves ${stock} kg`, async () => {
      await page.getByRole('combobox', { name: 'Ingredient', exact: true }).selectOption({ label: `${runName} (kg)` });
      await page.getByRole('combobox', { name: 'Movement', exact: true }).selectOption(type);
      await page.getByLabel('Quantity', { exact: true }).fill(qty);
      await page.getByRole('button', { name: 'Record movement', exact: true }).click();
      await expect(row.getByRole('cell').nth(2)).toHaveText(stock);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(row.getByRole('cell').nth(2)).toHaveText(stock);
    });
  }
  await test.step('Reject overdraw without losing stock or blocking a corrected movement', async () => {
    await page.getByRole('combobox', { name: 'Ingredient', exact: true }).selectOption({ label: `${runName} (kg)` });
    await page.getByRole('combobox', { name: 'Movement', exact: true }).selectOption('out');
    await page.getByLabel('Quantity', { exact: true }).fill('8');
    await page.getByRole('button', { name: 'Record movement', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Not enough stock');
    await expect(row.getByRole('cell').nth(2)).toHaveText('7');
    await expect(page.getByLabel('Quantity', { exact: true })).toBeEnabled();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(row.getByRole('cell').nth(2)).toHaveText('7');
    await page.getByRole('combobox', { name: 'Ingredient', exact: true }).selectOption({ label: `${runName} (kg)` });
    await page.getByRole('combobox', { name: 'Movement', exact: true }).selectOption('out');
    await page.getByLabel('Quantity', { exact: true }).fill('1');
    await page.getByRole('button', { name: 'Record movement', exact: true }).click();
    await expect(row.getByRole('cell').nth(2)).toHaveText('6');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(row.getByRole('cell').nth(2)).toHaveText('6');
  });
});
