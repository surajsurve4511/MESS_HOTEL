import { chromium } from '@playwright/test';
import './environment.ts';
import { ensureBusinessBrowser } from '../../scripts/business-browser.mjs';
import { prepareOwnerPage } from './session.ts';

const { endpoint } = await ensureBusinessBrowser();
const browser = await chromium.connectOverCDP(endpoint, { slowMo: Number(process.env.E2E_SLOW_MO ?? 250) });
try {
  const pages = browser.contexts()[0].pages();
  if (pages.length !== 1) throw new Error('Keep exactly one tab in the dedicated test Chrome window.');
  await prepareOwnerPage(pages[0], true, true);
  console.log('Verified owner session saved; the same Chrome tab remains open for testing.');
} finally { await browser.close(); } // Disconnect; preserve the dedicated browser/session.
