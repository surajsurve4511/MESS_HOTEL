# Current implementation testing — 27–28 October 2026

Final continuation: [29 October stopping-point report](PILOT_STOPPING_POINT_2026-10-29.md). **23/23 bounded pilot browser cases passed together; local pilot testing phase complete. Hosted paid production remains unapproved.**

**Status: all 45 configured browser cases passed together in 18.5 minutes, with one tab and zero password sign-ins. Production acceptance remains blocked.** This report extends the [27 October acceptance report](LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md). Testing and defect correction cover existing behavior; no new product features or hosted deployment were started.

## Environment and method

- Working tree based on `9cd99d46ca859431749253279a1d9e028b5152c3`; results do not certify the unchanged commit or a clean release revision.
- Existing native PostgreSQL 18 with the migrated local rehearsal database; real native Auth/PostgREST, API on loopback 3001 and workspace on loopback 5173. Original development database preserved.
- Real static website export served on loopback 3100. Offline public-page acceptance substitutes only the optional external font stylesheet with system fonts. Business requests use the real local backend.
- One dedicated persistent Chrome profile and tab. The user accidentally closed Chrome; the profile was reopened and the local services restored. Subsequent runs reused the saved session. Login-page tracing is disabled; credentials and session artifacts stay ignored and private.
- Negative scenarios assert rejection and unchanged balances. Collection response-loss testing commits a real request, discards only its HTTP reply, then verifies the saved-key retry; it does not fabricate a success response.
- Browser fixtures create synthetic members, contracts, stock, rooms, invitations and locations. Financial actions represent local test bookkeeping, not external payment or email delivery.

## Latest complete browser result

The corrected rate-aware fixture completed **45/45 cases in 18.5 minutes**, preserving one Chrome tab and zero password sign-ins. It waited for the unchanged API allowance between cases using a separate fixture timeout. [Sanitized passing evidence](evidence/browser-45-passed-2026-10-28.json). A later finance error-recovery fix is verified separately below; the suite now selects 46 cases.

## Earlier browser result

- Final full run: **44 passed, 1 failed in 8.0 minutes**. The team case created and revoked the invitation, then its final reload encountered the global API rate limit.
- Same-source team follow-up after restarting only the local app: **1 passed in 17.9 seconds**, including revoked status after reload.
- Both runs retained **one tab, zero password sign-ins**, with Chrome kept open.
- [Sanitized machine-readable evidence](evidence/current-implementation-2026-10-28.json) retains case titles, outcomes and timing, without tokens, traces or credentials.
- This is split evidence for all 45 selected cases, **not a 45/45 uninterrupted green run**. The full suite still needs rate-aware scheduling or a cooldown to fit the unchanged 1,000-request/15-minute policy. A fresh local process alone did not suffice for the entire expanded suite.

## Browser coverage

The complete command selects 45 cases: 29 screen checks, two read interactions, the original eight transaction journeys, meals, location lifecycle, ten anonymous route guards plus invalid-login validation in one case, two public-site viewport cases, and an invitation case. Case counts do not count individual assertions or imply all SRS subcases are accepted.

| Workflow | Verified expectations in the expanded suite |
| --- | --- |
| Membership and collections | Immutable plan/contract terms, unpaid lock, overpayment rejection, required electronic reference, partial/full collection, real committed-response loss and idempotent retry, exact persisted balances, statement and stable-member renewal |
| Cancellation and fee credit | Service stops without deleting original bill/receipts; ₹40 credit against ₹100 collected creates ₹40 liability; no implied refund |
| Refund lifecycle | Request, approval/reservation, reject, withdrawal before attempt, failed-attempt reconciliation, manual attempt and recorded return; reservations and liability reconcile, original receipts remain, reload and statement agree |
| Meals | Fresh dedicated location, credit-approved eligibility, unpaid scanned-ID denial, skip/attend without fee change, normal and duplicate redemption, frozen preparation roster, required late reason, bounded extra places, close and persistence |
| Locations | Create, switch and reload, pause/resume, owner closing confirmation and obligation-gated archival of an empty synthetic site; original business location restored |
| Restaurant | Reservation, expense, table and dish persistence; inclusive order arithmetic, kitchen states, PDF download, payment and matching paid audit row |
| Inventory | Exact fractional receive/use/waste, overdraw denial without stock loss, correction after explicit rollback and persisted corrected stock |
| Room service | Check-in, guest ordering without owner credentials, exact folio/stock, delivery, settlement blockers, collection, checkout and revoked guest link |
| Team | Genuine recent owner MFA, standard scoped roles, private invitation creation, persisted pending status, one-time link display and revocation; no email is sent |
| Anonymous access | Ten protected routes redirect to sign-in; malformed email causes no credential request; owner session restored without signing it out |
| Public site | Actual built demo keyboard navigation and chapter reset, four policy pages and operator details, truthful contact page, mobile menu closes on navigation; 1440px and 360px viewports |

