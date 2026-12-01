# Current release status

**1 November 2026.** QloApps removal is deployed and verified on preview `2b52df1`. Full room-service, meal/menu and finance recovery targeted checks passed. The existing test owner already holds confirmed platform-admin authority. Same-project `/admin` deployment is READY on `b796dd7` after build-input and React resolution fixes. Login UI renders, but automated navigation/sign-in remains unresolved. Full combined hosted regression, lifecycle/admin acceptance and loading performance remain open.

**Scope decision, 31 October 2026.** Build independent operational software for hotel, restaurant and mess owners. Remove QloApps integration and its deployment requirements. Hotel discovery and marketplace functionality are outside this scope. Historical PMS requirements are superseded by this decision. Native operational and financial workflows still require acceptance.

**31 October 2026 — hosted verification checkpoint.** Email confirmation and pending-business onboarding passed. Seven remaining restaurant navigation checks passed together; expense/table/dish/stock workflows passed together (4 cases, 3.4 minutes), retaining one tab and zero password sign-ins. Session helpers now use DOM readiness; 23 helper regressions and documentation checks passed. Hosted loading is still slow; measured 22-second startup required bounded 45-second action/assertion waits. This is targeted evidence, not full production sign-off. Admin deployment, recovery completion and remaining journeys are still open.

**Active scope — 31 October 2026:** user expanded the stopping point to all implemented production workflows on the deployed app, including local-to-hosted parity and hosted lifecycle/integration checks. The 22-case set is only a subset. See the [deployed acceptance register](../testing/DEPLOYED_PRODUCTION_ACCEPTANCE.md). Initial parity inventory: 48 local business cases, 47 transferable hosted cases and one local-only recipient case requiring replacement. Three hosted lifecycle cases have since been added; production-only gaps remain.

**31 October 2026 — verification-window update prepared.** At the user’s request, sensitive owner/admin verification now defaults to 60 minutes, configurable with server-only `PRIVILEGED_MFA_MINUTES` (15–60). Signed actor-bound MFA and fixed expiry remain enforced. Server/security tests: 39 passed; owner UI tests: 40 passed; workspace build passed. Preview `c8d9405` is READY (`dpl_BF9jSW7k9iJR93Lrg6BEd6vY1WpN`); authenticated hosted security status returned 200 with an exact 60-minute window. Remaining journeys are rerunning. The two hosted team checks now pass in 1.4 minutes, one tab and zero password sign-ins. Aggregate selected coverage is 20/22 across runs: location lifecycle now passes; meals and menu remain unresolved. Member loading/error fix `6a5ccfa` is deployed READY.

**30 October 2026 — hosted deployment in progress.** Local pilot acceptance remains complete. The current implementation is pushed to GitLab; all six CI jobs passed for `5cb48e5`. Initial Vercel preview rendered the frontend but API calls returned 404. API discovery/routing corrections are deployed; the backed-up hosted schema reset succeeded with both Auth identities and the administrator preserved. Hosted login, 14-day trial activation and location setup are verified. Hosted MFA enrollment is complete. Across the initial run and targeted follow-ups, 17 of the 22 selected cases have passing evidence (including finance and anonymous guards); meal, location and menu checks have unresolved timeouts, while two team checks remain pending. This is not a clean full-suite pass. The first run retained one tab with zero password sign-ins; later reruns exposed a helper bug that treated slow account verification as expired login. That fallback is corrected and covered by regression tests. Sensitive owner verification must be refreshed before team checks. [Deployment progress](../testing/HOSTED_BETA_PREPARATION_2026-10-29.md).

**29 October 2026 — agreed local pilot testing stopping point reached.** Final bounded browser run: **23/23 passed in 6.9 minutes, one tab, zero password sign-ins**. GO for demonstrations and the supervised local fixed-period MessMaster pilot; **NO-GO for hosted paid production** pending the separate release gates. Workspace build and 456 unit tests passed; lint debt is 308 errors/10 warnings. [Final report and evidence](../testing/PILOT_STOPPING_POINT_2026-10-29.md). Parent-package acceptance and production certification remain unchanged. Earlier entries below are historical checkpoints.


Current update: **28 October 2026**. **Local verification continues; NOT CERTIFIED for paid production.** All 45 configured browser cases passed together in 18.5 minutes, one tab and zero password sign-ins. A subsequent finance failure/retry fix passed two targeted browser cases; the suite now contains 46 cases, without a full 46-case result yet. Workspace/API units: 456/1,169 passed; refund database: 25 passed; workspace production build passed. Lint improved from 481 to **312 errors**, with 11 warnings remaining. See the [current implementation report](../testing/CURRENT_IMPLEMENTATION_TESTING_2026-10-28.md) for evidence and remaining provider, role and workflow gaps.

