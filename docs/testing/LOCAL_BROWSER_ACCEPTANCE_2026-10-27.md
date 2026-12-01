# Local browser acceptance and implementation review — 27 October 2026

**Earlier baseline: authenticated suite PASS, 39/39 in 2.8 minutes. Production readiness: NOT CERTIFIED.** The follow-up below records expanded transaction verification after that baseline. The [production backlog](../implementation/PRODUCTION_READINESS.md) lists the remaining business workflows and release gates.

## Environment and evidence boundary

- Working-tree changes based on `9cd99d4`; not a clean, committed or tagged release. These results apply to the reviewed working tree, not HEAD alone or a future deployment.
- Workspace `http://127.0.0.1:5173`, API `http://127.0.0.1:3001`, native Auth/PostgREST gateway `http://127.0.0.1:54321`; existing native PostgreSQL 18 on port 5432. No Docker.
- A restored `messmaster_rehearsal_<timestamp>` database contains 47 recorded migrations through 042. The original `messmaster` was preserved; a backup and rehearsal manifests are private in `.local-db/`.
- Real local Auth user, dedicated business/location, dated test product entitlements, and real TOTP verification. No authentication bypass or real provider payment.
- Installed visible Google Chrome, 1440 × 960 viewport, one persistent dedicated tab/profile. Final runner evidence: **1 tab, 0 password sign-ins, browser kept open**. Earlier enrollment/login occurred once; this does not mean authentication was skipped.
- Browser plugin unavailable; the repository Playwright workflow was used. Test credentials, authenticator keys, profile, traces and runtime secrets remain private and ignored. Do not copy them into documentation or commits.

## Completed browser coverage

| Group | Cases | Observed result |
| --- | ---: | --- |
| Screen checks | 29 | Correct route/heading, visible content, no alerts, successful reads and no console errors; includes route-not-found recovery |
| Read interactions | 2 | Attendance date returns to today; cancelled plan form clears unsaved fields |
| Mess membership | 1 | Plan persists; contract/bill created; unpaid access locked; ₹40 + ₹60 collections reconcile to ₹0 after reload; statement reconciles; renewal preserves member identity |
| Restaurant transactions | 5 | Reservation, expense, table and dish data persist; order arithmetic, preparation/ready/served, PDF bill, cash payment and paid audit transition verified |
| Inventory | 1 | Ingredient and stock ledger workflow: 10 kg received, 2.125 kg consumed, 0.875 kg wasted; exact 7 kg persists |
| Room service | 1 | Check-in, guest order for ₹51, stock reduction, delivery transitions, settlement/checkout blockers, collection, checkout and guest-link revocation |
| **Total** | **39** | **All passed in the final complete run** |

Room-service guest access temporarily removes owner credentials from the same tab, then restores the owner session from memory without another password sign-in. This verifies sequential guest/owner behavior, not simultaneous device/concurrency behavior. Eleven signed-out route/validation cases ran earlier and are now opt-in; they were not included in the final 39-case run.

## Defects found and corrected

1. Replaced a URL-only walkthrough that printed success without assertions with the actual business suite. Test failures stop the run and leave Chrome open; reruns reuse the signed-in tab.
2. Added genuine local MFA enrollment/challenge for sensitive owner actions and private storage for the test factor key.
3. Corrected fixture setup so existing business ownership/location cannot be reassigned and product entitlement periods are valid.
4. Restricted local API binding/provider origins to loopback; preserved hosted validation and isolated frontend environment loading from hosted files/server secrets.
5. Stopped ordinary account-context reads from consuming the 20-attempt authentication budget. General API limits and credential-action limits remain enforced.
6. Corrected successful receipt/contract button text and stale receipt balance display; completed transactions cannot be submitted again from the same form.
7. Corrected audit request fields, added explicit error/retry states, and ignored obsolete date/location responses. The UI no longer describes failed reads as “No activity.”
8. Added missing PostgREST schema headers to gateway CORS and made gateway health check actual upstream services.
9. Removed direct product/inventory fallbacks that could replace cancelled/failed API calls with database reads, non-atomic stock writes or invented success receipts. Cancellation remains an abort and failures remain failures.
10. Removed repeated billing-dashboard visits from per-test setup; verify the current server identity and continue directly to each feature. No billing-rate-limit increase was needed.

## Other verification

