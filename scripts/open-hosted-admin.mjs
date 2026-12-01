/** Open the operator console in the retained test tab. Credentials stay private. Codex, 2026-11-01. */
import { chromium, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { ensureBusinessBrowser } from './business-browser.mjs';
const settings = parse(readFileSync('.env.browser.hosted.local'));
const { endpoint } = await ensureBusinessBrowser();
const browser = await chromium.connectOverCDP(endpoint, { slowMo: 750 });
let stage = 'connect';
try {
  const context = browser.contexts()[0];
  expect(context.pages()).toHaveLength(1);
  const page = context.pages()[0];
  stage = 'open admin';
  if (page.url() !== new URL('/admin/login', settings.E2E_BASE_URL).href) await page.goto(new URL('/admin/', settings.E2E_BASE_URL).href, { waitUntil: 'commit', timeout: 45000 });
  stage = 'route readiness';
  await page.waitForURL(url => ['/admin/login', '/admin/dashboard'].includes(url.pathname), { timeout: 45000 });
  if (new URL(page.url()).pathname === '/admin/login') {
    stage = 'credential entry';
    try {
      await page.getByLabel('Email', { exact: true }).fill(settings.E2E_EMAIL);
      await page.getByLabel('Password', { exact: true }).fill(settings.E2E_PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    } catch { throw Error('Operator login could not complete. Private values suppressed.'); }
  }
  stage = 'signed-in route';
  await expect(page).toHaveURL(/\/admin\/dashboard$/, { timeout: 45000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 45000 });
  console.log(JSON.stringify({ path: new URL(page.url()).pathname, headings: await page.getByRole('heading', { level: 1 }).allTextContents(), tabs: context.pages().length }));
} catch (error) { console.error(`Admin console verification failed during ${stage}: ${error.name}. Inspect the retained tab.`); process.exitCode = 1; }
finally { await browser.close(); }
