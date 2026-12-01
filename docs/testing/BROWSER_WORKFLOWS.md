# Visible Chrome business testing

The main suite runs 39 authenticated cases, including transaction journeys with multiple steps, using installed visible Chrome and a real backend. One dedicated Chrome profile and one tab are reused across tests **and reruns**. The browser remains open after success or failure, so the current page can be inspected. No personal Chrome profile is used.

## Current local workflow

Run the native services and application in separate terminals from the repository root:

```sh
npm run services:local:start
npm run app:local:start
```

Both commands depend on the previously initialized rehearsal database and native binaries in ignored `.local-db/`. Do not run init/rehearsal commands blindly against an existing setup. See `docs/development/LOCAL_FIRST.md`.

Use `E2E_BASE_URL=http://127.0.0.1:5173` in private `.env.browser.local`, along with the dedicated test email/password and configured business/location. The safe fixture command is `npm run db:local:fixture:owner`; it refuses ownership/location mismatches and creates valid dated test subscriptions only in the local rehearsal database.

```sh
npm run test:business:walkthrough
npm run test:business -- --grep '@write fixed membership'
npm run test:business:report
```

The walkthrough command runs real Playwright assertions; it no longer treats visiting a URL as a passed workflow. Each test checks visible content, and transaction tests check calculated amounts, persistence, and allowed transitions. Failures stop the run immediately; fix the cause and rerun the relevant test in the same signed-in browser. The final runner output reports tab count and password sign-in count.

Sign-in and real local owner MFA happen in the same tab before tracing begins. The local test authenticator key is kept in ignored `.playwright/local-owner-mfa.json` with owner-only permissions. Keep it with the private test profile; deleting it does not remove the Auth factor. The helper does not bypass MFA or reset enrolled factors. The key belongs only to this local test account. Do not reuse it for another account or hosted deployment.

Room-service guest actions temporarily clear the owner's browser credentials, exercise the guest link in the same tab, and restore the owner session from memory without another password sign-in. Guest requests are checked for absence of the owner Authorization header. This verifies sequential guest/owner workflows; simultaneous multi-device behavior still requires separate acceptance testing.

The 11 signed-out route/validation checks are opt-in with `E2E_AUTH_CHECKS=1`. Run them only when the dedicated test profile is already signed out; they never log out a working owner session automatically. A normal rerun excludes these checks to preserve the current login. The report stops at the first failure and must not be described as full acceptance if cases did not run.

The test Chrome is managed through a private local debugging endpoint recorded in `.playwright/business-browser.json`. Close that dedicated Chrome window manually when finished; the next run starts a fresh dedicated window if its recorded process has exited. Keep only one tab in it. `E2E_CHROME_EXECUTABLE` can override the default `/usr/bin/google-chrome`.

The public website suite is separate: `npm run test:browser:visible`.

## Local verification after implementation review

See the [saved acceptance report and screenshot](LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md) and [tracked production backlog](../implementation/PRODUCTION_READINESS.md).

The complete authenticated suite passed **39/39 tests in 2.8 minutes** after the final console-check hardening against the local API and migrated rehearsal database. Runner evidence: **one tab, zero password sign-ins during the run, browser kept open**. This covers 29 screen checks, two read-only interactions and eight transaction journeys. The 11 signed-out checks were exercised earlier, then made opt-in to preserve the current owner session.

Review fixes include: replacing the URL-only walkthrough with actual assertions; retaining the same Chrome tab across failures/reruns; real local owner MFA; preserving fixture ownership and setting subscription expiry; loopback-only local API configuration; separating identity reads from the credential-attempt budget; preventing hosted env-file loading in the local frontend; accurate receipt/contract success text; and fixing the restaurant audit request fields and its false empty/error state. The order journey now verifies its paid transition in the audit log after reload. Final console inspection also found missing PostgREST schema CORS headers and unsafe API-failure fallbacks. The headers were added; direct product/inventory fallbacks were removed so cancelled reads and failed stock writes cannot invent successful results. Six new regression tests cover these failure paths; smoke tests now assert console health.

