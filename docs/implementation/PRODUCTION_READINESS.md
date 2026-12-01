# Remaining business workflows and production readiness

**Scope decision, 31 October 2026.** Build independent operational software for hotel, restaurant and mess owners. Remove QloApps integration and its deployment requirements. Hotel discovery and marketplace functionality are outside this scope. Historical PMS requirements are superseded by this decision. Native operational and financial workflows still require acceptance.

**31 October 2026 — scope superseded:** the user now requires all current production workflows on the deployed app, not just the completed local pilot. The active [deployed acceptance register](../testing/DEPLOYED_PRODUCTION_ACCEPTANCE.md) governs the stopping point. Earlier checked pilot criteria below remain historical evidence only.

**29 October 2026 — agreed local pilot testing stopping point reached.** Final bounded browser run: **23/23 passed in 6.9 minutes, one tab, zero password sign-ins**. GO for demonstrations and the supervised local fixed-period MessMaster pilot; **NO-GO for hosted paid production** pending the separate release gates. Workspace build and 456 unit tests passed; lint debt is 308 errors/10 warnings. [Final report and evidence](../testing/PILOT_STOPPING_POINT_2026-10-29.md). Parent-package acceptance and production certification remain unchanged. Earlier entries below are historical checkpoints.


Updated **28 October 2026**. **Status: local development and acceptance in progress; NOT READY / NOT CERTIFIED for paid production.** The earlier 39-case suite passed against a local rehearsal database; the expanded 45-case results and rate-aware rerun are recorded in the latest report. That result establishes only the recorded journeys; it does not establish completion of all business logic or a production deployment.

Latest continuation: [current implementation testing](../testing/CURRENT_IMPLEMENTATION_TESTING_2026-10-28.md), including explicit lint/provider limitations.

Evidence: [local browser acceptance report](../testing/LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md). The [traceability register](traceability.json) remains authoritative for 35 parent packages and 123 requirements. Parent statuses remain 0 accepted, 7 in progress, 23 needing verification and 5 deferred. This backlog supplements that register and [release gates](RELEASE_GATES.md); it does not introduce blanket acceptance or change approved product scope.

Status meanings: **PARTIAL** = a tested subset exists; **NOT VERIFIED** = absent from this local acceptance run, even if implemented or covered by older/unit evidence; **NOT PROVISIONED** = missing from the local runtime; **DEFERRED** = requires its separately approved scope. Inspect existing implementation before treating a remaining acceptance task as missing code.

## Agreed stopping point for the current testing phase

User approved: **verify the existing fixed-period MessMaster pilot for customer demonstrations and a controlled pilot**, then stop this testing phase with a go/no-go report. This is not certification of hosted paid production or all products.

The bounded scope includes owner login/session and MFA, business/location access, members, fixed-fee plans/contracts and renewals, collections and statements, cancellation, credits/refunds, meals, and staff permissions applicable to the pilot. Use one visible dedicated Chrome tab, preserve its session, use the real local backend, and verify displayed content and persisted business results.

Exit criteria:

- [x] Map every implemented workflow in that scope to a recorded expected result, persistence check, rejection case and applicable retry behavior.
- [x] Close critical role, tenant and location access gaps; verify that revoked or unauthorized access cannot expose or change records.
- [x] Resolve known in-scope blockers involving incorrect money, lost/duplicated records, unauthorized access, broken login or unusable core workflows.
- [x] Run the final pilot acceptance set together against the final source; pass the build and relevant unit/database checks.
- [x] Review remaining lint findings for functional risk. Document harmless cleanup as debt; do not require unrelated lint cleanup to reach zero.
- [x] Save the final tested-source/environment evidence, supported feature list, exclusions, known limitations and explicit demo/controlled-pilot go/no-go decision. Stop after delivering that report.

Restaurant and room service remain previews. New features, cosmetic work, unrelated cleanup, full preview-product acceptance and integrations outside the pilot promise are separate work. Missing providers are blockers only where the pilot depends on them; otherwise record the exclusion clearly. Do not remove an in-scope feature from acceptance merely because its test fails.

