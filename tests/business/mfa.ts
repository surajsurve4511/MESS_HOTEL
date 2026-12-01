import { openPage } from './shared-tab';
import { expect, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { environment } from './environment';
import { totp } from '../../scripts/browser-totp.mjs';

/** Real UI enrollment/challenge against native Auth, outside trace recording. */
export async function verifyLocalOwnerMfa(page: Page) {
  const env = environment();
  if (env.baseURL !== 'http://127.0.0.1:5173') {
    // Check before tracing or business actions; hosted setup stays account-owned.
    const verified = await page.evaluate(async () => {
      const token = localStorage.getItem('messmaster-token');
      if (!token) return false;
      const result = await fetch('/api/team/security-status', {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
      });
      return result.ok;
    });
    if (!verified) throw new Error('Hosted owner verification required: complete authenticator setup/verification in the existing Chrome tab, then rerun. No business actions have started.');
    return;
  }
  await openPage(page, '/team');
  const ready = page.getByRole('heading', { name: 'Your people & access', exact: true });
  const enroll = page.getByRole('button', { name: 'Set up authenticator', exact: true });
  const input = page.getByLabel('Authenticator code', { exact: true });
  await expect(ready.or(enroll).or(input)).toBeVisible();
  if (await ready.isVisible()) {
    const remaining = await page.evaluate(async () => {
      const response = await fetch('http://127.0.0.1:3001/api/team/security-status', {
        headers: { Authorization: `Bearer ${localStorage.getItem('messmaster-token')}` },
      });
      if (!response.ok) return 0;
      const status = await response.json();
      return Math.max(0, Date.parse(status.expiresAt) - Date.now());
    });
    if (remaining > 240_000) return;
    // Let the real gate expire and verify through its UI; never extend or forge MFA.
    console.log(`Owner MFA: waiting ${Math.ceil(remaining / 1000)}s for a fresh journey window.`);
    const until = Date.now() + remaining + 1000;
    while (Date.now() < until) await new Promise(resolve => setTimeout(resolve, Math.min(30_000, until - Date.now())));
    await openPage(page, '/team');
    await expect(input.or(enroll)).toBeVisible();
  }
  const path = '.playwright/local-owner-mfa.json';
  let saved: { baseURL: string; businessId: string; secret: string } | undefined;
  try { saved = JSON.parse(await readFile(path, 'utf8')); } catch { /* Not enrolled yet. */ }
  if (await enroll.isVisible()) {
    await enroll.click();
    await expect(input).toBeVisible();
    const secret = await page.locator('.hos-account code').textContent();
    if (!secret?.trim()) throw new Error('Local Auth did not provide an enrollment key.');
    saved = { baseURL: env.baseURL, businessId: env.businessId, secret: secret.trim() };
    await mkdir('.playwright', { recursive: true, mode: 0o700 });
    await writeFile(path, JSON.stringify(saved), { mode: 0o600 });
    await chmod(path, 0o600);
  }
  if (!saved || saved.baseURL !== env.baseURL || saved.businessId !== env.businessId)
    throw new Error('The local test account has an authenticator but its private local key is unavailable. Preserve the existing factor.');
  // Avoid generating a code just before the time window changes.
  if (Date.now() % 30_000 > 26_000) await new Promise(resolve => setTimeout(resolve, 31_000 - Date.now() % 30_000));
  try {
    await input.fill(totp(saved.secret));
    await page.getByRole('button', { name: 'Verify and continue', exact: true }).click();
    await expect(ready).toBeVisible();
  } catch { throw new Error('Local owner MFA verification failed; inspect Auth health and the on-screen security message.'); }
}
