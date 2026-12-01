# Deployed production acceptance register

**Scope decision, 31 October 2026.** Build independent operational software for hotel, restaurant and mess owners. Remove QloApps integration and its deployment requirements. Hotel discovery and marketplace functionality are outside this scope. Historical PMS requirements are superseded by this decision. Native operational and financial workflows still require acceptance.

Updated 31 October 2026. This is the active testing scope requested by the user; the earlier 22-case milestone and completed local pilot are historical subsets, not the current stopping point.

## Stopping point

Verify every currently implemented workflow, permission boundary and business rule required in production against the deployed Vercel/Supabase environment. Reconcile local executable coverage, add hosted-specific coverage, fix failures, and obtain a clean final regression on an identified deployment. Save evidence and a release decision. No required case may be silently skipped or replaced by a weaker assertion. New product features remain outside this testing task; missing required production capabilities are blockers.

## Executable local-to-hosted parity

The initial parity inventory below contained 48 local cases and 47 transferable hosted cases. Three hosted account-lifecycle cases have since been added; use `npm run test:hosted -- --scope=all --list` for the current executable inventory. Recipient activation is explicitly excluded because the current test requires local automatic email confirmation; it remains a release blocker until a real hosted equivalent passes. Public-site tests are conditional on a separate website origin and are not included in these counts. Historical local runs had different counts/revisions; this inventory is not a claim that all 48 passed together.

The prior 22-case hosted subset has 20 distinct cases with passing evidence across runs. It is not a clean full-suite result. Run `npm run test:hosted -- --scope=all` only after entitlement and identity prerequisites are verified in the dedicated synthetic business. No customer database reset or production payment is part of this command.

| Test source | Workflow | Hosted evidence |
| --- | --- | --- |
| `navigation.spec.ts:21:3` | @smoke /messes opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /settings opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /team opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/today opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/members opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/plans opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/meals opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/dishes opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/attendance opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/dues opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /mess/reports opens the correct business screen | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/today opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/orders opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/tables opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/menu opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/inventory opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/kds opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/finance opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/reports opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/customers opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/reservations opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /restaurant/expenses opens the correct business screen | PASS 2026-10-31 targeted hosted navigation; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /room-service/today opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /room-service/rooms opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /room-service/orders opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /room-service/menu opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /room-service/delivery opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:21:3` | @smoke /room-service/folios opens the correct business screen | PASS targeted hosted run; final regression pending |
| `navigation.spec.ts:32:1` | @smoke unknown address offers a route back to the workspace | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:38:1` | @read attendance date navigation restores today | PASS recorded across earlier runs; final regression pending |
| `navigation.spec.ts:48:1` | @read plan modal cancel clears unsaved input | PASS recorded across earlier runs; final regression pending |
| `mess.spec.ts:11:1` | @write fixed membership: plan, purchase, partial/full collection, statement and renewal | PASS recorded across earlier runs; final regression pending |
| `restaurant.spec.ts:4:1` | @write restaurant reservation remains visible after reload | PASS targeted hosted run; final regression pending |
| `restaurant.spec.ts:16:1` | @write restaurant expense is recorded with its amount and vendor | PASS 2026-10-31 with bounded hosted waits; persisted content checked; final regression pending |
| `restaurant.spec.ts:30:1` | @write restaurant table creation persists its identity | PASS 2026-10-31 with bounded hosted waits; persisted content checked; final regression pending |
| `restaurant.spec.ts:40:1` | @write dish catalogue creation and search preserve recipe notes | PASS 2026-10-31 creation/search/persisted notes; final regression pending |
| `restaurant.spec.ts:56:1` | @write restaurant order: cart arithmetic, kitchen states, bill download and payment | PASS 2026-10-31 totals/kitchen/bill/payment/persistence/audit (2.2m); final regression pending |
| `inventory.spec.ts:4:1` | @write inventory: receive, consume, waste and persist exact stock | PASS 2026-10-31 exact stock/persistence/overdraw rejection/correction; final regression pending |
| `room-service.spec.ts:5:1` | @write room service: check-in, guest order, delivery, collection, checkout and revoked link | PASS on 2b52df1, full journey and revoked guest link (2.3m); final regression pending |
| `meals-locations.spec.ts:20:1` | @write meals: credit eligibility, unpaid denial, skip/attend, duplicate redemption and close | PASS on 2b52df1 targeted run; final combined regression pending |
| `meals-locations.spec.ts:141:1` | @write location: create, pause, resume, close and archive an empty test location | PASS recorded across earlier runs; final regression pending |
| `public-site.spec.ts:6:1` | @auth anonymous route guards preserve the owner session | PASS recorded across earlier runs; final regression pending |
| `team.spec.ts:5:1` | @write team: private invitation persists and revocation removes its usable link | PASS recorded across earlier runs; final regression pending |
| `team.spec.ts:28:1` | @write team: invitation rejects a different confirmed identity before and after revocation | PASS recorded across earlier runs; final regression pending |
| `finance-recovery.spec.ts:4:1` | @read finance: unavailable totals stay hidden until a real retry succeeds | PASS on 2b52df1, unavailable totals hidden and real retry succeeds; final regression pending |
| `menu-reports.spec.ts:5:1` | @read reports: displayed counts match the backend and failure recovers | PASS recorded across earlier runs; final regression pending |
| `menu-reports.spec.ts:35:1` | @write menu: dish selection, save, publish, lock and unpublish persist | PASS on 2b52df1 targeted run; final combined regression pending |
| `staff-access.spec.ts:28:1` | @auth @write team: recipient activation, scoped reads, role replacement and revoked session | BLOCKED: local auto-confirmation; hosted identity flow required |

