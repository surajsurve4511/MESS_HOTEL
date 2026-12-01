import { test, expect } from './fixtures';
import { environment } from './environment';
import { openPage } from './shared-tab';

test('@write team: private invitation persists and revocation removes its usable link', async ({ page, runName }) => {
  await openPage(page, '/team');
  await expect(page.getByRole('heading', { name: 'Your people & access', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: /^Location/ }).selectOption(environment().locationId);
  await page.getByRole('combobox', { name: /^Role/ }).selectOption({ label: 'staff' });
  await page.getByLabel('Staff name').fill(runName);
  await page.getByLabel('Invited email').fill(`${runName.toLowerCase()}@example.invalid`);
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Invitation created.' })).toContainText('No invitation email was sent.');
  await expect(page.locator('a.hos-stay-link')).toBeVisible();
  const row = page.locator('.hos-row').filter({ has: page.getByText(runName, { exact: true }) });
  await expect(row).toContainText('pending');
  await page.reload();
  await expect(row).toContainText('pending');
  await expect(page.locator('a.hos-stay-link')).toHaveCount(0);
  page.once('dialog', dialog => dialog.accept());
  await row.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect(row).toContainText('revoked');
  await page.reload();
  await expect(row).toContainText('revoked');
  await expect(row.getByRole('button', { name: 'Revoke', exact: true })).toHaveCount(0);
});

test('@write team: invitation rejects a different confirmed identity before and after revocation', async ({ page, runName }) => {
  await openPage(page, '/team');
  await page.getByRole('combobox', { name: /^Location/ }).selectOption(environment().locationId);
  await page.getByRole('combobox', { name: /^Role/ }).selectOption({ label: 'staff' });
  await page.getByLabel('Staff name').fill(runName);
  await page.getByLabel('Invited email').fill(`${runName.toLowerCase()}@example.invalid`);
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  const link = page.locator('a.hos-stay-link');
  await expect(link).toBeVisible();
  const invitation = new URL((await link.getAttribute('href'))!).hash.slice(1);
  const apiOrigin = environment().baseURL === 'http://127.0.0.1:5173' ? 'http://127.0.0.1:3001' : environment().baseURL;
  // Exercise the real server with the already verified owner, whose email differs.
  // No account switch, logout, synthetic response, or invitation token output.
  const attempt = () => page.evaluate(async ({ token, apiOrigin }) => {
    const response = await fetch(`${apiOrigin}/api/team-invitations/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('messmaster-token')}` },
      body: JSON.stringify({ token }),
    });
    return { status: response.status, body: await response.json() };
  }, { token: invitation, apiOrigin });
  const mismatch = await attempt();
  expect(mismatch.status).toBe(409);
  expect(mismatch.body.error).toContain('confirmed email');
  const row = page.locator('.hos-row').filter({ has: page.getByText(runName, { exact: true }) });
  await page.reload();
  await expect(row).toContainText('pending');
  page.once('dialog', dialog => dialog.accept());
  await row.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect(row).toContainText('revoked');
  const revoked = await attempt();
  expect(revoked.status).toBe(409);
  // Identity is checked before invitation state; this does not certify recipient revocation.
  expect(revoked.body.error).toContain('confirmed email');
  await page.reload();
  await expect(row).toContainText('revoked');
});