Additional checks passed: 28 API session/CORS/rate-limit tests, 14 browser-session/TOTP tests, four hosted-startup isolation tests, three existing form regressions, nine product/security transport tests (including six new failure-path cases), workspace TypeScript checking, test TypeScript checking and `git diff --check`. Workspace typechecking required a 768 MB heap after a 384 MB attempt exhausted memory. No hosted deployment or original-database upgrade was performed.

This is acceptance of the current suite, not every feature. Storage and Realtime remain unprovisioned. Admin/staff-role journeys, broader negative/concurrency coverage, external providers/devices and mobile acceptance remain open in the coverage matrix below. Earlier partial runs retained uniquely named test records for inspection; they were not deleted or charged through a real provider.

## Earlier hosted setup (reference only)

The connected Vercel project currently lists `https://mess-zeta-rust.vercel.app` (discovered 27 October 2026). The older deployment manifest's `mess-workspace.vercel.app` is not the current project alias. Supabase is the backend, not the browser application's URL. You can also use a locally running workspace connected to hosted Supabase.

Create `.env.browser.local` (ignored by Git):

```dotenv
E2E_BASE_URL=https://mess-zeta-rust.vercel.app
E2E_EMAIL=
E2E_PASSWORD=
E2E_BUSINESS_ID=dedicated-test-organization-uuid
E2E_BUSINESS_NAME=Your dedicated test business name
E2E_LOCATION_ID=dedicated-test-location-uuid
E2E_SLOW_MO=250
```

Use an approved, dedicated test business, its owner, an active non-closing location and active subscriptions for the products under test. Run `E2E_BASE_URL=https://mess-zeta-rust.vercel.app npm run test:business:login` first if you do not know the IDs. The login helper records the authenticated business and available locations in `.playwright/business-context.json`; use the dedicated test business details for the configuration above. Never copy Authorization headers into source files. The suite verifies business ID, name, owner and location before authenticated tests. Product access failures fail the relevant tests; they are not silently skipped. No service-role key is needed.

```sh
npm run test:business:login
npm run test:business
npm run test:business:report
```

For unattended runs, enter the dedicated test account’s login email in `E2E_EMAIL` and password in `E2E_PASSWORD` in `.env.browser.local`. Quote passwords containing `#` using dotenv quoting. This file is Git-ignored and has owner-only permissions. Do not use a `VITE_` variable for the password. The authenticated suite automatically verifies/reuses the saved session and signs in with these local credentials if it cannot restore it. Authentication runs outside test trace/video recording. MFA may still require interaction when enforced; it is not bypassed. Business ID/name are discovered from the verified owner response when omitted; a single active location is selected automatically. With multiple locations, set `E2E_LOCATION_ID` explicitly.

The login command requires only `E2E_BASE_URL` initially and opens Chrome. Sign in normally, including MFA if requested; successful login is detected automatically without terminal input. It verifies ownership (and configured business IDs when supplied), records business/location details in ignored `.playwright/business-context.json`, and writes owner session cookies/local storage to ignored `.playwright/business-owner.json`, with owner-only file permissions. The login helper and business runner both reuse the same dedicated Chrome tab. Run one command at a time. Without local credentials, repeat interactive login when the saved session can no longer be restored. With local credentials, reauthentication is automatic.

Useful selections:

```sh
npm run test:business:session
npm run test:business:list
npm run test:business -- --grep @auth
npm run test:business -- --grep @smoke
npm run test:business -- --grep @read
npm run test:business -- --grep @write
npm run test:business -- --grep 'fixed membership'
E2E_SLOW_MO=600 npm run test:business
```

`@auth` requires only `E2E_BASE_URL` and no saved login. The other groups need the verified owner session. `@smoke` is screen rendering, not transaction acceptance. Test steps appear in the HTML report. Failures preserve screenshots and traces in ignored output directories. Video is disabled for the persistent test tab so sign-in and authenticator setup are never recorded. Those artifacts may contain test identities, guest links and session/network data; keep them private.

## Coverage and limits

