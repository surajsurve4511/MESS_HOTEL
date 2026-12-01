# FIXED-PILOT local browser acceptance

Execution date: 2026-10-18. Scope: public marketing-site browser acceptance only. No production Supabase, API, provider, customer account or monetary transaction is used. Deployment settings are documented in [the manifest](../operations/FIXED_PILOT_DEPLOYMENT_MANIFEST.md).

## Scenario inventory and release-gate mapping

`tests/browser/public-journeys.spec.ts` defines six scenarios, parameterized across desktop Chromium (1280 × 720) and mobile Chromium (360 × 800, touch emulation), for **12 executions**. The existing `docs/testing/fixed-pilot.evidence.json` count of 12 refers to focused API unit tests, not twelve authenticated browser workflows. `docs/implementation/RELEASE_GATES.md` supplies broader manual and paid-release gates, not a separate twelve-case browser specification.

| Public scenario | Desktop | Mobile | Related release evidence |
| --- | --- | --- | --- |
| Demo product/chapter navigation and keyboard tabs | PASS | PASS | Demonstration controls/keyboard and Gate 4 |
| Privacy policy and operator contact | PASS | PASS | Public policy presentation; qualified review remains separate |
| Terms and operator contact | PASS | PASS | Public policy presentation; qualified review remains separate |
| Refund policy and operator contact | PASS | PASS | Public policy presentation; qualified review remains separate |
| Cookie policy and operator contact | PASS | PASS | Public policy presentation; qualified review remains separate |
| Contact mail link without false delivery success | PASS | PASS | Demonstration contact truthfulness |

## Final result

**PASS: 12/12 executions**, no retries, skips, failures or flaky cases. Final run started `2026-10-18T04:56:45.370Z` and completed in 50.0 seconds. Desktop 1280 × 720 and mobile 360 × 800 diagnostics each reported zero page/console/hydration/HTTP errors and zero unexpected external requests. The Google Fonts stylesheet mock was used as declared. The final rerun uses the requested `survecompany@gmail.com` public contact address. No remaining selector mismatch was observed after the fix.

Machine-readable retained evidence: [fixed-pilot-browser.evidence.json](fixed-pilot-browser.evidence.json), including per-case viewports, status, diagnostics, durations and source fingerprints. The source HEAD is `1fa881a997487b9ece7bf9337e9c8d44b7b521e4`; the tested files include uncommitted working-tree changes and are not a pinned release commit.

Local build verification also passed for Workspace, Admin and the marketing static export. Workspace/Admin builds used `http://127.0.0.1:54321` plus a non-credential placeholder public key and made no backend calls. Their existing bundle-size warnings remain. Marketing production export used `NEXT_PUBLIC_APP_URL=https://mess-workspace.vercel.app` and telemetry disabled. The rebuilt static exports for contact and all four policy pages contain `mailto:survecompany@gmail.com` and no previous support address. Its earlier localhost production build was correctly rejected by URL validation; no validation was weakened. Turbopack needed a permitted local process/port binding outside the sandbox. Public-site unit checks passed 17/17 with `node scripts/website-demo.test.mjs`.

These build checks do not mean Playwright ran against the production exports: the browser suite uses the configured local development server.

## Harness corrections

- Corrected mobile width from the Pixel 7 default to the required 360px.
- Explicit headless mode, one worker, fresh local Next server, no server reuse, telemetry disabled.
- Added automatic browser diagnostics: uncaught page exceptions, console errors, hydration errors surfaced by the console, HTTP errors and unexpected external requests fail acceptance.
- External Google Fonts stylesheet is fulfilled locally with empty CSS, using system font fallback. This is a declared presentation mock; actual hosted font delivery is not verified. No Supabase/API/payment mocks are needed for these public pages.
- Browser requests are restricted to `http://127.0.0.1:3100`, except the locally fulfilled font stylesheet; unexpected external requests are aborted. Service workers are disabled so routing cannot be bypassed by a cached worker.
- Scoped the demo Next selector to its tabpanel and exact `Next chapter` name; the broad `/next/i` also matched the mobile Next.js developer-tools button.
- JSON and HTML results are generated alongside failure traces and per-case browser diagnostics.

## Execution and initial failures

1. Sandbox run could not start the local web server. Retried with permission outside the sandbox.
2. First server-enabled run discovered a missing Playwright browser executable: pinned Playwright 1.64.1 expects Chromium/headless-shell revision 1248; cached older revisions do not satisfy it. All twelve initial failures occurred at launch, before page assertions.
3. Installed the matching browser into `/tmp/fixed-pilot-playwright`. The sandbox download first failed with DNS `EAI_AGAIN`; an approved download outside the sandbox succeeded.

4. The first executable browser run passed 11/12 cases. Mobile demo navigation failed because `/next/i` matched both `Next chapter` and `Open Next.js Dev Tools`. Corrected the selector without changing application code.

Reproduce after installing dependencies:

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/fixed-pilot-playwright node node_modules/playwright/cli.js install chromium
PLAYWRIGHT_BROWSERS_PATH=/tmp/fixed-pilot-playwright npm run test:browser
```

The default browser cache also works if the matching revision is installed there. Generated artifacts: `playwright-report/index.html`, `test-results/browser-results.json`, and failure `trace.zip` files under `test-results/`. These are gitignored; review locally and retain privately for the release artifact.

## Scope limits

No authenticated Workspace/Admin login, MFA, confirmation/recovery emails, meal-session UI, QR/device flow, provider checkout/webhook, deployed CORS/redirect, backup restore or production release signoff is exercised by this six-scenario public suite. Those gates remain unverified by this browser run. A passing suite cannot certify them. No new browser login defect can be inferred from a suite that never loads login.