Hosted configuration, migrations, backups/recovery and promised provider integrations require a separate bounded release check before accepting paying customers. The broader backlog below remains a release reference, not an instruction to exhaust every product before ending this phase. Existing parent-package statuses and production certification remain unchanged.

## Business workflows and logic still requiring acceptance

| Area | Current status | Remaining work before the applicable release can go live |
| --- | --- | --- |
| Signup and account lifecycle | PARTIAL: owner login/session and local TOTP work | Signup, confirmation/resend, password reset/change, account switching, expired/revoked sessions, pending/suspended/rejected users, MFA expiry/recovery and real email links |
| Business setup and locations | PARTIAL: create/switch/reload, pause/resume, empty-site close/archive verified locally | Resumable onboarding/approval, closing/archive/deletion with outstanding obligations, multiple-location authorization and revocation races |
| Staff and permissions | PARTIAL: owner MFA, private invitation creation and persistent revocation verified | Invitation delivery/acceptance, role assignment/removal, staff journeys, wrong-role/tenant/location denial, sole-owner/transfer rules and support/recovery authority |
| Fixed memberships | PARTIAL: purchase/renewal and credit-approved meal eligibility passed | Invalid and overlapping dates/terms, expired/cancelled eligibility, response-loss replay, conflicting retry keys and concurrent purchase/renewal |
| Collections and statements | PARTIAL: overpayment/reference validation, real response-loss retry, cancellation/credit and refund reject/withdraw/failure/return passed | Concurrent receipts, conflicting retry keys, stale approval snapshots and MFA expiry during a saved decision; retain the wider tenant/role matrix |
| Meal operations | PARTIAL: credit/unpaid eligibility, skip/attend, frozen preparation, normal/duplicate/late/capacity rules and closing verified | Wider meal configuration validation, expired/cancelled eligibility, no-show/cancellation, boundary-time combinations and worker/scheduler execution |
| Restaurant operations | PARTIAL: core order/payment/audit and basic records passed | Dine-in/seating, KDS synchronization, modifiers, order changes/rejection/cancellation, reservation lifecycle, discounts, tabs/POS, split bills/tenders, refunds, loyalty and shift close; audit actor/reason completeness |
| Inventory and shared availability | PARTIAL: exact stock movements, overdraw denial and correction passed locally | Browser actor/location scope, response-loss replay/conflicting keys, simultaneous sold-out orders, recipe deductions, cancellations/restoration and shared availability across enabled products; native stock concurrency/rollback checks passed |
| Room service | PARTIAL: basic end-to-end stay passed | Guest-link expiry/rotation, room moves/extensions, cancellation/stock restoration, concurrent sold-out requests, refund/folio corrections, independent StayServe entitlement |
| Platform administration | NOT VERIFIED | Admin login/MFA, directory, approvals/rejections/suspension, audit records, bounded support actions, permission and cross-business denial |
| SaaS product billing | NOT VERIFIED; local entitlements were seeded | Real trial/expiry/grace/cancellation, test-mode provider subscription checkout, signed webhooks, duplicate/out-of-order replay, worker retry/alerts and subscription/payment reconciliation |
| Files, media and realtime | NOT PROVISIONED locally | Compatible native Storage/Realtime, bucket/upload policies and limits, direct access/revocation behavior, guest tracking and subscriptions; test all app dependencies |
| External integrations/devices | NOT VERIFIED | Email, Telegram, supported printer/KOT/PDF hardware flow, payment-provider sandbox; no invented sends, transfers or print success |
| Public site and device UX | PARTIAL: built desktop/mobile demo, keyboard, policy/contact and navigation cases passed | Broader product claim review, slow/offline/error handling, accessibility beyond the covered controls and physical-device acceptance |
| Optional/future scope | DEFERRED where already approved | Keep meal packs/self-service, M2/X/AR and other excluded capabilities tied to the selected release profile; a full M1 or three-product release requires all applicable requirements, not only the fixed pilot |

