/** Browser behavior with public synthetic examples; no business/provider acceptance claim. */
import { expect, test } from './fixtures';

test('sample walkthrough changes products and chapters with keyboard support', async ({ page }) => {
  await page.goto('/demo');
  const mess = page.getByRole('tab', { name: /MessMaster/ });
  await expect(mess).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tabpanel').getByRole('button', { name: 'Next chapter', exact: true }).click();
  await expect(page.getByRole('tabpanel').getByRole('status')).toContainText('2 /');
  await page.getByRole('tab', { name: /DineMaster/ }).click();
  await expect(page.getByRole('tabpanel').getByRole('status')).toContainText('1 /');
  await page.getByRole('tab', { name: /DineMaster/ }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: /StayServe/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toContainText('StayServe');
});
for (const [route, title] of [['privacy', 'Privacy Policy'], ['terms', 'Terms of Service'], ['refund', 'Refund Policy'], ['cookies', 'Cookie Policy']]) {
  test(`${route} contains real policy text and supplied operator details`, async ({ page }) => {
    await page.goto(`/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.locator('article')).toContainText('SURVE COMPANY');
    await expect(page.locator('article')).toContainText('Shivaji Nagar, Pune');
    await expect(page.getByRole('heading', { name: 'Contact and complaints' })).toBeVisible();
    await expect(page.locator('article a[href="mailto:survecompany@gmail.com"]')).toBeVisible();
  });
}
test('enquiries expose a real contact channel without pretending a message was delivered', async ({ page }) => {
  await page.goto('/contact');
  await expect(page.locator('main a[href^="mailto:"]').first()).toBeVisible();
  await expect(page.getByText('Message sent', { exact: true })).toHaveCount(0);
});
