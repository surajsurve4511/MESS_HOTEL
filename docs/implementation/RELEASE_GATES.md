# Release acceptance and the stopping point

Prepared by Codex, 8 October 2026. **Current result: NOT CERTIFIED for paid production.** This is an executable acceptance checklist and signoff template, not evidence that the checks have passed. Read the [implementation guide](README.md), [tasks](TASKS.md), [traceability register](traceability.json) and [SRS acceptance scenarios](../requirements/HOSPITALITYOS_SRS.md#14-acceptance-scenarios-and-release-gates).

## Select one release profile before testing

| Profile | What completion permits | Required scope |
| --- | --- | --- |
| DEMO | Show accurately labelled synthetic stories and manually verified implemented workflows | Demo checks below; no assertion of real transactions, production readiness or completed preview products |
| FIXED-PILOT | Sell/onboard only the explicitly contracted fixed-period MessMaster pilot | Applicable F0 and fixed workflow tasks, declared exclusions, all paid-release gates below; full M1 is not claimed |
| M1 | Sell full initial MessMaster | All M1 requirements and applicable F0, including approved meal packs, sessions, cutoff/redemption, statements and member self-service |
| D1 | Sell initial DineMaster | All D1 and applicable F0; real supported printer/online-first acceptance |
| S1 | Sell initial StayServe | All S1 and applicable F0; STY-11 conditional on buyer's enabled/required PMS mode, not casually omitted |
| THREE-PRODUCT | Declare initial planned three-product software complete | M1 + D1 + S1 signed against compatible versions and cross-product shared-kitchen/stock/security/billing acceptance |
| M2 / X | Sell a separately approved later addition | New scoped release evidence; does not retroactively become an initial-sale blocker |

All shared requirements apply to the enabled workflow; unopened restaurant/hotel engines need not be completed for MessMaster sale. Conversely, any legacy reachable endpoint that can create a transaction/access data remains in security and integrity scope even if hidden from the UI. Required features cannot be waived by labelling them “future.” Changes to initial scope need recorded owner approval and customer-facing limitations.

## Demonstration stopping point (not a paid release)

- [ ] User manually opens homepage and `/demo` on desktop/mobile; controls, labels, focus and text work; no white screens.
- [ ] Sample records are clearly synthetic and read-only; no credentials, secret keys, background business writes, charges or misleading success messages.
- [ ] DineMaster/StayServe remain visibly previews. Mess demo does not imply all M1 is implemented. AR is not promised.
- [ ] `survecompany@gmail.com` enquiry link opens the expected mail flow; no claim that the site sent an email when it did not.
- [ ] If showing authenticated application: use a deliberately prepared, approved isolated test organization and verified Supabase users; manually rehearse only implemented steps. Failed API/provider flow is shown honestly, not replaced by simulation.
- [ ] Focused checks and `npm run check:demo` pass for the demonstrated revision; record manual results separately. Do not run a heavy build/browser automation on the laptop without agreement.

Once these pass, stop adding demo polish unless a defect prevents the agreed story. This does not authorize live data migration, live payment or selling unavailable features.

## Mandatory paid-release gates

### Gate 1 — Scope, decisions and real buyer fit

- [ ] Name profile, buyer segment, enabled products/channels, settlement mode, supported devices/printer/PMS and excluded workflows.
- [ ] Create a row for **each of the 123 SRS requirements** with release applicability, owner task and status. Out-of-profile M2/X and unopened product requirements are explicitly deferred; F0 applicability is justified against enabled code paths. No unmapped requirement.
- [ ] Required DEC policies have dated approvals and effective versions; qualified invoice/tax/refund/privacy/retention/terms review is recorded. A proposed SRS policy is not accepted simply because code implements it.
- [ ] Final package/limits/billing interval/tax display and provider configuration agree. Trial/grace/expiry/closeout/cancellation terms are understandable. No speculative unlimited/free-forever offer or guaranteed profit claim.
- [ ] Pilot customers understand limitations; collect agreed operator baseline/feedback. Interviews and renewal milestones remain honest commercial evidence, not fabricated technical checkmarks.

**FAIL examples:** Pack consumption invented before DEC-02 acceptance; live refund policy unreviewed; standalone Stay sold to a buyer that requires unimplemented PMS posting; all products sold because all pages exist.

### Gate 2 — Complete features and end-to-end business journeys

- [ ] Every applicable task in the register is `accepted` with revision-specific evidence; no required `blocked`, `implemented-unverified` or `NOT RUN` task.
- [ ] Every applicable ACC scenario passes, including negative/race/retry paths. Partial scenarios have subcases; passing one subcase cannot mark the entire scenario passed.
- [ ] Fixed pilot: account/approval → location → staff → fixed member/contract → explicit eligibility → attendance → partial/full collection → renewal → cancellation/fee credit → actual refund/correction where applicable → closure/history works without database editing by the business owner.
- [ ] M1 additionally: fixed/pack participation → leave/reservation → cutoff/preparation → normal/late redemption → no-show/operator cancellation → statement/self-service and renewal works under accepted terms.
- [ ] D1: table/takeaway → authoritative order → kitchen/print → changes/rejection → split bill/tenders/refund → shift close and uncertain-connectivity reconciliation works.
- [ ] S1: check-in/private access → order → assigned delivery → room move/extension → folio settlement/refund → guarded checkout/revocation works; enabled PMS posting reconciles uncertainty.
- [ ] Enabled combinations share availability but retain one commercial owner. StayServe can fulfil its own orders without a Dine subscription.

**FAIL examples:** Archive remains unavailable while being sold as supported; balances can be created but never resolved; owner must edit database to approve ordinary clients or repair routine bills; first-page-only checkout hides an outstanding item.

### Gate 3 — Security, integrity and abuse resistance

- [ ] Tested matrix covers tenant/location/product/role/resource state across APIs, aliases, exports, realtime, jobs and direct DB/RPC access. Revocation, ownership transfer and sole-owner protection work.
- [ ] Privileged MFA/recent reauthentication, audit and bounded support authority work on direct server calls. No default credentials or alternate legacy authentication.
- [ ] Idempotency conflict/retry, lock/constraint races and transaction/outbox atomicity tests pass for each critical write.
- [ ] Exact paise totals, immutable issued records, allocations, fee credits, refunds/pending reservations, overpayments and stock/credit units reconcile. Test money cannot activate live subscriptions; merchant money cannot appear as SaaS revenue.
- [ ] Request validation, rate limits, redirects/CORS, relevant CSRF controls, guest tokens, uploads, log/error redaction and CSV/download scope are reviewed. No secret-bearing public bundles or key exports.
- [ ] No unresolved critical/high security, data-loss, wrong-money, cross-tenant or mandatory-workflow defect. Lower-severity defects have owner, mitigation and explicit acceptance; cannot hide a mandatory acceptance failure as a low-priority item.

### Gate 4 — Automated and manual evidence

- [ ] Focused unit/transaction/integration tests run with isolated synthetic fixtures and two tenants/two locations. Production/shared customer data was not used for broad destructive tests.
- [ ] Structure/docs checks, frontend typechecks, relevant lint and production build succeed on agreed hardware. Passing `check:demo` does **not** prove a production build.
- [ ] User manually tests phone/desktop/keyboard, slow/error/offline states, confirmation/recovery/invite emails and deployed auth redirects. No unauthorized browser or screen automation.
- [ ] User/operator tests required actual printer, reachable HTTPS guest URL and provider payment journeys. Test-mode provider acceptance is separate from safe, explicitly authorized live configuration/acceptance.
- [ ] Tested revision, config/migration version, expected/actual outcomes, private evidence location, reviewer and time recorded for every scenario; stale evidence is rerun or justified by reviewed change impact.

### Gate 5 — Reliability, recovery and migrations

- [ ] DEC-12 targets/funding/operator accepted. Isolated workload run records actual latency/errors/concurrency and query plans against accepted NFR-05 profile; no tests silently run on the user's laptop.
- [ ] Telemetry/alerts detect failures, increasing dispatch/webhook/job backlog and reconciliation exceptions; named operator receives a test alert and demonstrates response.
- [ ] Backup restore rehearsed into an isolated environment; measured recovery meets accepted RPO/RTO. Financial/stock/provider-event reconciliation completed before re-enabling external workers. Restore never sends duplicate real messages or charges.
- [ ] Migration rehearsal preserves existing users/purchases/subscriptions with forward recovery plan and compatible rollout order. Deployment rollback/roll-forward cannot erase issued transactions or replay external effects blindly.
- [ ] Availability measurement and support escalation exist; no published SLA exceeding accepted capability/evidence.

### Gate 6 — Deployable, observable, safe production configuration

- [ ] Release revision/tag or immutable artifact, locked dependencies, migrations, provider modes/plans and non-secret configuration inventory are pinned. Dirty working-tree tests are not the final deploy artifact.
- [ ] Website/workspace/admin/API origins, HTTPS, certificate validation, auth/email redirects, CORS and guest links are correct and externally reachable. No laptop localhost in production links.
- [ ] Secrets are stored server-side with least privilege, separate test/live identities and a documented rotation/recovery process. Error/log retention is reviewed.
- [ ] Health/readiness/dependency-failure behaviour is truthful. Workers start once per designed concurrency model and recover queued work without duplication.
- [ ] Scope release controls stay closed until signoff. Dine/Stay remain previews unless their gates pass. `MESS_PILOT_LIVE_CHECKOUT_ENABLED=true` is a deployment control, **not** proof of release readiness; changing it needs scoped operator authorization after gates.
- [ ] Existing provider subscriptions, cancellation/webhooks and unresolved obligations are accounted for during rollout; disabling new checkout does not silently cancel existing provider billing.

### Gate 7 — Sellable operations and customer handover

- [ ] Final offer, scope/limits, billing/refund/cancellation terms and privacy/retention documents match runtime behaviour and qualified review. Public pages label previews honestly.
- [ ] Onboarding/import/cutover checklist, staff training, usable help and data export/exit process exist. Opening balances require specific owner signoff.
- [ ] Support contact and actual hours/responsibility, incident/backup/recovery, dispute/refund and business closure procedures are documented and rehearsed as applicable.
- [ ] Named platform operator can approve/suspend/restore clients, investigate reconciliation and manage support safely from the admin system, without routine ad-hoc SQL.
- [ ] Real provider configuration and requested live activation have explicit authority; no AI creates an uncontrolled charge to prove readiness.
- [ ] Suraj/product owner, technical/security reviewer, operating owner and pilot business reviewer (roles may be named people fulfilling several responsibilities) sign the scoped record below; qualified policy approvals are attached where required.

## Requirement and acceptance evidence format

Use one row per requirement and one per ACC subcase in a release-specific evidence file outside generated documentation. Private evidence can be access-controlled; commit only redacted summaries/references. Do not paste customer records, full tokens or private keys here.

```text
Requirement / ACC subcase:
Profile + applicability: REQUIRED | DEFERRED | NOT APPLICABLE
Applicability reason + disabled-path proof + approving reviewer:
Task + accepted policy version:
Release artifact/revision + migration/config versions:
Environment + isolated fixture identifiers (non-sensitive):
Automated command or exact manual procedure:
Expected outcome:
Actual outcome:
Result: PASS | FAIL | NOT RUN
Tester/reviewer + timestamp + private evidence reference:
Defect, remediation and retest reference:
```

`NOT APPLICABLE` is not a test pass. Valid examples: STY-11 for an explicitly qualified standalone hotel with no enabled/required PMS; printer journeys for a Mess-only pilot with restaurant ordering disabled; M2 campaigns deferred with outbound campaign paths disabled. Invalid examples: missing MFA on an enabled privileged action, refunds omitted while money liabilities can arise, skipping restore because unit tests pass, or describing unsafe test/live billing as a pilot limitation.

ACC-27 includes future campaigns/referrals: those subcases defer with M2 while any currently enabled messaging consent/job safety remains mandatory. ACC-25 cross-product ordering defers until that combination is enabled; source ownership and transactional effects remain mandatory for each enabled channel. SRS scenarios describe outcomes, not exhaustive test case counts—expand them for every reachable relevant path.

## Signed go/no-go record

```text
Release identifier / immutable artifact:
Profile / products / enabled channels / customer segment:
Deployment URL(s), environment and release timestamp:
Schema version + non-secret config/provider mode version:
DEC approvals and qualified-review references:
123-requirement applicability matrix reference:
Applicable task results + ACC/subcase evidence references:
Manual acceptance / production build / security review references:
Load + restore + migration + alert rehearsal evidence:
Documented limitations + disabled features + lower-severity residual risks:
Customer offer / support / incident / exit documentation references:
Open critical/high or required-feature defects: must be ZERO
Unrun required checks: must be ZERO
Rollback/forward-recovery trigger + responsible operator:
Product owner / technical-security reviewer / operator / pilot reviewer:
Decision: GO | NO-GO
Authorized rollout/live-checkout action and responsible person:
```

## The exact stopping rule

**Stop initial implementation for the selected profile only when Gates 1–7 are all satisfied, its applicable requirements/tasks/ACC subcases are accepted with evidence for the release artifact, and the scoped GO record is signed.** A blocking defect, missing policy, missing manual/provider test or failed restore means NO-GO; identify the specific gap and owner instead of declaring completion.

After GO, switch to controlled operation: bug/security fixes, monitoring, support and evidence refresh for relevant changes. Do not add M2/X features to the completed release without a new scoped plan. A production incident or significant schema/config/provider/security change can invalidate acceptance and requires the affected gates to be rerun. “Ready to sell” is a bounded verified release, not a promise that software needs no future maintenance.
