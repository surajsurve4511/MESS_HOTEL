# Deployed Chrome execution — 27 October 2026

Target: `https://mess-zeta-rust.vercel.app`, backed by the deployed Supabase service. The owner explicitly designated the supplied account as a test account. Its verified business and selected location are pinned in ignored local configuration. Credentials, account identifiers and session tokens are not included in this record.

## Authentication

Automatic sign-in works with `E2E_EMAIL` and `E2E_PASSWORD` in `.env.browser.local`. The login helper first tries the saved session and signs in again when it cannot restore it. Authenticated test workers reuse that session; no repeated manual credential entry was needed during the full run. Enforced MFA can still require interaction.

Two test-harness problems were corrected:

- The deployed `/api/auth/me` returns 404, but the application can authenticate and load account context from the direct Supabase `get_my_profile_context` RPC. The helper and browser fixture now recognize that successful response and still verify owner/business/location.
- The application's hard navigation after sign-in can invalidate the login document's response body. The helper rechecks account context on the settled workspace when necessary.

Credentials stay in a Git-ignored, mode-0600 local file. Session state is also ignored and mode 0600. Login occurs in a context without trace/video recording. Repository publication checks passed; TypeScript and isolated session-helper checks passed.

## Full-suite result

Command: `npm run test:business`.

Installed Google Chrome, visible window, one worker, no automatic retries, all 50 cases attempted. Duration: 10.8 minutes.

| Group | Passed | Failed |
| --- | ---: | ---: |
| Signed-out authentication checks | 11 | 0 |
| Authenticated screen/read interactions | 21 | 10 |
| Transaction journeys | 0 | 8 |
| **Total for this run** | **32** | **18** |

The full HTML report is retained at `playwright-report/business/index.html`. Failure screenshots, traces and error contexts are in `test-results/business/`. Use `npm run test:business:report` to inspect them locally. These artifacts contain authenticated application data and must remain private.

A screen pass means the expected screen rendered; it is not evidence that the corresponding transactions, ledger, permissions or integrations work.

## Focused inventory rerun

After correcting the select locator, `npm run test:business -- inventory.spec.ts --reporter=list --output=test-results/business-inventory-recheck` passed (1/1, 20.2 seconds overall). The real backend retained a new ingredient and exact balances after each reload: received 10 kg, used 2.125 kg, wasted 0.875 kg, final stock 7 kg. This resolves one failure from the original run; 17 failures remain unresolved. The full suite was not rerun after that correction, so its original 32/18 report remains unchanged.

## Findings

1. Public probes to `/api/health` and `/api/auth/me` returned HTTP 404. Browser traces independently show 404s for multiple application API routes. This establishes a deployed API availability/routing blocker; it does not establish a Supabase outage or a credential problem.
2. Settings displays an HTTP 404 alert for `/api/v1/identity/business-setup`. Team fails while requesting `/api/team/security-status`.
3. Restaurant Orders and Kitchen Display fail their expected-screen checks. All six room-service screens fail; `/api/room-service` returns 404.
4. Fixed plan creation fails at `/api/subscribers/plans`; the membership journey cannot proceed to contract purchase, collections or renewal.
5. Restaurant reservation, expense, table and dish creation issue POST requests that return 404. The order lifecycle journey stops at its dish-creation prerequisite, before it creates an order. No later bill/payment assertion is reported as passed.
6. Inventory ingredient creation can succeed through the app's direct Supabase fallback despite its API endpoint returning 404. The first inventory test then hit a test-selector defect: `getByLabel(..., exact: true)` did not resolve the ingredient select. The test now uses its accessible combobox role/name. A separate focused rerun preserves the original full-suite report.

The tests retain uniquely named E2E records. Test ingredients were created; the focused rerun also recorded three stock movements. Financial/stock history was not deleted or reset, and the production deployment/configuration was not changed as part of this run.

## Remaining work

Restore the deployed application's API routes and verify `/api/health`, then rerun transaction journeys against the same dedicated test business. Review the coverage matrix in [browser workflows](BROWSER_WORKFLOWS.md): the 50-case suite is not complete software/permission/provider certification. Failed prerequisites leave subsequent steps unexecuted even though all test cases were attempted.