## Defects corrected in this continuation

1. Cold session restoration erased the selected branch before verified workspace adoption. It now preserves only the untrusted location preference until the server's accessible locations revalidate it. Real identity changes, failed verification and sign-out still clear authority. Two regressions and the reload workflow cover this.
2. Location checklist text claimed archival was unimplemented despite existing closeout controls. It now explains initial counts, authoritative closeout, retained history and guest-link revocation.
3. Public navbar reset menu state synchronously in an effect. Route-keyed navigation resets that state cleanly; mobile navigation and the website lint check verify the result.
4. The local test fixture omitted the standard onboarding role definitions, leaving invitations unusable. Missing roles are now sourced from migration 021 and inserted only into the explicitly configured test business. Existing role permissions, passwords, ownership and records are preserved. An initial SQL parameter-type error rolled back before the successful repair.
5. After-midnight testing found restaurant expenses disappearing from the selected day: the browser used the UTC date while inserts relied on the database date. Browser and API now share a location-timezone calendar helper; the API sets the date from the authorized location, and successful creation selects its recorded date. Failed reads are visible, with retry and obsolete-result suppression. Midnight/year-rollover and actual API insert regressions passed.
6. Test infrastructure now handles the static export's page/data-directory collision, excludes Next's accessibility route announcer from error alerts, clears autofill-sensitive login input, disables auth-page traces, and rechecks genuine owner MFA before sensitive journeys outside trace recording. Room creation now targets its success notice explicitly rather than also matching a loading status. These are test corrections, not app defect claims.

The earlier financial-message, refund-time and stock-rejection corrections remain covered by the expanded suite.

## Other verification

| Check | Result |
| --- | --- |
| Workspace unit suite | 452 passed, 39 files |
| API unit suite | 1,169 passed, 43 files |
| Aggregate `check:demo` | Passed: structure, documentation, root helper/unit checks and workspace/admin/website typechecks |
| Workspace/admin/public production builds | Passed locally; public build requires a valid non-local HTTPS app origin; no deployment |
| Dedicated refund database suite | 25 passed, including concurrent reservations, immutable events, reconciled non-return and rollback |
| Billing installation guard database suite | 8 passed, including rollback on catalog mismatch and guarded commit |
| Fixed-pilot rollback/reapply | Passed; catalog parity with baseline restored, then forward migration/rechecks succeeded |
| Native database aggregate and fixed-pilot suite | Passed in the preceding continuation; source unchanged for those SQL contracts |
| Operations/setup script suites | Five files passed for storage setup, restaurant rollout/inventory and billing installation/rollout tooling; this does not install providers |
| Production startup isolation | Four passed; local configuration cannot substitute for required production secrets |
| Browser-session/TOTP checks | Passed |
| Browser TypeScript | Passed |
| Expense date follow-up | Calendar boundary test passed; restaurant API suite passed 58 tests including the new insertion-date regression |
| Repository boundary/secret checks | Passed in the preceding checks |
| Admin lint | Passed |
| Website lint | Passed with one font-placement warning |
| Workspace lint | **FAIL: 481 errors, 12 warnings**; not waived or hidden |

Some first attempts were blocked by sandbox subprocess/socket restrictions; the affected checks were rerun with the required local process access. Intermediate selector, server-routing, autofill and MFA-expiry failures are not counted as passes. Repeated full runs exhausted the unchanged API limit of 1,000 requests per IP per 15 minutes. Local app processes were restarted before the final run; no limiter was disabled or raised. An expiring owner MFA window was handled by real verification in the fixture, without password sign-out. The final full run and independent team follow-up used the same source; their separate outcomes are recorded above.

## Remaining acceptance barriers

The current implementation must **not** be described as fully tested or production-ready solely from this suite.

- Workspace lint remains red: 364 explicit-`any` findings, 104 unused-variable findings, seven component-export findings, plus hook/effect/purity and empty-block findings; 12 dependency warnings. This is recorded technical debt, not a passing check.
- Native Storage and Realtime are not provisioned. Upload/download policy and live cross-client subscription acceptance cannot be certified in this environment.
- Full browser acceptance for additional staff/admin identities, role revocation races, account confirmation/recovery and privileged recovery still requires its fixtures and identity/provider setup. Native/API tests provide partial evidence, not a replacement for these journeys.
- Email delivery, payment-provider sandbox/webhooks, PMS, Telegram recipient delivery and physical printing/device checks require the relevant configured test services or hardware. No success is invented for unavailable integrations.
- Wider restaurant/room-service edge combinations, operational load and all requirement-specific acceptance subcases remain governed by the [production-readiness register](../implementation/PRODUCTION_READINESS.md). Browser smoke coverage is explicitly distinguished from business transaction coverage.
- Hosted staging, migration installation, production settings, operational recovery/signoff and live checkout remain outside this local test result. Parent tasks remain unaccepted and `production_certified` remains false.

