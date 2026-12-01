# Verification workflow

Latest: [29 October final pilot report](PILOT_STOPPING_POINT_2026-10-29.md) — **23/23 passed; agreed local testing stopping point reached.** Earlier evidence below remains historical.

Latest local evidence: [27 October acceptance report](LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md) — **39/39 authenticated tests passed, one persistent tab, zero password sign-ins during the final run**. See [remaining workflows and production gates](../implementation/PRODUCTION_READINESS.md). **Not production-certified.**

Visible Chrome testing is now explicitly authorized by the owner (27 October 2026). See [business browser workflows](BROWSER_WORKFLOWS.md) for the real-backend runner, session setup, executable coverage and remaining gaps. Historical no-browser preferences below describe earlier verification sessions.

For the release summary and the limits of each evidence type, read [current release status](../implementation/CURRENT_STATUS.md). Mock unit checks, native SQL harnesses, hosted catalogue verification and real device/provider journeys provide different evidence; none substitutes for the others.

Prepared by Codex, 2 October 2026.

For a single sequential source-readiness pass, run `npm run check:demo`. It combines the checks below with bounded-memory typechecks for workspace, admin and website. It does not run full builds, launch browsers, connect to Supabase or certify paid readiness. Website tests render in Node memory; release-policy tests use only mocked provider/database modules. Manual instructions and open gates are in the [client demo guide](../operations/CLIENT_DEMO_AND_RELEASE.md).

Run low-resource isolated checks from the repository root:

```sh
npm run check:structure
npm run docs:check
npm run test:unit
```

The API unit command is an explicit list of mock/pure suites and uses one worker. Older broad integration/load/seed suites remain retained for historical development but are not wired into the root unit command. Do not point them at the shared Supabase project.