## Production-only acceptance still required

| Area | Required evidence | Current state |
| --- | --- | --- |
| Signup/onboarding | Real registration, confirmation/resend, setup, approval and failed/retried setup | PARTIAL: real confirmation delivered and verified; login/setup/pending-approval persistence passed; approval and retry coverage pending |
| Account lifecycle | Recovery, password change, expired/revoked sessions, MFA expiry and factor removal | PARTIAL; owner MFA window verified, broader hosted coverage pending |
| Staff/tenant boundaries | Confirmed recipient activation, role replacement/revocation, second tenant and cross-location denial | PARTIAL; owner invitation/mismatch checks pass; hosted recipient test missing |
| Trial lifecycle | Start, one-time eligibility, expiry, denied paid access, extension request/admin approval | PARTIAL; start persisted; expiry/extension unverified |
| SaaS payments | Provider sandbox checkout, signature checks, duplicate/out-of-order webhook replay, cancellation/reconciliation | NOT VERIFIED; provider configuration required; no live charge authorized |
| Admin | Auth/MFA, approve/reject/suspend, directory/audit, support and cross-business restrictions | NOT VERIFIED; deployed admin surface/configuration must be checked |
| Restaurant/room service | All existing local journeys plus API/DB role/integrity cases | IN PROGRESS: both preview trials activated through UI and persisted after reload |
| Storage/realtime/integrations | Upload policy, private access, realtime subscriptions, enabled email/Telegram/printing | NOT VERIFIED; inspect actual configured services; never fabricate external success |
| Operational integrity | Exact migration version, RLS/grants, concurrency/replay, safe backup restore, scheduled workers, monitoring | PARTIAL migration evidence; do not run destructive local DB harnesses on hosted data |
| Public access | Production domain, deployment protection, routing, redirects, CORS, mobile/keyboard and public claims | NOT VERIFIED; preview remains protected; public website is separate |

## Evidence rules

Record deployment/commit, test name, expected UI and persisted result, rejection/retry cases, timestamp, tab/login count, and any provider/manual prerequisite. Store credentials/session traces privately; publish only sanitized evidence. Keep the owner session in the same Chrome tab. Role tests may temporarily restore isolated identities in that same tab without calling owner sign-out. Preserve pending mutations and never replay uncertain writes with new keys.

Trial preflight: DineMaster and StayServe free trials were activated through their hosted product cards and verified after reload. Cards still label both products previews; this does not authorize paid marketing. MessMaster reports billing unconfigured. Trial-extension request/admin approval was not found in the inspected subscription/admin code; record it as a capability gap, not a passed test.


