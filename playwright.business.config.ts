import { defineConfig, devices } from '@playwright/test';
import './tests/business/environment';

// Hosted account/location reads are measured separately from business correctness.
const hosted = process.env.E2E_BASE_URL?.startsWith('https://') ?? false;
const actionTimeout = hosted ? 45_000 : 20_000;

export default defineConfig({
  globalSetup: './scripts/business-browser.mjs',
  testDir: './tests/business', testMatch: '**/single-session.spec.ts',
  fullyParallel: false, workers: 1, retries: 0, maxFailures: 1, forbidOnly: !!process.env.CI,
  timeout: hosted ? 180_000 : 90_000, expect: { timeout: actionTimeout },
  outputDir: 'test-results/business',
  reporter: [['json', { outputFile: 'test-results/business-results.json' }], ['list'], ['html', { outputFolder: 'playwright-report/business', open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'], channel: 'chrome',
    baseURL: process.env.E2E_BASE_URL,
    headless: process.env.E2E_HEADLESS === '1',
    launchOptions: { slowMo: Number(process.env.E2E_SLOW_MO ?? 250) },
    viewport: { width: 1440, height: 960 }, timezoneId: 'Asia/Kolkata',
    // The shared page records traces only after login; credentials stay unrecorded.
    trace: 'off', screenshot: 'off', video: 'off',
    serviceWorkers: 'block', actionTimeout,
  },
});