The root command also runs pure Node preference/persistence tests and a single-worker workspace suite. Workspace rendered-state tests run in Node memory, not a browser: they never launch a window, control the cursor or access Supabase. See [location manual acceptance](../operations/LOCATION_FOUNDATION.md#manual-checks-on-your-device).

Dashboard regression tests cover the API's `timelineTrend` array, empty and populated locations, slow/error states, malformed response rejection and cancellation. For manual acceptance, open Dashboard for a new location and one with attendance: both must remain visible after loading, with the seven-day trend or its empty-state message. During an API/network failure, expect a visible Retry state, not a blank screen or a false no-location message. The fix does not address the separate slow analytics queries shown in server logs.

`npm run docs:build` generates the selected developer handbook without running the application. The normal application build is a separate, resource-intensive operation; agree its timing before running it on Suraj's laptop. Browser/cursor control remains disallowed unless he explicitly changes that preference.

Manual acceptance follows [SRS section 14](../requirements/HOSPITALITYOS_SRS.md#14-acceptance-scenarios-and-release-gates). Record environment/version, synthetic fixture scope, expected/actual behaviour and unresolved limits. Real email, provider/webhook and device/printing journeys need real acceptance evidence. Do not report mocked checks as live-system verification.

For signup rollback/concurrency and SQL checklist behaviour, `npm run test:foundation-db` is a separate native PostgreSQL test with TCP disabled and a small isolated temporary cluster. It never uses Supabase configuration and cleans up only its own fixtures. See [transactional verification](../operations/TRANSACTIONAL_ONBOARDING.md#verification-and-manual-acceptance). Native socket permission may require approval in restricted execution environments; it never opens a browser.

That check now also covers closing guards and both concurrent order/closing serializations. See [closing limits and manual acceptance](../operations/LOCATION_CLOSING.md). Use a dedicated test location; reopening and archival are not available yet.

It additionally applies migration 024 to the isolated fixture schema and exercises identical-key and competing-payment concurrency, exact partial balances, receipt immutability, branch denial and collection during closing. Supabase rehearsal/verification is a separate, explicitly targeted rollback operation, not part of the unit command. See [member collection acceptance and retry limits](../operations/MEMBER_COLLECTIONS.md).

Migration 025 tests add frozen contract terms, template changes, exact fixed billing, unpaid/partial denial, full-payment activation, explicit manager credit, direct-write guards and legacy preservation. Two native sessions also verify one purchase per retry key and race-safe settlement/activation. See [manual fixed-contract checks](../operations/FIXED_MEMBER_CONTRACTS.md). The member form/client is tested in Node; device acceptance remains manual.

Migration 026 tests preserve member identity across renewals, reject inclusive overlaps and duplicate period bills, and verify period-specific paid/credit access, gaps and old-debt separation. Native concurrent sessions verify same-key renewals replay once and different-key overlapping attempts cannot both commit. The original fixed-contract checks also run against the upgraded schema. This is not browser, printer, payment-provider or complete redemption acceptance.

Migration 027 checks owner-only service cancellations, unchanged purchased terms and debt, immutable audit, date/attendance conflicts, payment not restoring cancelled service, unaffected later renewals and service-only privileges. Native competing sessions cover identical retries, distinct cancellation keys and both cancellation/attendance lock orders. Fixtures use India-relative dates and reset deferred invoice checks between combined rehearsals. Manual checks are in the [cancellation guide](../operations/FIXED_MEMBER_CONTRACTS.md#manual-cancellation-acceptance); no browser control is involved.

Migration 028 checks owner-only fee credits, effective-cancellation prerequisites, original record retention, stale snapshots, exact debt/liability, bounded subsequent collections and credit-aware checklist counts. Two-session races cover identical retries, conflicting credits and both credit/cashier orders. New client/receipt and ledger-display tests run in Node without a browser. See [manual adjustment acceptance](../operations/MEMBER_ADJUSTMENTS.md#manual-acceptance). Refund execution and provider reconciliation are not tested because they remain unimplemented.

Migrations 029–030 extend the isolated fixture with resumable verified signup, immutable initial billing/timezone, staff/directory-conflict denial, concurrent setup retries, audited platform access decisions and 251-business directory pagination/counts. Admin races prove same-key replay, stale competing decisions and unchanged product periods. Current verification/limits are in the [execution record](../implementation/PROGRESS.md) and [privileged admin guide](../operations/PRIVILEGED_ADMIN_ACCESS.md). MFA client tests mock Supabase and never enroll a real factor; authenticator/device acceptance remains manual. Request privacy tests require route-template logs with no query or raw guest-token fallback.

`npm run docs:check` now also validates every maintained OpenAPI file's local references and the implementation register's exact requirement ownership, dependency DAG, statuses and evidence links. Passing that validator is not release signoff.

`staffScope.unit.test.js` adds synthetic mocked task/worker route tests for unassigned and foreign locations, next-request grant removal, lookup failure, authorized edits, list boundaries, assignee/menu ownership and malformed/inherited grants. It runs in the single-worker API unit command. The [staff scope guide](../operations/STAFF_LOCATION_AUTHORITY.md) records the inspected route matrix and manual gaps; these tests do not use a real PostgREST connection or certify RLS/realtime/legacy deletion retention.

`authorityGuards.unit.test.js` and `operatingRoutesScope.unit.test.js` add 53 synthetic mocked cases for shared role/policy and merchant-owner checks, kitchen resource scope, report/payment filters and dispatch destination/assignee/retry/conflict handling. They run in the existing single-worker API command. The [authority guide](../operations/OPERATING_AUTHORITY.md) and [fingerprinted evidence](operating-authority.evidence.json) distinguish HTTP checks from unrun real PostgREST, direct DB/RPC, realtime and native concurrency acceptance. No browser, remote fixture or migration is involved.

Guest-order checks add 51 API and 18 client cases to the existing explicit unit commands. `npm run test:guest-order-db` is a separate socket-only native PostgreSQL test (20 assertions) with synthetic data and no inherited remote connection environment. It reproduces historical 009 anonymous exposure and verifies the unnumbered forward proposal, including PUBLIC/column privileges and real role operations. Native socket startup can need sandbox approval. The [guest guide](../operations/GUEST_ORDER_AUTHORITY.md) and [fingerprinted evidence](guest-order-authority.evidence.json) retain remote installation, PostgREST/GraphQL/RPC, realtime and browser acceptance as NOT RUN.

`guestReplay.unit.test.js` adds 29 actual-route synthetic checks. `npm run test:legacy-rpc-db` separately executes historical 003a/003b/004b and the unnumbered forward proposal in disposable PostgreSQL with 40 assertions: actual client denial/service operation, sequence safety, inherited-grant rollback and signature refusal. Native socket startup may need sandbox approval. See [RPC/replay limits](../operations/LEGACY_RPC_AUTHORITY.md) and [source evidence](legacy-rpc-authority.evidence.json); remote schema/HTTP RPC and realtime/browser acceptance remain NOT RUN.

Restaurant staff/core checks add 59 synthetic tests (15 API, 31 controller/row/state, 8 context/credential, 5 transport). `npm run test:restaurant-core-db` executes historical 008/009 and the uninstalled proposal in disposable native PostgreSQL with 55 real-role/publication/rollback assertions. No hosted DB/provider/browser is used. See [core rollout](../operations/RESTAURANT_CORE_AUTHORITY.md) and [source evidence](restaurant-core-authority.evidence.json). Existing-channel revocation requires separate hosted acceptance.

Restaurant action scope is covered by `restaurantActions.unit.test.js`, `restaurantTransitionPolicy.unit.test.js`, extended feed tests, capability schema/transport tests and actual Node-rendered action/order/KDS controls. These synthetic checks do not certify browser interaction or native/hosted transaction integrity. See [action evidence](restaurant-action-authority.evidence.json) and [manual rollout](../operations/RESTAURANT_ACTION_AUTHORITY.md).


Restaurant migration 032 rollout update, 9 October: the four previously uninstalled proposals above are now installed together after hosted rollback rehearsal and owner authorization. [Rollout evidence](restaurant-integrity-rollout.evidence.json) supersedes their historical deployment statuses. `npm run test:restaurant-rollout` runs 19 isolated deployment-verifier checks without network/database access. Hosted verification checks exact function bodies, effective access, schema/triggers/publications and five zero-row service REST reads. Live application deployment, business-function/application-HTTP, negative REST/GraphQL/RPC and manual/device acceptance remain separate unverified gates.


The [billing/order evidence](billing-order-atomicity.evidence.json) covers the 12 October follow-on. `test:legacy-invoices-db`, `test:staff-acceptance-db` and `test:restaurant-sequence-db` each run focused disposable PostgreSQL fixtures, including monetary snapshots, rollback and concurrent requests. Explicit API/workspace unit scripts include the new handlers, receipt and finance-view regressions. The historical evidence records the then-pending rollout; the final artifacts are now installed as migration 033, as recorded below. See [rollout dependencies](../operations/BILLING_AND_ORDER_ATOMICITY.md).


The [staff retry evidence](staff-order-retries.evidence.json) supersedes the earlier staff-acceptance proposal fingerprint and native count. `staffOrderClient.unit.test.ts` exercises saved requests, lost responses, exact retries, same-tab reload, cancellation outcomes and storage/authority failures. Node-rendered pending controls accompany the API tests; the native staff harness adds same-key and cancel/create races with observed lock contention. These checks do not certify browser/device or hosted rollout.

The [rollout preparation evidence](billing-order-rollout-preparation.evidence.json) records the final staff proposal: 163 native assertions, including five more permission-revocation races. `npm run test:billing-order-rollout` verifies metadata refusal and rollback handling without a hosted connection. Actual hosted preflight and combined rollback rehearsal passed for 22 tables/121 columns and the pinned provider DDL hooks. That historical post-rollback verification confirmed migration 032 and absence of the new objects before the authorized installation.

Migration 033 is now installed and independently verified on `axhuylprunsmngrmknwp`; see [installation evidence](billing-order-installation.evidence.json). The guarded installer repeated rollback rehearsal and validated the complete catalogue before commit. Independent checks passed 14 function authority checks, 13 function fingerprints, 22 required tables/121 columns plus the protected receipt table, five core-table guards, two settlement triggers, zero publication membership and six pinned provider hooks. No business functions ran, customer rows changed, sequences advanced or backfill occurred. All 37 earlier SQL files remain unchanged; 033 is immutable too. Use `--verify-billing-order-atomicity` with the explicit project for current metadata verification; the older 032/preparation verifiers intentionally refuse the replacement QR body or installed new objects. Compatible API/client deployment, hosted business-function/HTTP, manual/device/recovery acceptance and release signoff remain pending. Paid production is **not certified**.

The [Vercel preparation evidence](vercel-deployment-preparation.evidence.json) records 26 API and 14 client image-upload checks, four isolated production-startup checks and the Vercel-mode workspace build. The shared host marker selects a 4 MiB image limit before fetch/storage on Vercel while preserving standalone 5 MiB support. Deployment-input checks exclude private environment/operator files; no application upload or deployment occurred. See [connection and deployment instructions](../operations/VERCEL_DEPLOYMENT.md).


## GitLab publication checks

Run `npm run check:repository` before committing. It rejects known credential formats and private/generated paths without printing matching values; it is a targeted current-tree check, not a comprehensive history audit. The GitLab pipeline additionally runs structure/docs validation, isolated tests, startup/operator guards and a Vercel-profile build. See [clean-copy evidence and remaining limitations](gitlab-repository-readiness.evidence.json) and the [GitLab/Vercel setup](../operations/VERCEL_DEPLOYMENT.md). Historical exposed credentials still require operational revocation/rotation if valid; a clean source commit does not invalidate them.

## Restaurant inventory

Run `npm run test:restaurant-inventory-db` for isolated PostgreSQL stock/retry/ledger-failure checks. The root unit suite includes the ingredient and stock API boundary tests and typed client retry-storage tests. See [inventory operation and rollout](../operations/RESTAURANT_INVENTORY.md) and [evidence](restaurant-inventory.evidence.json). Migration 034 is prepared; permanent installation is a separate owner-approved step.

## Audit-remediation checks (16 October 2026)

`npm run test:native-db` runs nine disposable native database harnesses sequentially, without Supabase/provider credentials. CI installs PostgreSQL 15 in its Node 24 Bookworm image and runs the harnesses as the unprivileged `node` user; local discovery supports installed 18/16/15 binaries. The local nine-harness run passed on the available native installation. A CI definition is not a successful remote pipeline run.

`npm run test:browser` defines desktop Chromium and mobile-emulated Chromium checks for the public demo, policy and contact journeys, served locally with synthetic configuration. `npx playwright test --list` enumerates 12 cases. The new browser job installs Chromium in CI; no local browser was launched in this remediation and no physical device/provider journey is certified. This is public UI coverage, not authenticated business E2E. Existing laptop browser/resource preferences remain in force.

API/workspace unit suites now cover scoped recipe/menu/shopping-list access, local offline request capture/retry, capability rotation, QloApps reference lookup, ESC/POS bytes and protected download routes, binary PDF handling, Telegram summaries and meaningful duplicate-safe task generation. Mock provider/printer checks never contact a real device, send a message or post a hotel charge. See [the complete audit register](../audits/2026-10-16-findings.md) for remaining acceptance.

Latest continuation: [current implementation testing, 28 October](CURRENT_IMPLEMENTATION_TESTING_2026-10-28.md), with expanded workflows, production-build checks and unresolved acceptance barriers.