## Reproduce

Start the configured native services and app, build the public site using its documented production build environment, then serve its static export:

```sh
npm run services:local:start
npm run app:local:start
npm run test:public:serve
npm run test:business:complete
```

The first three commands are long-running services and need their own terminals. The complete test command reuses the dedicated Chrome tab and requires the local public export at port 3100. `npm run test:business` runs the core set without the two public-site cases unless `E2E_PUBLIC_URL` is provided. Credentials remain in ignored local configuration. The HTML report and machine-readable results are generated under ignored `playwright-report/business` and `test-results/business-results.json`.

Allow the API rate-limit window to recover between repeated full runs, or restart only the dedicated local test app before a fresh run. Do not weaken production limits. Sensitive journeys recheck recent owner MFA using the private local test factor outside trace recording.

## Continued cleanup and rate-aware execution

The browser fixture now observes the real API global-limit response headers and waits between cases when fewer than 350 requests remain. It does not replay writes, alter server limits, or log out. Unit checks cover reset timing, nested limiter headers and out-of-order responses. Full-run verification is in progress.

Workspace cleanup reduced lint from 481 to **399 errors**, with 12 warnings still outstanding. Removed unused imports; fixed conditional Global HQ hooks while keeping unauthorized queries disabled; moved kitchen elapsed time into a cleaned-up 30-second timer; protected business-ID availability from obsolete responses; keyed audit history state by order/retry. Production build and all 452 workspace unit tests pass after these changes. An intermediate import-edit error was caught by TypeScript/unit tests and corrected before these passing checks. A browser attempt interrupted by development hot reload is recorded as failed, not accepted.

Remaining lint at this checkpoint: 364 explicit-any findings, 28 unused bindings and seven mixed component/helper export findings; 12 hook dependency warnings. Rules remain enabled.

The automation server restarted during the rate-aware run’s between-case cooldown after 34 passes. Chrome and the Playwright worker survived; native local services, workspace/API and public server were restored before the scheduled resume. Record this infrastructure interruption with the eventual outcome rather than claiming an uninterrupted service lifetime.

### Subsequent cleanup checkpoint

Applied narrowed opaque request bodies/query inputs and caught-error handling, plus unused-state/parameter cleanup. Shared error-message handling preserves verified messages and uses an operation fallback for unknown failures. Latest workspace results: **453 tests passed in 40 files**, production build passed, browser TypeScript passed; lint **317 errors, 12 warnings** (310 explicit-any, four mixed exports, three unused imports). These are progressive checkpoints, not lint acceptance.

Rate-aware execution exposed and corrected two runner issues: server restart/new reset windows must replace the old allowance, and cooldowns need a separate fixture timeout so a test's own shorter timeout cannot retrospectively consume the wait. Regression checks cover the window replacement. The last attempt passed 38 cases but timed out when the room-service test reset its timeout after cooldown; that attempt is not a passing run. A fresh complete run with both corrections is underway.

## Latest verified checkpoint

- Complete configured browser suite: **45 passed in 18.5 minutes**, one tab, zero password sign-ins. Rate-limit scheduling is verified, with limits unchanged.
- Subsequent finance correction: **2 browser cases passed in 19.7 seconds**, including blocked network read followed by a real retry; totals stay hidden on error. The date uses the location timezone and query keys include actor, organization, location and date. [Finance evidence](evidence/finance-recovery-2026-10-28.json). The expanded command now contains 46 cases; no claim is made of a complete 46-case run.
- Workspace units: **456 passed / 41 files**. API units: **1,169 passed / 43 files**. Refund database: **25 passed**. Workspace production build passed; chunk-size warnings remain.
- Latest lint: **312 errors / 11 warnings**, down from 481/12. Remaining errors are 308 explicit-any findings and four mixed component/helper exports. [File-level lint inventory](evidence/workspace-lint-2026-10-28.json). No lint rule was disabled.
- Browser-session, TOTP and request-budget helper tests passed. Documentation, repository and structure checks remain separate from business acceptance.

Next work remains typed response contracts and remaining hook/export cleanup, additional role/account browser fixtures, broader transaction edge cases, native Storage/Realtime provisioning and configured external-provider acceptance. The release register remains unaccepted and production certification remains false.