## Cross-cutting production gates

- [ ] Select and record the release profile and enabled products. The existing fixed-period MessMaster pilot selection does not authorize selling the preview products because their test journeys passed.
- [ ] Map every applicable requirement/acceptance subcase to current implementation, expected behavior, executable tests and dated evidence; implement gaps and resolve failures. Keep untested cases explicit.
- [ ] Exercise two tenants, multiple locations and all relevant roles through API, direct REST/RPC, jobs, exports and realtime. Verify RLS/grants, identity revocation and reachable legacy/fallback paths.
- [ ] Run SQL/API integrity tests for critical writes: atomicity, exact money/stock, immutable ledgers, rollback, replay, lock races and concurrent operations. Browser success alone is insufficient.
- [ ] Complete the native service setup and repeatable lifecycle/health checks. Document local backup/restore and prove recovery against an isolated restore; preserve the original database until the upgrade plan is verified.
- [ ] Review migrations through the current head against real legacy data and hosted Supabase. Rehearsal success is not evidence that migration 042 or other later work is installed remotely. Preserve installed migration checksums.
- [ ] Complete relevant source/docs/type/lint/production-build/CI checks on the exact release revision; retain a reproducible version and evidence. The reviewed workspace remains uncommitted.
- [ ] Complete mobile/keyboard/real-device and provider acceptance, operational load/performance checks, monitoring, scheduler/worker retries and failure alerts.
- [ ] Resolve the existing audit/release registers, including credential rotation where still outstanding, secret hygiene, recovery/support ownership, applicable policy/legal review and release exclusions. Do not assert completion from historical notes.
- [ ] After local acceptance, deploy a compatible staging API/workspace/admin/public site with hosted Auth/REST/Storage/Realtime, correct redirects/CORS and private environment configuration. Verify deployed health and rerun applicable business workflows there.
- [ ] Prepare backup/restore, rollback, release instructions, incident contacts and operator onboarding. Record review/signoff before production rollout and enable live checkout only for the approved release scope.

## Continuation order and method

1. Keep one visible dedicated Chrome tab and its signed-in session across fixes/reruns. Use real local services, dedicated test records, and assertions on displayed content, persisted values and business invariants. Do not bypass MFA, weaken constraints, replace failed writes with client-side database writes, or print success for page navigation alone.
2. Prioritize account/location/team boundaries, meals and financial adjustments/refunds for the selected fixed pilot. Complete the listed negative/retry/concurrency cases alongside happy paths.
3. Provision missing local providers and verify the required integrations. Complete remaining DineMaster/StayServe journeys if those products are included in the release profile.
4. Run the applicable full local acceptance set, then perform hosted staging/deployment acceptance and the release gates. Keep evidence tied to environment and revision.
5. Update this checklist, the dated report, current status and requirement register after each verified milestone. A green subset must not change `production_certified` or accept a parent task with remaining requirements.

## Follow-up verification — 27 October 2026

The existing nine-suite `test:native-db` command and `test:fixed-pilot-db` both passed on isolated synthetic PostgreSQL clusters. This adds current SQL evidence for scope checks, atomic receipts, overpayment denial, concurrent purchases/renewals/cancellations/credits, meal redemption races, stock retries/rollback and location closeout. It does not replace browser role/device/provider acceptance. Workspace unit checks passed 449 tests; API unit checks passed 1,168 tests after rerunning outside the socket-restricted sandbox. Workspace TypeScript passed. See the local acceptance report for the browser follow-up result and defects fixed.

The 28 October wider checks found workspace lint still failing (481 errors and 12 warnings at the recorded checkpoint). Public/admin lint and all three production builds were checked separately. See the latest report for final browser evidence and changes made after this checkpoint. Completion of a configured suite is not completion of every implementation acceptance branch.