**Agreed testing scope:** finish the existing fixed-period MessMaster pilot acceptance and deliver a demo/controlled-pilot go/no-go report, then stop. See the [exit criteria](PRODUCTION_READINESS.md#agreed-stopping-point-for-the-current-testing-phase). Preview products, new features and unrelated cleanup are outside this phase; hosted paid release remains a separate gate.

Read the [saved local acceptance report](../testing/LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md) and [remaining business workflows and production checklist](PRODUCTION_READINESS.md). The [traceability register](traceability.json) remains authoritative; parent acceptance and [release gates](RELEASE_GATES.md) are not waived.

Native Auth/PostgREST, the local API and workspace were verified locally. Storage/Realtime are not yet provisioned. Selected meal, location and refund branches now have local browser evidence; complete account/staff boundaries, wider concurrency/replay cases, admin, external providers/devices and hosted staging/release acceptance remain open. The 45-case aggregate now passes with rate-aware scheduling; server limits are unchanged. The original `messmaster` database was preserved; 47 migrations through 042 were rehearsed on a restored copy. No production deployment or live-checkout enablement occurred in this work.

| Work-package status | Count |
| --- | ---: |
| Accepted | 0 |
| In progress | 7 |
| Needs verification | 23 |
| Deferred | 5 |
| Total | 35 |

These counts describe parent work packages, not the number of working screens or implemented slices. Implemented code and passing tests can coexist with incomplete parent acceptance. Read the [execution record](PROGRESS.md) for individual slices and dated installation evidence.

## Earlier release baseline — 16 October 2026

The paragraphs below retain the earlier scope and historical hosted-installation observations. The local evidence above supersedes their local-runtime/browser status; it does not establish later hosted migration installation or certify the previously observed deployment.

### Available scope and open boundaries

The selected first pilot is fixed-period MessMaster. DineMaster and StayServe remain previews. Full MessMaster M1 is not accepted: session/cutoff/redemption and operator statements now have local implementation evidence in [fixed-pilot completion](../operations/FIXED_PILOT_COMPLETION.md), with migrations 035–038 pending actual-schema rehearsal/installation. Meal packs and member self-service remain excluded. Meal-pack policies remain deferred under DEC-02; MES-06 and MES-10 are requirements for that future approved scope. MES-16 is later M2 purchasing/costing work, not a meal-pack requirement.

The [checkout policy](../../apps/api/src/platform/subscriptions/releasePolicy.js) distinguishes configured test checkout from live checkout. MessMaster test keys can allow **test** checkout even when `MESS_PILOT_LIVE_CHECKOUT_ENABLED` is false. Live MessMaster checkout requires live credentials and explicit enablement. Restaurant/stay new checkout remains blocked. The flag is a safeguard, not evidence of release acceptance; no hosted flag or payment flow was verified in this snapshot.

Guest table ordering is implemented in the restaurant preview, with staff settlement; it does not establish guest online payment or device acceptance. Location closing protections exist; an obligation-checked archive workflow is implemented locally and depends on uninstalled migrations 036/037. A disabled destructive action is not equivalent to a finished lifecycle workflow. See the [audit remediation record](../audits/2026-10-16-remediation.md) for confirmed fixes and outstanding external credential rotation.

## What evidence proves

| Evidence type | Supports | Does not establish |
| --- | --- | --- |
| Mock/pure unit checks | Local validation, authorization branches, client/controller states | Real provider, browser/device or deployed integration behavior |
| Disposable native PostgreSQL harnesses | Actual SQL permissions, rollback and tested concurrency with controlled fixtures | Supabase configuration or deployed API/browser journeys |
| Dated hosted installation/catalogue verification | The specific recorded remote migration, fingerprints, privileges or read checks | Untested business-function calls, device acceptance or full production readiness |
| Recorded real browser/device/provider acceptance | Only the journey, environment and version actually exercised | Other journeys, devices or release profiles |

The repository contains native and hosted database evidence as well as mock tests. Calling all evidence “mock-only” is inaccurate. Conversely, successful database installation or large unit-test counts do not prove a deployed business journey. `NOT RUN` remains unverified; historical `PASS` belongs to its recorded version/environment. `production_certified: false` is not waived by any of these counts.

Owner-authorized public policies are now implemented; qualified legal review, external credential rotation, compatible deployment and applicable real-device/provider acceptance remain outstanding. The [68-finding disposition register](../audits/2026-10-16-findings.md) records fixed, partial, open and corrected findings. See [three-app deployment](../operations/APP_DEPLOYMENTS.md) and the [testing guide](../testing/README.md) before collecting acceptance evidence. No production, legal or payment acceptance is granted by this status page.

Bounded pilot work is now tracked in [MessMaster pilot acceptance](../testing/MESS_PILOT_ACCEPTANCE.md). `npm run test:pilot` selects 20 current cases; passing this owner-focused set does not close its explicitly listed staff/menu/report gates.

Hosted acceptance update (2026-10-31): real email confirmation and confirmed-account onboarding passed; pending approval persists after reload and blocks operational access. See `docs/testing/DEPLOYED_PRODUCTION_ACCEPTANCE.md`. This is partial evidence, not production sign-off.