| Area | Executable browser coverage | Still required for complete workflow coverage |
| --- | --- | --- |
| Identity | Opt-in signed-out guards, empty-login validation, owner login, real local TOTP enrollment/verification | Signup, verification email, password recovery, MFA recovery, suspended/pending users, staff and admin roles |
| Workspace | Business identity preflight, account/location/team screen checks, missing route recovery | Location creation/closing, switching/revocation races, team invitation acceptance, role assignment |
| Mess plans/members | Create and persist fixed-fee plan, cancel/reset modal, purchase contract, locked edit/delete, renewal on same member | Invalid/overlapping terms, manager credit, uncertain-response replay, concurrent requests |
| Mess finance | Partial/full cash collection, exact remaining amounts after reload, settled receipt disabled, reconciled statement | Electronic receipt references, overpayment rejection, cancellation, fee credits, refunds and owner MFA |
| Meals | Attendance date navigation, meal planning/dish/attendance/report screens | Meal setup, cutoff snapshots, skip/attend, redemption, duplicate/late redemption, closing sessions |
| Restaurant | Dish creation/search/notes, table creation, reservation persistence, expense persistence; order/cart totals, preparation/ready/served, PDF bill, payment and paid-transition audit record | KDS ticket synchronization, variants/modifiers, discounts, tabs/POS, customer loyalty, reservation transitions |
| Inventory | Ingredient creation, received/used/waste movements, exact decimal stock persisted | Overdraw, permission denial, response-loss replay and concurrent adjustments |
| Room service | Menu/stock, room/check-in, anonymous guest visit in the same tab, order/total, delivery transitions, checkout blockers, collection, checkout/link revocation | Cancellation/stock restoration, link rotation, sold-out concurrency, provider/PMS reference integration |
| Public website | Existing `tests/browser` walkthrough and policies | Responsive physical-device acceptance |
| Admin | None in this suite yet | Admin login/MFA, directory, approval/suspension, audit and permission boundaries |
| Integrations | No email, printer, Telegram, provider or PMS action is sent by these tests | Real provider sandbox and device acceptance |

This is an expanding suite, **not complete software certification**. Static discovery/typechecking does not mean the authenticated journeys passed against a deployed backend. Keep SQL/API tests: browser interactions cannot prove RLS, atomicity or concurrency alone.

## Verification recorded 27 October 2026

The 11 `@auth` checks passed against `https://mess-zeta-rust.vercel.app` in installed, visible Chrome (18.7 seconds). TypeScript checks and test discovery passed. A subsequent owner-authorized test run configured the dedicated account, saved its session and exercised authenticated screens. The first diagnostic batch passed 10 checks and failed 3 (Settings, Team, restaurant Orders), stopping at its configured failure limit. The deployed `/api/health` and `/api/auth/me` returned HTTP 404; login still succeeds through the application’s direct Supabase profile-context fallback. The [full execution record](BROWSER_EXECUTION_2026-10-27.md) records 32 passes and 18 failures across all 50 cases, with remaining transaction steps blocked.

## Test records and repeatability

Writes create uniquely named `E2E-...` records. They record test cash receipts, expenses and food-service collections; no real payment is charged. Do not run against a client business. Tests retain contracts, bills, receipts, plans, rooms and stock ledgers for inspection because the application deliberately preserves history. They do not delete financial history or reset Supabase. New runs use new names, workers are sequential and automatic retries are disabled to avoid silently repeating a partially completed workflow. Inspect partial failures before rerunning; failed tests can leave an unpaid contract or an active stay.

## Hosted versus client-local database

The current development target is native local PostgreSQL with compatible services. When local acceptance is complete, use a separate hosted Supabase staging project for deployment acceptance. A separate project offers stronger isolation. The Supabase CLI local stack is intended for development/testing. Shipping an offline/on-premises client would require a separately engineered runtime, backup/update procedure, authentication and synchronization design; these scripts do not implement that product.

References: [Supabase environments](https://supabase.com/docs/guides/deployment/managing-environments), [local workflow](https://supabase.com/docs/guides/local-development/cli-workflows).

## Expanded acceptance command — 28 October

Build the public site, run `npm run test:public:serve` in a separate terminal, then use `npm run test:business:complete` to include public desktop/mobile checks in the same Chrome tab. The core suite also now includes meal/location and invitation workflows. The anonymous guard case saves/restores the owner session in memory; it does not call sign-out. Login-page tracing is disabled. See the [latest execution report](CURRENT_IMPLEMENTATION_TESTING_2026-10-28.md) for the final result and remaining limits; earlier counts above are historical.
