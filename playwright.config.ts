/** Synthetic browser journeys for CI; no production or provider credentials. Codex, 2026-10-16. */
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1,
  forbidOnly: !!process.env.CI, retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/browser-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure', screenshot: 'only-on-failure', headless: true, channel: process.env.PLAYWRIGHT_CHANNEL === 'chrome' ? 'chrome' : undefined, launchOptions: { slowMo: Number(process.env.E2E_SLOW_MO ?? 0) }, serviceWorkers: 'block' },
  projects: [{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } } }],
  webServer: {
    command: 'npm run dev --workspace @hospitalityos/website -- --hostname 127.0.0.1 --port 3100',
    url: 'http://127.0.0.1:3100', reuseExistingServer: false, timeout: 120_000,
    env: { NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_APP_URL: 'http://localhost:5173', NEXT_PUBLIC_SUPPORT_EMAIL: 'survecompany@gmail.com' },
  },
});
