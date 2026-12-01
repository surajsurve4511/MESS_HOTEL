import { openPage } from './shared-tab';
import { test, expect } from './fixtures';
import { asAnonymousGuest } from './same-tab-guest';

test('@write room service: check-in, guest order, delivery, collection, checkout and revoked link', async ({ page, runName }) => {
  test.setTimeout(300_000);
  const room = runName.slice(-18);
  const guestName = `${runName} Guest`;
  const dish = `${runName} Dish`;
  await openPage(page, '/room-service/menu');
  await page.getByLabel('Dish name', { exact: true }).fill(dish);
  await page.getByLabel('Inclusive price').fill('25.50');
  await page.getByLabel('Remaining servings').fill('3');
  await page.getByRole('button', { name: 'Add dish', exact: true }).click();
  await expect(page.locator('.hos-row').filter({ hasText: dish })).toContainText('3 remaining servings');

  await openPage(page, '/room-service/rooms');
  await page.getByLabel('Room number', { exact: true }).fill(room);
  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Room added.' })).toBeVisible();
  await page.getByLabel('Vacant room').selectOption({ label: room });
  await page.getByLabel('Guest name', { exact: true }).fill(guestName);
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  const link = page.locator('.hos-stay-link a');
  await expect(link).toBeVisible();
  const guestURL = await link.getAttribute('href');
  expect(guestURL).toBeTruthy();
  // Temporarily remove owner browser credentials; visit as a guest in the same tab.
  await asAnonymousGuest(page, async (guest) => {
    await guest.goto(guestURL!, { waitUntil: 'domcontentloaded' });
    await expect(guest.getByRole('heading', { name: `Dining in room ${room}` })).toBeVisible();
    await guest.getByRole('button', { name: `Add one ${dish}`, exact: true }).click();
    await guest.getByRole('button', { name: `Add one ${dish}`, exact: true }).click();
    const selection = guest.locator('section').filter({ has: guest.getByRole('heading', { name: 'Your selection', exact: true }) });
    await expect(selection).toContainText('₹51.00');
    await guest.getByRole('button', { name: 'Send to the kitchen', exact: true }).click();
    await expect(guest.getByRole('status').filter({ hasText: '₹51.00 added to your food-service folio' })).toBeVisible();
    await guest.reload({ waitUntil: 'domcontentloaded' });
    const folio = guest.locator('section').filter({ has: guest.getByRole('heading', { name: 'Food-service folio', exact: true }) });
    await expect(folio).toContainText('₹51.00 due');
    await expect(folio.locator('.hos-row')).toHaveCount(1);
  });

  await openPage(page, '/room-service/folios');
  const stay = page.locator('.hos-row').filter({ hasText: guestName });
  await expect(stay.getByRole('button', { name: 'Check out', exact: true })).toBeDisabled();
  await expect(stay.getByRole('button', { name: 'Record collection', exact: true })).toBeDisabled();
  await openPage(page, '/room-service/delivery');
  const order = page.locator('.hos-row').filter({ hasText: dish });
  for (const status of ['accepted', 'preparing', 'out for delivery', 'delivered']) {
    await order.getByRole('button', { name: status, exact: true }).click();
  }
  await expect(order).toHaveCount(0);
  await openPage(page, '/room-service/menu');
  await expect(page.locator('.hos-row').filter({ hasText: dish })).toContainText('1 remaining servings');
  await openPage(page, '/room-service/folios');
  await expect(stay).toContainText('₹51.00');
  await expect(stay.getByRole('button', { name: 'Check out', exact: true })).toBeDisabled();
  await stay.getByRole('button', { name: 'Record collection', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm received payment', exact: true }).click();
  await expect(stay).toContainText('Food-service due: ₹0.00');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(stay).toContainText('Food-service due: ₹0.00');
  page.once('dialog', dialog => dialog.accept());
  await stay.getByRole('button', { name: 'Check out', exact: true }).click();
  await expect(stay).toHaveCount(0);
  await asAnonymousGuest(page, async (guest) => {
    await guest.goto(guestURL!, { waitUntil: 'domcontentloaded' });
    await expect(guest.getByRole('alert')).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Send to the kitchen' })).toHaveCount(0);
  });
});