### Expanded run checkpoint

DineMaster today/orders/tables/menu screens passed. Inventory navigation failed while the location gate remained at “Verifying location access”; 20 later cases did not run. Do not mark those unrun cases failed or passed. A separate real hosted recovery request returned HTTP 200 and the expected neutral UI confirmation, then restored the owner session: one tab, zero password sign-ins, 20.3-second run. Inbox delivery remains awaiting user confirmation; neither delivery nor password change is certified by the request result. The new lifecycle case increases the configured inventory beyond the initial 48-case snapshot above.

Expanded follow-up: six room-service screens and reservation persistence passed (7 passes). Expense creation displayed the expected amount, then full-load reload timed out; six later cases did not run. Restaurant/inventory/room-service reloads now wait for DOM readiness with all persisted-content assertions retained. Restaurant inventory still has unresolved location-gate evidence. Recovery-email receipt is still awaiting user confirmation.

Email checkpoint: user reported no recovery email. Read-only Auth lookup confirmed zero accounts for the supplied inbox. Recovery-request HTTP 200 therefore demonstrates anti-enumeration behavior only, not delivery. Register and confirm this controlled inbox before testing recovery. No email-provider defect is established by this result. Expense retest still failed waiting for its saved row; six independent transaction cases are running separately.

Real registration request passed in 35.8 seconds, one tab and zero password sign-ins; UI requested email confirmation. Generated account credentials are retained only in ignored private browser state. Inbox receipt/confirmation and onboarding remain pending. Table-creation navigation also failed before its Add Table control appeared; later transactions remain unrun.

### 2026-10-31 confirmed-account checkpoint

User confirmed receipt and completion of the registration email. Read-only Auth verification found one confirmed account. On deployed commit `6a5ccfa`, the confirmed-account browser case passed in 33 seconds: login, real business setup, pending-approval persistence after reload, and denial of direct member access before approval. One Chrome tab was retained; one intentional test-account password sign-in occurred and the owner session was restored without signing it out. Approval, recovery completion and the final complete regression remain outstanding. Private account details and credentials are excluded from this report.

Session-readiness investigation: recovery follow-up failed in owner restoration waiting for the full page `load` event; the next navigation attempt failed at the same wait in session preparation before exercising inventory. Both helpers now wait for DOM readiness while retaining account verification and UI assertions. Isolated session, preview-cookie, request-budget, TOTP and hosted-scope regression checks: 23 passed. Do not count the failed recovery run as delivery or recovery-completion evidence. Vercel project inventory returned only `mess` for the configured team; the separate admin UI is not yet deployed there.

After the session-readiness correction, all seven remaining restaurant navigation checks passed in 1.7 minutes: inventory, kitchen, finance, audit reports, customers, reservations and expenses. One tab; zero password sign-ins. Stable preview still resolves to READY deployment `dpl_9JpefgdmmbSZ4c98LJRHaDpNFVpL`. These passes establish screen rendering, not complete transaction coverage.

Recovery receipt update: user reports a password-reset email received at 11:42 a.m. and no new email during the latest attempt. Earlier delivery is confirmed by the user; correlation to the latest request, link validity and password-change completion are not verified. Do not classify the latest attempt as delivered.

Hosted latency evidence: after expense navigation timed out waiting for Record Expense at 20 seconds, read-only browser inspection showed the correct Daily Expenses screen with no alerts. Resource timings showed account context ~3.8 seconds and location read ~11.8 seconds, completing ~22 seconds after navigation. Hosted action/assertion waits now allow 45 seconds and default case duration 180 seconds; local 20/90-second limits remain unchanged. All business assertions remain required. This separates functional checks from the still-open loading-performance issue; a pass with longer waits is not a performance fix.

Transaction checkpoint: four cases passed together in 3.4 minutes: expense amount/vendor (25.5s), table identity (23.3s), dish creation/search/recipe notes (23.9s), and stock receipt/consumption/waste/exact persisted balances/overdraw denial/correction (1.9m). One Chrome tab, zero password sign-ins. Evidence: private `.local-db/hosted-transactions-measured-wait.log`. Hosted loading remains a performance issue; all content and persisted-state assertions passed.

