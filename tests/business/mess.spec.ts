import { openPage } from './shared-tab';
import { test, expect } from './fixtures';

function dateAfter(days: number) {
  const india = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const date = new Date(`${india}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test('@write fixed membership: plan, purchase, partial/full collection, statement and renewal', async ({ page, runName }) => {
  test.setTimeout(360_000);
  const planName = `${runName} Plan`;
  const memberName = `${runName} Member`;
  await test.step('Create a fixed-fee template and verify persistence', async () => {
    await openPage(page, '/mess/plans');
    await page.getByRole('button', { name: 'New Plan', exact: true }).click();
    await page.getByPlaceholder('e.g., Full Day, Lunch Only').fill(planName);
    await page.getByPlaceholder('3000', { exact: true }).fill('100');
    await page.getByRole('button', { name: 'Create Plan', exact: true }).click();
    await expect(page.getByRole('heading', { name: planName, exact: true })).toBeVisible();
    await page.reload();
    const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: planName, exact: true }) });
    await expect(card).toContainText('₹100');
    await expect(card.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
  });
  await test.step('Purchase a dated contract; unpaid service stays locked', async () => {
    await openPage(page, '/mess/members');
    await page.getByRole('button', { name: 'Add Member', exact: true }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel('Member name', { exact: true }).fill(memberName);
    await modal.getByLabel('Fixed-fee template').selectOption({ label: `${planName} — ₹100.00` });
    await modal.getByLabel('First service date').fill(dateAfter(0));
    await modal.getByLabel('Last service date').fill(dateAfter(6));
    await modal.getByLabel(/I confirm the full fixed fee/).check();
    await modal.getByRole('button', { name: 'Create contract and bill' }).click();
    await expect(modal.getByRole('status')).toContainText('Contract and bill created');
    await expect(modal.getByRole('button', { name: 'Contract recorded', exact: true })).toBeDisabled();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByPlaceholder('Search members...').fill(memberName);
    const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: memberName, exact: true }) });
    await card.getByText('Purchased contracts (1)', { exact: true }).click();
    await expect(card).toContainText('Awaiting full collection; no access for this period.');
    await expect(card.getByRole('button', { name: 'Edit', exact: true })).toBeDisabled();
    await expect(card.getByRole('button', { name: 'Remove', exact: true })).toBeDisabled();
  });
  await test.step('Collect ₹40 then ₹60; verify exact remaining balance after reload', async () => {
    await openPage(page, '/mess/dues');
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: memberName, exact: true }) });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: 'Record / review receipt' }).click();
    const rejected = page.getByRole('dialog');
    await rejected.getByLabel('Amount received').fill('101');
    await rejected.getByRole('button', { name: 'Confirm received collection' }).click();
    await expect(rejected.getByRole('alert')).toContainText('Amount exceeds the remaining invoice balance');
    await expect(rejected.getByLabel('Amount received')).toBeEnabled();
    await rejected.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await expect(row.getByRole('cell', { name: '₹100.00', exact: true })).toBeVisible();
    for (const [amount, remaining] of [['40', '60.00'], ['60', '0.00']]) {
      await row.getByRole('button', { name: 'Record / review receipt' }).click();
      const modal = page.getByRole('dialog');
      await modal.getByLabel('Amount received').fill(amount);
      if (amount === '40') {
        await modal.getByRole('combobox', { name: /^Method/ }).selectOption('upi');
        await modal.getByRole('button', { name: 'Confirm received collection' }).click();
        expect(await modal.getByLabel('Payment reference').evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
        await modal.getByLabel('Payment reference').fill(`${runName}-UPI`);
      }
      if (amount === '40') {
        // Commit on the real backend, then lose only the reply; the UI must replay the same key.
        await page.route('**/api/billing/pay', async route => {
          const committed = await route.fetch();
          expect(committed.status()).toBe(200);
          await route.abort('failed');
        }, { times: 1 });
      }
      await modal.getByRole('button', { name: 'Confirm received collection' }).click();
      if (amount === '40') {
        await expect(modal.getByRole('alert')).toBeVisible();
        await expect(modal.getByLabel('Amount received')).toBeDisabled();
        await modal.getByRole('button', { name: 'Retry saved request', exact: true }).click();
        await expect(modal.getByRole('status')).toContainText('verified retry');
      }
      await expect(modal.getByRole('status')).toContainText(`Remaining at receipt: ₹${remaining}`);
      await expect(modal.getByRole('button', { name: 'Receipt recorded', exact: true })).toBeDisabled();
      await expect(modal).not.toContainText('Retry saved request');
      await expect(modal).not.toContainText('Remaining: ₹100.00');
      await modal.getByRole('button', { name: 'Close', exact: true }).click();
      await page.reload();
      await expect(row.getByRole('cell', { name: `₹${remaining}`, exact: true })).toBeVisible();
    }
    await row.getByRole('button', { name: 'Record / review receipt' }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Confirm received collection' })).toBeDisabled();
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  });
  await test.step('Cancellation preserves the bill; a fee credit creates an exact refund liability', async () => {
    await openPage(page, '/mess/members');
    await page.getByPlaceholder('Search members...').fill(memberName);
    const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: memberName, exact: true }) });
    await card.getByText('Purchased contracts (1)', { exact: true }).click();
    await card.getByRole('button', { name: 'Cancel service', exact: true }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel('Cancellation reason').fill('Synthetic acceptance: stop service today');
    await modal.getByLabel(/I confirm the service cancellation/).check();
    await modal.getByRole('button', { name: 'Confirm service cancellation' }).click();
    await expect(modal.getByRole('status')).toContainText('The bill and receipts are unchanged. No money was refunded.');
    await expect(modal.getByRole('button', { name: 'Cancellation recorded', exact: true })).toBeDisabled();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await openPage(page, '/mess/dues');
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: memberName, exact: true }) });
    await row.getByRole('button', { name: 'Credit note / review' }).click();
    await modal.getByLabel('Fee reduction (₹)', { exact: true }).fill('40');
    await expect(modal).toContainText('charge ₹60.00 · remaining due ₹0.00 · owed back ₹40.00');
    await modal.getByLabel("Owner's adjustment reason").fill('Synthetic acceptance: agreed unused service credit');
    await modal.getByLabel(/I approve this fee reduction/).check();
    await modal.getByRole('button', { name: 'Issue credit note', exact: true }).click();
    await expect(modal.getByRole('status')).toContainText('Owed back: ₹40.00. No money was returned.');
    await expect(modal.getByRole('button', { name: 'Credit note recorded', exact: true })).toBeDisabled();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await expect(row).toContainText('Money owed back');
  });
  await test.step('Manual refund request, reservation, attempt and return reconcile after reload', async () => {
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: memberName, exact: true }) });
    await row.getByRole('button', { name: 'Refund review' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toContainText('Owed ₹40.00 · Reserved ₹0.00 · Available ₹40.00');
    // Requests do not reserve funds; rejection/withdrawal/failure must leave liability intact.
    for (const ending of ['rejected', 'withdrawn', 'failed_reconciled']) {
      await modal.getByLabel('Requested amount').fill('10');
      await modal.getByLabel('Reason', { exact: true }).fill(`Synthetic acceptance: ${ending} branch`);
      await modal.getByRole('button', { name: 'Submit review request' }).click();
      await expect(modal.getByRole('status')).toContainText('Recorded requested at version 1');
      if (ending === 'rejected') {
        await modal.getByRole('button', { name: 'Reject request', exact: true }).click();
      } else {
        await modal.getByRole('button', { name: 'Approve and reserve', exact: true }).click();
        await modal.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: reserve ten rupees');
        await modal.getByRole('button', { name: 'Record owner decision' }).click();
        await expect(modal).toContainText('Reserved ₹10.00 · Available ₹30.00');
        if (ending === 'withdrawn') {
          await modal.getByRole('button', { name: 'Withdraw before attempt', exact: true }).click();
        } else {
          await modal.getByRole('button', { name: 'Record manual attempt', exact: true }).click();
          await modal.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: failed manual attempt');
          await modal.getByLabel('Evidence / reconciliation explanation').fill('Synthetic fixture: attempt recorded before reconciliation');
          await modal.getByRole('button', { name: 'Record owner decision' }).click();
          await expect(modal.getByRole('status')).toContainText('Recorded dispatched at version 3');
          await modal.getByRole('button', { name: 'Reconcile not returned', exact: true }).click();
        }
      }
      await modal.getByLabel('Reason', { exact: true }).fill(`Synthetic acceptance: ${ending} decision`);
      if (ending !== 'rejected') await modal.getByLabel('Evidence / reconciliation explanation').fill('Synthetic fixture: confirmed no funds were returned');
      await modal.getByRole('button', { name: 'Record owner decision' }).click();
      await expect(modal.getByRole('status')).toContainText(`Recorded ${ending}`);
      await expect(modal).toContainText('Returned — staff recorded ₹0.00 · Owed ₹40.00 · Reserved ₹0.00 · Available ₹40.00');
    }
    await modal.getByLabel('Requested amount').fill('40');
    await modal.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: return agreed fee credit');
    await modal.getByRole('button', { name: 'Submit review request' }).click();
    await expect(modal.getByRole('status')).toContainText('Recorded requested at version 1');
    await expect(modal).toContainText('Reserved ₹0.00 · Available ₹40.00');
    await modal.getByRole('button', { name: 'Approve and reserve' }).click();
    await modal.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: owner approved refund');
    await modal.getByRole('button', { name: 'Record owner decision' }).click();
    await expect(modal.getByRole('status')).toContainText('Recorded approved at version 2');
    await expect(modal).toContainText('Reserved ₹40.00 · Available ₹0.00');
    await modal.getByRole('button', { name: 'Record manual attempt' }).click();
    await modal.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: manual cash attempt');
    await modal.getByLabel('Evidence / reconciliation explanation').fill('Synthetic local fixture only: manual return attempt');
    await modal.getByLabel('Return tender').selectOption('cash');
    await modal.getByRole('button', { name: 'Record owner decision' }).click();
    await expect(modal.getByRole('status')).toContainText('Recorded dispatched at version 3');
    await modal.getByRole('button', { name: 'Record actual returned money' }).click();
    await modal.getByLabel('Reason', { exact: true }).fill('Synthetic acceptance: completed cash return');
    await modal.getByLabel('Evidence / reconciliation explanation').fill('Synthetic local fixture only: recipient acknowledgment');
    await modal.getByLabel('Return tender').selectOption('cash');
    await modal.getByLabel('Cash/different-tender exception reason').fill('Synthetic acceptance: original receipt was cash');
    const localNow = await page.evaluate(() => {
      const now = new Date();
      return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
    });
    await modal.getByLabel('Actual return time').fill(localNow);
    await modal.getByLabel(/I verified the recipient/).check();
    await modal.getByRole('button', { name: 'Record owner decision' }).click();
    await expect(modal.getByRole('status')).toContainText('Recorded returned at version 4');
    await expect(modal).toContainText('Returned — staff recorded ₹40.00 · Owed ₹0.00 · Reserved ₹0.00 · Available ₹0.00');
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await row.getByText('Bill and adjustments', { exact: true }).click();
    await expect(row).toContainText('Returned — staff recorded: ₹40.00');
    await expect(row).toContainText('Owed back to member ₹0.00');
    await expect(row).not.toContainText('no refund recorded');
    await row.getByRole('button', { name: 'Refund review' }).click();
    await expect(modal).toContainText('Returned — staff recorded ₹40.00 · Owed ₹0.00');
    await expect(modal).toContainText('4 refund cases');
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
  });
  await test.step('Statement reconciles receipts; renewal preserves member identity', async () => {
    await openPage(page, '/mess/members');
    await page.getByPlaceholder('Search members...').fill(memberName);
    const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: memberName, exact: true }) });
    await card.getByRole('button', { name: 'Member statement' }).click();
    await expect(card).toContainText('Collected ₹100.00');
    await expect(card).toContainText(`${runName}-UPI`);
    await expect(card).toContainText('Due ₹0.00');
    await expect(card).toContainText('Fee credits ₹40.00');
    await expect(card).toContainText('Member credit ₹0.00 · Returned ₹40.00');
    await card.getByRole('button', { name: 'Renew membership' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal.getByLabel('First service date')).toHaveValue(dateAfter(7));
    await modal.getByLabel('Fixed-fee template').selectOption({ label: `${planName} — ₹100.00` });
    await modal.getByLabel('Last service date').fill(dateAfter(13));
    await modal.getByLabel(/I confirm the full fixed fee/).check();
    await modal.getByRole('button', { name: 'Confirm renewal and bill' }).click();
    await expect(modal.getByRole('status')).toContainText('Contract and bill created');
    await expect(modal.getByRole('button', { name: 'Contract recorded', exact: true })).toBeDisabled();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await page.getByPlaceholder('Search members...').fill(memberName);
    await expect(card).toHaveCount(1);
    await expect(card.getByText('Purchased contracts (2)', { exact: true })).toBeVisible();
  });
});