| Check | Recorded result |
| --- | --- |
| API session, CORS and rate-limit regressions | 28 passed |
| Browser-session and TOTP regressions | 14 passed |
| Hosted-startup isolation | 4 passed |
| Existing form regressions | 3 passed |
| Product/security transport regressions | 9 passed, including 6 new failure-path cases |
| Workspace and browser-test TypeScript | Passed; workspace needed 768 MB heap after 384 MB exhausted memory |
| Syntax and whitespace checks | Passed for changed helpers; `git diff --check` passed |
| Final rendered audit page | Correct URL/title, four paid entries, one tab, no alerts/framework overlay, zero console warnings/errors |

The full suite was rerun after the final fallback and console-check changes. Earlier failures and partial test records were retained for inspection. No new broad production build, full SQL/concurrency matrix, mobile acceptance or hosted release was performed in this review.

## Reproduce and continue

From the repository root, use the already initialized local services in separate terminals:

```sh
npm run services:local:start
npm run app:local:start
npm run test:business:walkthrough
npm run test:business:report
```

Do not start duplicate service processes. On failure, inspect the displayed page, trace and real data before rerunning. Use `--grep` for the affected journey and keep the same tab/session. Tests create uniquely named synthetic records and preserve transaction history; they do not clean up financial records or charge real money. See [runner configuration and coverage limits](BROWSER_WORKFLOWS.md).

## Remaining acceptance

Passing these cases does not certify the entire software. Storage and Realtime are unprovisioned; admin/staff and broader account/location workflows, negative/replay/concurrency cases, meal operations, adjustments/refunds, integrations, mobile/devices and hosted deployment remain incomplete or unverified. Follow the [tracked production backlog](../implementation/PRODUCTION_READINESS.md), [current release status](../implementation/CURRENT_STATUS.md) and [mandatory release gates](../implementation/RELEASE_GATES.md). No production flag or parent work package was accepted by this run.

## Screenshot evidence

Final audit screen filtered to paid transitions. Synthetic order identifiers only; credentials, guest tokens and test account secrets are excluded.

![Local paid-order audit entries after verification](evidence/2026-10-27-local-paid-audit.png)

## Follow-up: financial adjustments and stock rejection

**Final follow-up result: 39/39 passed in 3.9 minutes; 1 tab, 0 password sign-ins; Chrome kept open.** This supersedes the earlier baseline for current transaction coverage.

The same 39-case suite now contains more transaction assertions; its case count is not a count of every business rule. The expanded membership journey verifies ₹101 overpayment rejection against a ₹100 bill, unchanged balance after rejection, full collection, effective service cancellation without erasing the bill, a ₹40 fee credit, and a manual refund through requested → approved/reserved → dispatched → returned. It checks exact liability/reservation/returned totals, preserved ₹100 receipts, the member statement and renewal dates after reload. All money movement in this scenario is synthetic test bookkeeping; no external payment is sent.

The inventory journey verifies an 8 kg withdrawal from 7 kg is rejected, stock remains 7 kg, the operator can correct the rejected request, and a subsequent 1 kg withdrawal leaves 6 kg after reload.

Corrected defects:

- Cancellation and credit-note success buttons now describe the completed decision instead of offering a disabled retry.
- The invoice ledger displays authoritative returned and reserved totals separately from original receipts and outstanding liability. Missing totals require review. Removed the obsolete claim that refunds cannot be recorded and the unconditional claim that none have been recorded. Cancellation history directs readers to later adjustments and returns.
- Refund time accepts seconds. Minute-only input could precede a newly created request and be rejected even when the operator recorded a return immediately afterward. The browser scenario uses the browser's actual timezone and seconds; database chronological checks remain enforced.
- A confirmed insufficient-stock rejection clears its saved draft only after the API explicitly returns `INVENTORY_INSUFFICIENT` with `outcome: not_recorded`. Unknown outcomes and conflicting requests remain saved for reconciliation. Added client and API regressions around this distinction.

Verification beyond the browser:

- Workspace unit suite: **449 passed** across 38 files.
- API unit suite: **1,168 passed** across 43 files. Its socket-dependent rate-limit test initially failed under sandbox socket restrictions; rerunning the API suite outside that restriction passed.
- `npm run test:native-db`: all nine constituent suites passed on isolated synthetic native PostgreSQL clusters.
- `npm run test:fixed-pilot-db`: passed, including meal redemption/cancellation/access-revocation races and financial replay/concurrency checks.
- Workspace TypeScript: passed with 768 MB heap.

During development, an ambiguous field selector was corrected, a deliberately rejected refund timestamp exposed the minute-precision issue, and a live source edit interrupted one intermediate browser attempt. Those attempts are not acceptance evidence; the final run after application edits stopped is this follow-up's browser evidence. Wider browser role, meal, refund-failure and provider coverage remains open in the production backlog. New product features have not been started.