Restaurant order journey passed in 2.2 minutes, including cart total, kitchen progression, PDF download, payment persistence and matching paid audit row. Room-service follow-up failed at full-load navigation of the private guest link before completing its business journey; no room-service pass is claimed. Both guest navigations now use DOM readiness with their existing access/content assertions retained. Private guest links must not be included in shared reports. Finance recovery was not run after that failure.

QloApps removal checkpoint, 31 October 2026. Removed the room-screen lookup, API endpoint/adapter, adapter tests, optional Compose inputs and environment example. Historical audit evidence is retained. Workspace production build passed with the existing large-chunk warning. Targeted product-route, guest-link and module-import checks passed, 29 tests. Source removal still requires deployment and hosted verification.

Room-service retest completed its business assertions but failed the browser-exception check on a DOM Range selectNode exception. The full case remains FAILED pending error-source investigation. Error capture now retains the stack in private test output. Finance recovery did not run after this failure. Standalone removal is committed as `2b52df1`, with deployment verification pending.

Standalone preview deployment `2b52df1` is READY as `dpl_4mRHfv9neevfCmMwZsuLTPkgwbe6`. Targeted room-screen and finance recovery verification is in progress. Earlier evidence remains attributed to the prior deployment until regression is complete.

Hosted standalone verification passed on `2b52df1`, two cases in 44.6 seconds. Rooms & stays displayed the native check-in form and no QloApps controls. Finance hid unavailable totals until a real retry succeeded. One Chrome tab and zero password sign-ins.

Full room-service acceptance passed on standalone deployment `2b52df1` in 2.3 minutes, one tab and zero password sign-ins. Check-in, anonymous guest order, delivery, collection, checkout and revoked-link rejection completed. The earlier selectNode exception did not recur. A clean final combined regression remains required.

Meal/menu run completed on `2b52df1`, two cases passed in 6.1 minutes. Meal eligibility, unpaid denial, attendance/skip, duplicate redemption and closure passed, followed by menu save/publish/lock/unpublish persistence. One tab and zero password sign-ins. Read-only hosted inspection found one confirmed platform administrator, matching the existing private test-owner identity. Admin deployment is being prepared at `/admin` in the same project.

Admin deployment preparation, 1 November 2026. The existing confirmed test owner is the sole platform-admin identity. Same-project `/admin` build and router base were added in `534ec2a`. Its first Vercel build failed because the deployment allowlist excluded the new build script. Narrow allowlist correction `3863ce3` is pushed and rebuilding. Combined local build and nested admin asset-path checks passed. Operator sign-in and guarded approval remain unverified until this deployment is ready.

Admin startup investigation, 1 November 2026. `/admin/` served HTML and assets but raised a React useState dispatcher exception. Dependency inspection found admin React 19.2.7 alongside hoisted react-hot-toast resolving React 19.2.4. Admin Vite configuration now deduplicates React and React DOM. Targeted admin production build passed. Commit `b796dd7` is being deployed for browser verification.

Admin checkpoint, 1 November 2026. React deduplication commit `b796dd7` is READY as `dpl_qffiCcNYLoJAuVr3g7K4i5wwV1SN`. The hosted login form rendered after reload without browser exceptions. Automated navigation/sign-in remains unresolved, with repeated navigation/CDP timeouts even after a graceful restart of the dedicated profile. No admin transition was performed. The latest read-only browser metadata command was not executed because automatic permission review timed out. User was asked which screen is visible.

Admin login checkpoint. Saved-credential form submission persisted an admin session, verified only as a boolean without token output. UI remained on `/admin/login` without an alert. Session adoption or route initialization remains unresolved. Admin approval is still unverified.

Admin auth fix `5ba79be` deployed READY as `dpl_HtcCgg2DQT1yRT82EnFTKMFL4eLH`. Deferred provider-session checks to a timer outside the auth callback and cleared pending timers on cleanup. Admin production build and existing client/session checks passed. Live verification remains incomplete because the retained browser timed out during reload even at navigation commit. Fresh-page sign-in and admin approval remain pending.
