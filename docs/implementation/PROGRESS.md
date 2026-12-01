# Implementation execution record

**29 October 2026 — agreed local pilot testing stopping point reached.** Final bounded browser run: **23/23 passed in 6.9 minutes, one tab, zero password sign-ins**. GO for demonstrations and the supervised local fixed-period MessMaster pilot; **NO-GO for hosted paid production** pending the separate release gates. Workspace build and 456 unit tests passed; lint debt is 308 errors/10 warnings. [Final report and evidence](../testing/PILOT_STOPPING_POINT_2026-10-29.md). Parent-package acceptance and production certification remain unchanged. Earlier entries below are historical checkpoints.


Codex, 8 October 2026. This records **executed implementation**, not a replacement plan or production certification. The business baseline, SRS, DEC register and release gates remain authoritative. The inherited dirty monorepo was preserved; there is no clean tagged release SHA. Evidence applies to this working-tree slice with migrations 029–032 and their recorded source, not an unrecorded future revision.

## 23 November 2026 — consistent workspaces, resilient UX and job separation

Delivered resilient UX and workspace scope isolation slices for **IMP-04** (PLT-03, PLT-04, PLT-05, PLT-06, PLT-11, NFR-08):

1. **Recoverable Error Boundaries (No White Screens):**
   - Implemented `ErrorBoundary` in `apps/workspace/src/components/common/ErrorBoundary.tsx`.
   - Protects application routes and main workspace content against unexpected render crashes.
   - Logs errors with token and credential sanitization (redacting bearer tokens).
   - Renders project-branded recoverable card with retry mechanism, return to products link, and login link.
   - Verified with 4 unit tests in `apps/workspace/src/components/common/ErrorBoundary.unit.test.tsx`.

2. **Query Cache Scope Isolation on Location Switch (PLT-05):**
   - Updated `AppLayout` in `App.tsx` so `scope` and `QueryClientProvider key` incorporate `activeMess?.id`.
   - Switching locations cancels and clears in-flight queries immediately, preventing delayed responses from Location A from populating Location B.

3. **Job Separation Across Operational Roles (PLT-06 / PLT-11):**
   - Implemented `filterNavigationByRole` and `isPathAllowedForRole` in `apps/workspace/src/platform/products/productNavigation.ts`:
     - **Kitchen jobs** (`chef`, `cook`, `kitchen`): constrained to kitchen operations across MessMaster (`Today`, `Meals`, `Attendance`), DineMaster (`Today`, `Kitchen`), and StayServe (`Today`, `Guest Orders`, `Delivery`).
     - **Cashier jobs** (`cashier`, `billing`): constrained to counter/billing/collection operations (`Members`/`Dues`, `Orders`/`Tables`/`Payments`, `Rooms & Stays`/`Folios`).
     - **Reception jobs** (`reception`, `frontdesk`): constrained to front-desk and guest stay operations.
     - **Floor staff**: constrained to service tasks.
     - **Owner / Manager / Admin**: full suite for active products.
   - Wired `Sidebar.tsx` navigation and `ProductBoundary.tsx` deep-link enforcement.
   - Verified with 16 unit tests in `apps/workspace/src/platform/products/ProductNavigationRoles.unit.test.ts`.

4. **Network Offline & Conflict Status Monitoring (NFR-08):**
   - Implemented `NetworkStatusBanner` in `apps/workspace/src/components/common/NetworkStatusBanner.tsx`.
   - Mounted globally in `AppLayout` to give visible offline alerts (`role="status"`) and reconnection confirmations.

5. **360px Touch Target and Focus Accessibility (NFR-08):**
   - Added global `:focus-visible` ring across all interactive controls.
   - Enforced `min-height: 44px; touch-action: manipulation;` on buttons and form elements.
   - Enhanced small-screen media queries (down to 360px) in `apps/workspace/src/index.css` (collapsed sidebar width 56px, container padding).

Verification:
- Full workspace unit suite: **43 files, 479 tests passed** (up from 41 files, 459 tests).
- Full API unit suite: **45 files, 1,197 tests passed**.
- `npm run check:demo`: **passed** (all 481 source files, 73 docs/170 SRS IDs, all unit tests, and 3 frontend TypeScript builds).

## 23 November 2026 — ownership transfer, role revocation, support access and platform telemetry

Delivered key missing foundation slices for **IMP-02**, **IMP-03**, and **IMP-11**:

1. **Ownership Transfer & Sole-Owner Protection (IMP-02 / IAM-04 / ACC-05):**
   - Prepared migration 045 (`database/migrations/045_ownership_transfer_and_revocation.sql`) implementing:
     - `protect_owner_profile()` trigger preventing deletion of any profile currently listed as `organizations.owner_id`.
     - `transfer_business_ownership(p_org, p_actor, p_new_owner)` RPC requiring current owner initiation, verified org membership, an active operating role at an organization location, and audit recording in `team_role_events`.
     - `revoke_team_role(p_org, p_actor, p_subject, p_mess)` RPC requiring owner authority, preventing self-revocation, removing location role grants, and auditing previous role IDs.
   - Exposed API routes in `apps/api/src/platform/team/team.routes.js`: `POST /api/team/transfer-ownership` and `POST /api/team/roles/revoke`, protected by `requireProductOwner` and `requireRecentMfa`.
   - Verified via 17 new API unit tests in `apps/api/src/tests/ownershipTransfer.unit.test.js` and 22 isolated native PostgreSQL assertions in `scripts/test-ownership-transfer-db.mjs` (added as `npm run test:ownership-transfer-db`).
   - Documented operational workflow, error matrix, and manual verification scenario in [docs/operations/OWNERSHIP_TRANSFER.md](../operations/OWNERSHIP_TRANSFER.md).

2. **Bounded Support Access & Append-Only Audit (IMP-03 / ADM-04 / ADM-05 / ACC-29):**
   - Prepared migration 046 (`database/migrations/046_support_access_and_audit.sql`) implementing:
     - `public.support_access_grants` table storing ticket reference (`ticket_ref`), explicit purpose, duration (5–240 min), allowed actions array, and default-deny flags for export (`can_export = false`) and financial mutations (`can_mutate_financial = false`).
     - `public.support_access_audit` append-only table recording all support action attempts, paths, actor/tenant IDs, and outcomes (`granted`, `denied_expired`, `denied_revoked`, `denied_unauthorized_action`, `denied_export`, `denied_financial`, `denied_tenant_mismatch`, `denied_actor_mismatch`).
     - `create_support_grant`, `revoke_support_grant`, and `verify_support_access` RPCs.
   - Implemented `apps/api/src/platform/security/supportAccess.js` with `verifySupportAccess` and `requireSupportScope` middleware.
   - Added support grant management endpoints in `apps/api/src/platform/admin/admin.routes.js`: `POST /admin/support-grants`, `GET /admin/support-grants`, `POST /admin/support-grants/:id/revoke`, and `GET /admin/support-grants/:id/audit`.
   - Added safe recovery policy preventing owner impersonation and preserving MFA-reverified channel requirements.
   - Verified via 15 unit tests in `apps/api/src/tests/supportAccess.unit.test.js` and 35 isolated native PostgreSQL assertions in `scripts/test-support-access-db.mjs` (`npm run test:support-access-db`).
   - Documented in [docs/operations/SUPPORT_ACCESS_AND_RECOVERY.md](../operations/SUPPORT_ACCESS_AND_RECOVERY.md).

3. **Platform Operations Telemetry & Backlog (IMP-11 / F0-11):**
   - Implemented `GET /api/admin/telemetry` in `apps/api/src/platform/admin/admin.routes.js` under `requireRecentMfa`.
   - Projects live database status (reporting failure honestly, not fake healthy), system uptime/memory/request metrics via `getMetrics()`, provider billing configuration mode, and payment webhook inbox backlog counts without leaking credentials or secrets.
   - Verified with 2 new unit tests in `apps/api/src/tests/admin.unit.test.js` covering successful reporting, secret omission, and database outage handling.

4. **Refund MFA Assurance Window Fix (IMP-10 / IMP-03):**
   - Mirrored the 900-second fixed assurance window from the verified factor timestamp in `apps/api/src/products/mess/refunds.js` before calling `transition_member_refund`. Verified against 25 assertions in `npm run test:member-refunds-db`.

Verification:
- Full API unit suite: **45 files, 1,197 tests passed** (integrated `ownershipTransfer` and `supportAccess` into `@hospitalityos/api` `test:unit`).
- Full workspace unit suite: **41 files, 459 tests passed**.
- `npm run check:demo`: **passed** (all unit tests and 3 frontend TypeScript builds).
- Native database suites: `test:foundation-db`, `test:native-db` (9 suites), `test:fixed-pilot-db`, `test:member-refunds-db`, `test:ownership-transfer-db`, and `test:support-access-db` passed.
- `npm run docs:check`, `npm run check:structure`, and `npm run check:repository` all pass.

Parent tasks IMP-02, IMP-03, and IMP-11 remain in-progress; hosted rehearsal/installation of migrations 045–046 and live acceptance remain required.

## 28 October 2026 — expanded current-implementation verification

Final outcome: 44 cases passed in the full run; the invitation case hit the global rate limit on its last reload and passed separately in 17.9 seconds after a local app restart. Both runs used one tab and zero password sign-ins. All 45 selected cases have split passing evidence; the aggregate command is not recorded as green. Workspace/API unit totals are 452/1,169. Remaining gaps and the rate-aware runner work are documented; no new features or deployment followed.

Continued the existing-feature suite through location creation/switching/pause/closing/archive, meal eligibility/participation/redemption, refund rejection/withdrawal/reconciliation, electronic-reference and committed-response-loss collection retries, invitations, anonymous route guards, and public desktop/mobile behavior. Fixed cold-session location preference loss, outdated closure wording, public menu state reset, incomplete test-business role fixtures, and a restaurant-expense date mismatch observed after India midnight. No hosted deployment or new feature work was started.

The [current implementation report](../testing/CURRENT_IMPLEMENTATION_TESTING_2026-10-28.md) is the authoritative evidence for this continuation, including the final browser outcome and unverified branches. Builds, source/type/unit/database checks are tracked separately from the still-failing workspace lint check. Parent package acceptance and production certification remain unchanged.

## 27 October 2026 — continued business-logic acceptance

Expanded the existing membership journey through overpayment denial, service cancellation, fee credit, refund request/reservation/attempt/return, reconciled statement and renewal; expanded inventory through overdraw rejection and a corrected withdrawal. Fixed stale success labels, misleading refund ledger/history content, second-level refund time entry, and the inventory form lock after a confirmed uncommitted shortage. Preserved uncertain write drafts and database constraints.

Final complete browser rerun: **39/39 passed in 3.9 minutes, one tab, zero password sign-ins, Chrome kept open**. Workspace unit suite: **449 passed**; API unit suite: **1,168 passed** (rerun with local socket access). Native database aggregate and fixed-pilot SQL suites passed. Workspace TypeScript passed. See the [acceptance report](../testing/LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md) for evidence and the [remaining work](PRODUCTION_READINESS.md) for unverified branches. Existing implementation acceptance continues; no new product features or production deployment were started.

## 27 October 2026 — local services, implementation review and single-tab acceptance

Current continuation: native PostgreSQL with genuine compatible Auth/PostgREST, a migrated restored rehearsal database (47 migration records through 042), and loopback API/workspace. The original development database remains preserved. Replaced the URL-only walkthrough with one persistent visible Chrome tab, real local MFA, assertions on business results, and session reuse across fixes/reruns.

Corrected identity-read throttling, unsafe fixture ownership updates and missing entitlement periods, local environment/CORS boundaries, misleading receipt/contract success text, audit query/error handling and product/inventory fallbacks that could bypass atomic server workflows. The final run passed **39/39 authenticated tests in 2.8 minutes**, reporting **one tab and zero password sign-ins**. Final audit-page visual inspection found correct paid transitions and zero console warnings/errors. Additional targeted regressions and TypeScript checks are recorded in the [saved report](../testing/LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md).

Evidence applies to working-tree changes based on `9cd99d4`, not a clean tagged release. [Remaining business flows and production gates](PRODUCTION_READINESS.md) are explicit: local Storage/Realtime, broader account/roles/meals/finance/concurrency/admin coverage, integrations/devices and hosted acceptance remain open. Parent statuses and `production_certified: false` are retained. No hosted rollout was performed. Earlier dated entries below remain historical evidence.

## Delivered slice: accounts and setup — IMP-01 / IMP-04

Implemented progressive Supabase-only signup → email confirmation → explicit resumable owner business setup → pending approval. Signup validates matched 12–128-character passwords and provides confirmation resend. Setup validates verified identity, bounded business fields, product, India/UTC timezone and billing contact; migration 029 snapshots them once and preserves them on retries. Staff/directory conflicts cannot merge identities or move membership. Context GET is read-only, outages are distinguished from invalid credentials, and stale account-switch results cannot adopt another account's setup/profile.

Current-password verification uses an isolated disposable Supabase client bound to the verified UUID/email, not the shared service client's auth state. Settings now uses the shared theme, saves real profile fields/password changes, reads recorded owner billing/timezone, and removes pretend-save/inert-role controls. No legacy/hardcoded login was added, no existing account was deleted, and no financial terms were rewritten.

Evidence: [setup operating guide](../operations/RESUMABLE_ACCOUNT_SETUP.md), [identity OpenAPI](../api/identity.openapi.json), API identity tests, workspace business-setup/registration/Settings tests, setup rollback SQL and concurrent setup checks. Migration 029 was rehearsed, installed and verified in Supabase project `axhuylprunsmngrmknwp`; verification identities always rolled back. Private provider credentials/connection data are not evidence artifacts.

Parent tasks remain **in-progress**: manual confirmation/recovery/account-switch journeys, invitation/browser acceptance, the full role/revocation/realtime matrix and transfer/identity-policy acceptance are still required. This slice does not certify IAM/PLT/F0 collectively.

## Follow-on slice: truthful business status and session refresh — IMP-01 / IMP-02 / IMP-04

Implemented shared eligibility messages for active, pending, legacy pending-approval, suspended, rejected and unknown states. Server denials no longer call every restricted business “pending approval”; only active businesses can pass the operational guard, and truthy non-boolean values cannot grant platform-admin authority. Customer routes keep restricted businesses out of operational/product-launch pages, retain account settings, offer only permitted setup and expose a verified **Refresh business status** action after review. There are no blanket promises of preview-product trials.

Replaced the workspace's store-trusting session restore with actor-bound confirmed identity/context checks, latest-identity verification, synchronous generation invalidation and SDK work outside Auth listener locks. Signout/account switching invalidates delayed context; token refresh rechecks membership rather than trusting the old store. Verification failure clears private state and shows a retry error, not old data or a false empty account. Identity/business/product caches are independently owned and obsolete caches are cancelled/cleared.

Evidence: `workspaceSession.unit.test.ts` exercises signout, switch, unmount, misbound/unconfirmed identity/context, late identity changes and outages; `PendingApprovalPage.unit.test.tsx` renders six honest states in Node; `businessAccess.unit.test.js` proves server denial/unknown/prototype-safe messaging. No new migration or financial rule is involved. This does not certify websocket/realtime revocation, owner transfer or every legacy channel, and audited admin rejection/legacy transitions are recorded separately below.

## Delivered slice: privileged client control — IMP-03 / IMP-11

Implemented recent-MFA protection for every platform-admin API and a TOTP enrollment/verification UI. The API verifies current identity, persisted administrator authority, a current verified factor and signature-verified actor-bound AAL/AMR; strictly younger-than-900-second MFA is required. Password-only, stale/future/malformed/wrong-actor evidence and provider outages fail closed. Directory data is not loaded before the gate. Secrets/codes remain ephemeral in the browser/provider; the business API receives only the normal bearer session.

Migration 030 supplies atomic approve/suspend/restore transitions, required bounded reasons, actor/key payload-bound replay, stale-state conflicts and append-only actor/target/time history. Identical retries cannot reapprove a subsequently suspended business; revoked/banned administrators cannot replay. Admin changes never touch payment or product periods. Legacy manual paid activation and unaudited business-ID mutation are server-disabled.

Directory search is server-side literal matching with deterministic bounded pagination and full matching-dataset status aggregates. A 251-business fixture proves the former first-200 limit no longer hides counts/records. Client requests reject stale responses; loading/error configuration is unknown, not a false empty/healthy state. The panel offers explicit review/reason and scoped recent history.

The new contact-search flow exposed a request-log privacy issue: raw URLs could log search emails or concrete guest/recovery tokens. Request logging and the structured request serializer now use declared route templates, never query strings or raw-URL fallbacks. Common structured password/session-secret fields are redacted. Public database-health failures now return a generic unavailable response. This is a focused hardening slice, not certification of every legacy console/provider log or the final retention policy.

Evidence: [privileged operator/security guide](../operations/PRIVILEGED_ADMIN_ACCESS.md), [admin OpenAPI](../api/admin.openapi.json), admin route/recent-MFA/client unit tests, migration-030 rollback fixture, native admin concurrency tests, real-schema rehearsal and installed verification. Supabase 030 is installed; existing approvals/roles/financial records were unchanged. Installed SQL must not be edited.

Parent tasks remain **in-progress**: owner/business-sensitive MFA, independently reviewed account recovery, time-limited tenant/ticket support grants, full audit export/denied-outcome audit, formal customer appeal/support UX, provider reconciliation, operational health and genuine revenue/support metrics. Directory totals include legacy/test records and are not paid-customer counts or MRR. No courtesy/payment bypass was added.

## Follow-on slice: audited application rejection — IMP-11

Installed forward migration 031 extends 030 without editing installed SQL or rewriting existing business decisions/history. New `pending` and legacy `pending_approval` applications support reviewed approval, rejection or suspension. Active businesses support suspension, not application rejection. Suspended/rejected businesses require a separate reviewed restoration. Unknown states fail closed. Every decision retains confirmed current platform authority, recent MFA at the API, bounded reasons, actor/key replay, organization locks and immutable audit. No action records a payment, cancels obligations or renews/resets a product period/trial.

The admin directory now exposes independent legacy-pending/rejected filters and full matching counts; buttons use the same explicit action matrix as API validation. Uncertain retries return their original receipt rather than reapplying old rejection/approval. Formal appeal/support tickets and complete audit export remain open work. Customer status/refresh preserves its existing privacy and restricted-route guards.

Evidence: API admin tests (46), original plus new rollback fixtures, both orders of approve/reject contention in disposable PostgreSQL, project-bound real-schema preflight/rehearsal/install/verify, frontend typechecks and focused changed-admin lint. Migration 031 is installed and immutable; remote fixture checks rolled back and existing decisions/financial records were unchanged. Manual end-to-end review remains **NOT RUN**, so IMP-11 remains in-progress, not accepted.

## Follow-on slice: task and worker location boundaries — IMP-02

Implemented current persisted location checks for all eight existing-resource task/worker mutation routes. Business membership alone no longer permits staff to edit/delete/assign/status a task or edit/delete/punch a worker at an unassigned location. Stored resource location controls the check; request-supplied context cannot override it. Task-board and own-task reads intersect current authorized locations, so creator/assignee identity cannot retain access after grant removal. Assignment checks active same-location workers with same-business profiles; menu generation verifies menu-week ownership before reading slots and reports persistence failure honestly. Worker cleanup restricts task unassignment to its own location. Missing/blank/consumer roles and inherited permissions cannot become operating grants.

Evidence: [staff authority matrix and manual checks](../operations/STAFF_LOCATION_AUTHORITY.md), [HTTP contract](../api/staff.openapi.json) and `apps/api/src/tests/staffScope.unit.test.js`. The new synthetic/mock suite has **53 tests**; full API unit suite passed **588 tests across 21 files**. The final focused staff/collection/operations-security run passed **114 tests** after the role-name normalization adjustment. Changed-file Node syntax checks, documentation/register validation (30 active documents, unchanged 123-requirement/35-task DAG), the 303-source structure check and bounded TypeDoc HTML generation passed. No SQL migration, remote database operation, new financial rule or client response-envelope change was needed; installed 029–031 remain untouched. Existing UI error paths consume the retained responses; browser/device verification remains NOT RUN.

IMP-02 remains **in-progress**. This is an HTTP location slice, not full least-privilege action, sole-owner/transfer, DB/RPC, job, export or realtime acceptance. Legacy deletion/credit/salary retention and atomicity, idempotent menu generation, full validation/pagination and privileged business MFA remain required before paid use. A complete release cannot accept these legacy mutation paths merely because the new scope checks pass.

## Follow-on slice: shared role guards and merchant-owner separation — IMP-02

Role/policy preflight now uses the same persisted business-owned/system location grants as resource checks. It fails closed on unavailable authority and requires one grant satisfying role and policy at the same location; foreign roles, consumer/blank roles and inherited wildcards cannot pass. It does not merge permissions or trust platform-admin status as merchant ownership. Actual resource checks remain mandatory, and policy evidence comes only from the permitted resource location. Customer product/billing/team owner checks now require persisted merchant ownership independently of platform status.

The legacy KDS status endpoint now checks the stored POS order's location and policy before its location-bound write. Global report sources, including the payment/invoice join, are filtered by current role-eligible locations; failed source reads cannot manufacture zero money. Dispatch staff reads, creation, assignees and status changes are destination-scoped. Expected-status/destination predicates detect competing updates, and same-status retry preserves completion time. Business owners retain read access to unscoped historical dispatches; mutation needs explicit review rather than guessed scope. No legacy screen or new sales capability was enabled.

Evidence: [operating authority matrix/manual checks](../operations/OPERATING_AUTHORITY.md), [HTTP contract](../api/operating-authority.openapi.json) and [source fingerprints/results](../testing/operating-authority.evidence.json). Two new mocked suites provide **53 tests** (26 guard, 27 route); the final API suite passed **641 tests across 23 files**. All fixtures are synthetic and no database/provider connection was made. No migration, role/permission backfill, price/expiry/refund policy or existing data changed; installed 029–031 remain untouched.

IMP-02 remains **in-progress**. This closes identified shared preflight and selected reachable HTTP scope gaps; it does not accept every action/alias, direct DB/RPC, realtime revocation, sole-owner/transfer, business MFA/support or retained directory/financial workflow. Legacy aggregate pagination/metric semantics and full dispatch state/idempotency/source controls remain open. Next implementation must inspect direct authenticated DB/RPC/realtime authority and retained directory/owner protections before granting complete ACC-05 or paid-release acceptance.

## Follow-on slice: guest order capability and anonymous-read proposal — IMP-02

Guest status and feedback require the signed token's persisted session/table/location, current active state, strict unexpired timestamp and current restaurant/business approval. Status projects only order ID/status/ETA; order queries carry all four authority predicates. Session/authority/persistence outages fail closed with explicit unavailable responses. Order quota remains a creation gate without suppressing reads. Feedback validates bounded input and the UI reports persistence failure honestly.

Guest tracking uses the minimal API with serial five-second polling after completion, no raw Supabase read/subscription, header-only capability, cancellation and late-response rejection on order/token changes. Transient failure shows last-known state without live ETA; permanent denial stops polling. The QR page uses the configured/production API origin.

The [forward SQL proposal](../../database/proposals/guest_order_access.sql) removes installed 009's anonymous whole-order read, revokes PUBLIC/anon table and column privileges and adds restrictive anonymous denial, preserving explicit staff/service privileges and publications. It is deliberately unnumbered until actual installed history/schema is checked. **No remote preflight, migration installation or data operation occurred; the live anonymous policy remains pending reviewed application.** Installed migrations 029–031 were not edited.

Evidence: [guest boundary/rollout/manual gaps](../operations/GUEST_ORDER_AUTHORITY.md), [HTTP contract](../api/guest-orders.openapi.json), [source fingerprints/results](../testing/guest-order-authority.evidence.json), 51 API and 18 client tests. Full API passed **692 tests/24 files**; workspace passed **164 tests/15 files** and bounded typecheck. Disposable socket-only native PostgreSQL passed **20 assertions**, including reproduction of the old exposure, table/column denial, actual-role queries, retained data/staff/service behavior, repeat application and protection against unexpected permissive policies/later grants. Sandbox startup failed before the approved native-test rerun passed; no external DB was contacted.

IMP-02 remains **in-progress**. Static-QR capability issuance, hashing/rotation, historical client session storage, feedback deduplication/moderation, legacy aliases, authenticated direct writes, service-definer RPC actor scope and existing realtime revocation/resync remain open. Local SQL denial does not establish hosted PostgREST/GraphQL/RPC or realtime event privacy. Paid production remains **not certified**.

## Follow-on slice: legacy RPC execution and guest replay — IMP-02

The existing QR order success-replay and unique-key fallback now reauthorize receipts against the current persisted session/table/location. They return the stored receipt without writes, deny foreign/missing/unlinked receipts with a non-disclosing conflict and expose verification failure honestly. Invalid retry keys and malformed RPC results fail before further disclosure/writes. Fresh success retains its envelope, request keys/history are not renamed, and the exceptional handler/logging was corrected.

The [unnumbered RPC proposal](../../database/proposals/legacy_restaurant_rpc_access.sql) restricts three legacy restaurant definer signatures to service execution, fixes search paths and restricts sequence resolution to the two expected public counters. Unexpected overloads/signatures and remaining inherited client privileges abort the transaction. Applying it invokes no business function or sequence reset and rewrites no financial/customer records. **Neither this nor the earlier anonymous-read proposal is numbered or installed. No remote preflight/application/data operation occurred.**

Evidence: [RPC authority/rollout](../operations/LEGACY_RPC_AUTHORITY.md), [partial source inventory](../testing/legacy-rpc.inventory.json), [HTTP contract](../api/guest-orders.openapi.json) and [fingerprints/results](../testing/legacy-rpc-authority.evidence.json). New replay suite: **29 tests**; full API: **721 tests/25 files**. Disposable native PostgreSQL: **40 assertions** executing actual historical 003a/003b/004b and the proposal, with actual browser/service-role calls, preserved pending order/price behavior, sequence shadowing/denial, inherited privilege rollback and signature review. Initial sandbox socket startup failed; approved local reruns passed and cleaned up their synthetic clusters.

Parent IMP-02 stays **in-progress**. Current service actor/tenant checks, same-session payload identity and session/order/count atomicity, legacy item/modifier scope, direct authenticated writes, static-QR issuance, retained owner/transfer and realtime revocation/resync remain open. Hosted RPC/actual-schema/browser/manual acceptance is NOT RUN. Installed migration files remain unchanged and paid production remains **not certified**.

## Follow-on slice: core table access and API-based staff feeds — IMP-02

Orders/KDS no longer subscribe to raw Supabase rows. They use current scoped APIs with no-store transport, serial ten-second polling, explicit Retry and no false Live/empty state. Adoption checks actual actor/business/location/grants/credential; disposal and scope/filter changes suppress late results. Pending state cannot attach old private rows to a new scope. Context changes remount retained local workspaces, and failed verification hides their data/actions. Other legacy dashboard/catalog/cache/financial semantics remain separate acceptance.

The [core SQL proposal](../../database/proposals/restaurant_core_server_access.sql) revokes direct browser table/column access and adds restrictive denial on orders, items, KOTs, sessions and status logs; it removes only those core tables from Supabase realtime publication. Inherited privileges, service privilege loss, unsafe role/table/publication layouts and public legacy RPC execution refuse deployment transactionally. PostgreSQL-version privilege names and full service column/table rights are checked. **The three SQL proposals are unnumbered/uninstalled; no remote state was read or changed. Installed migrations remain immutable.**

Evidence: [authority/rollout/manual gaps](../operations/RESTAURANT_CORE_AUTHORITY.md), [API contract](../api/restaurant-feeds.openapi.json) and [fingerprinted checks](../testing/restaurant-core-authority.evidence.json). New checks: **59 tests** (15 API, 31 row/controller/state, 8 context, 5 transport). Full API: **736/26 files**; workspace: **208/18 files**. Disposable native PostgreSQL: **55 assertions** executing actual historical 008/009 and the proposal, with real-role read/write denial, preserved service/records/unrelated streams and rollback gates. Initial socket denial and a column-privilege argument error were corrected before the final passing approved local run; no external DB/provider was contacted.

IMP-02 remains **in-progress**, with hosted installation/PostgREST/GraphQL/RPC and existing-channel/event revocation NOT RUN. The other 13 restaurant tables, shared tables, service actor checks, views/jobs/exports, ownership/retention/MFA and full UI/financial/schema acceptance remain open. Polling is not a certified revision-based realtime system. Paid production remains **not certified**.

## Follow-on slice: restaurant mutation action permissions — IMP-02

Seven core restaurant mutations now enforce the existing manage/kitchen/floor/billing/void policy at the actual stored resource location, before side effects. Staff/kitchen state-machine evidence is mandatory; target/reason/resource IDs are bounded, wildcard checks reject inherited/non-boolean values, and current ownership is independent of platform status. Scoped retries reauthorize. Payment detail failure no longer invokes a paid transition; order and related KOT/table/session queries carry location predicates. KDS now selects its missing location column and verifies the same-location parent before writes/synchronization.

Orders/detail feeds expose current location-filtered lifecycle actions, KDS separates read and write capability, and a shared-schema no-store selected-location capability read drives New Order controls. Missing/malformed hints do not generate mutation buttons; stale payment dialogs require the current row's paid action. Serial capability polling shares actor/credential cancellation checks. Actual authority remains server-side at submission.

Evidence: [scope, rollout and manual limits](../operations/RESTAURANT_ACTION_AUTHORITY.md), [HTTP contract](../api/restaurant-actions.openapi.json), [source fingerprints/checks](../testing/restaurant-action-authority.evidence.json). New coverage adds **135 tests** (109 API, 26 workspace). Full API passed **845 tests/28 files**; workspace passed **234 tests/20 files**. Node-rendered UI, controller and persistence mocks do not replace browser/native/provider acceptance. Exact bounded typecheck, lint and documentation results are recorded in the evidence. No schema/remote/data operation occurred; installed migrations through 031 are unchanged and the three SQL proposals remain unnumbered/uninstalled.

IMP-02 stays **in-progress**. Remaining restaurant aliases/config/financial permissions, direct DB/RPC/realtime, independent internal service actors, owner/retention/MFA, transactional order/payment/stock/audit integrity and manual/browser/provider acceptance remain open. Reusing existing policies is not approval of a new financial/void/refund policy. Paid production remains **not certified**.

## Verification record

The root readiness command runs sequentially, unit suites use one worker, and TypeScript/TypeDoc checks use a 384 MB heap cap; no automated browser, desktop/cursor control, load test or production build was run. Fixtures use synthetic `example.invalid` identities and an isolated socket-only native database; real-schema checks always roll back their fixtures and call no external email/payment providers. Native concurrency assertions deliberately use two database sessions; this is not a load benchmark or measured whole-laptop memory guarantee.

| Command / environment | Actual result | Scope / limits |
| --- | --- | --- |
| `npm run check:demo` / local source checks | PASS: **723 tests** (42 root, 146 workspace, 535 API), all three frontend typechecks, 301-source structure check | Unit/Node-rendered checks; no browser, provider or production build |
| Focused ESLint / changed workspace identity/Settings and admin files | PASS | No claim that unrelated legacy lint debt is eliminated |
| `npm run test:foundation-db` / disposable native PostgreSQL | PASS: signup retries, role/tenant denial, financial/lifecycle rollback and both-order races; audited access replay/competition and untouched subscription history | Low-memory local cluster, no Supabase connection; fixture cleanup only |
| Project-bound 029 preflight/rehearsal/install/verify / Supabase | PASS, installed | Initial rehearsal caught Auth `phone` name ambiguity/default service grants; fixed before installation. No retained fixtures or existing-data changes |
| Project-bound 030 schema preflight/rehearsal/install/verify / Supabase | PASS, installed | Real schema and 251-client assertions; fixtures rolled back, no prior approvals/history reconstructed |
| Project-bound 031 schema preflight/rehearsal/install/verify / Supabase | PASS, installed | Reviewed application rejection/legacy handling, replay/restoration and original immutable audit/financial guarantees; no retained fixtures |
| `npm run docs:check` and implementation coverage validation | PASS: 29 active documents, 170 defined SRS/ACC/DEC IDs; 123 requirements mapped across 35 tasks | All requirements retain one accountable task; OpenAPI references and dependency DAG checked; no acceptance granted |
| `npm run docs:build` / TypeDoc 384 MB | PASS: HTML generated at `docs/generated` | Generated handbook, not application compilation or acceptance |
| `npm run test:unit --workspace @hospitalityos/api` / current task-worker slice | PASS: **588 tests, 21 files**, including 53 new staff-scope checks | Sequential single-worker mocked/pure suites; no provider/database/browser acceptance |
| `npm run test:unit --workspace @hospitalityos/api` / shared-authority slice | PASS: **641 tests, 23 files**, including 53 new guard/route checks | Final source fingerprinted; mocked HTTP/persistence evidence, no real DB/provider/realtime acceptance |

Manual **NOT RUN**: inbox confirmation/resend/recovery/expired link, real authenticator enrollment/invalid code/15-minute expiry, slow account switching, end-to-end approval/suspension/customer denial, keyboard/mobile, actual payment delivery/refunds, deployment/restore/hardware acceptance. These require the user/operator; none is reported as passed by source inspection.

Additional manual check: keep a pending customer signed in, approve them in the admin panel with MFA/reason, then choose **Refresh business status** in the customer app. Expect the approved state and available product link without requiring a new account or manual database edit. Suspended/rejected/unknown states must not offer product launch or location setup; pending location setup remains governed by existing server controls. Test a delayed session response followed by signout/switch; no previous account's workspace should appear. The expiry/obligation-closeout policy question remains awaiting owner choice before dependent financial/access rules are implemented.

## Next dependency-ready implementation and release boundary

Continue the foundation rather than enabling preview-product sales: extend the task/worker HTTP slice into the remaining authority/channel matrix (IMP-02), including direct DB/realtime revocation and least-privilege/retained-directory controls; extend privileged controls/recovery (IMP-03), finish appeal/export and audited admin health (IMP-11), then implement retained member refund/correction/statement closeout (IMP-10/IMP-17) before archive (IMP-05). Imports, durable jobs, reconciliation, entitlement/closeout decisions, deployment/restore and remaining fixed-pilot packages remain in [TASKS.md](TASKS.md); their existing code must be verified, not assumed complete.

Financial pack/no-show rules, final prices/capacity, grace/expiry/security-closeout, communications costs/consent and legal/accounting/retention decisions remain their named DEC gates. No such decision was invented here. Demo/Mess fixed-pilot/full-M1/D1/S1 stopping conditions remain separate. **No production/sales signoff is granted by this record.**


## Business-integrity correction and guest acceptance follow-on — 9 October 2026

The subsequent business-journey review exposed eight defects that the earlier requirement mapping and permission-focused suites did not cover. They were reproduced with synthetic data before fixes. The [correction record](../operations/BUSINESS_INTEGRITY_FIXES.md) describes the payment/settled-order, table-reuse, QR pricing, legacy invoice, Active-filter, kitchen-lifecycle and guest post-payment fixes, and the negative/race regression evidence. Permission tests passing had not established these business invariants.

After those corrections, continued the dependency-ready IMP-02 guest/service boundary: acceptance, session binding and quota now share one transaction with payload-bound retry and concurrency/rollback checks. This is partial implementation shared with IMP-19/20/21/22 and existing billing responsibility; it does not complete parent packages or invent new DEC policy.

The forward restaurant-business-integrity SQL proposal is unnumbered/uninstalled; installed files through 031 remain unchanged. The updated API requires the proposal before deployment and has no unsafe legacy write fallback. The three earlier access proposals still need coordinated rollout. Local isolated tests are recorded in [fingerprinted evidence](../testing/business-integrity.evidence.json); a project-bound hosted read-only catalog preflight completed (including detection of the missing lifecycle CHECK values), while actual-schema execution rehearsal, rollout and manual acceptance remain NOT RUN. All parent acceptance/release boundaries remain open and paid production is not certified.

Final local verification for this correction: API **879 tests / 29 files**, workspace **240 tests / 21 files**, final focused compatibility **51 tests / 2 files**, and native PostgreSQL **27 assertions**, including real concurrent requests and rollback injection. Bounded workspace typecheck, focused new-client lint, structure (333 sources), and docs/register checks passed. Installed SQL fingerprints remain unchanged across all 36 files. The hosted read-only catalog check changed no records or schema.

The four restaurant proposals also passed a combined hosted DDL/schema/privilege-gate rehearsal in one transaction, followed by ROLLBACK. No business functions ran, no sequences advanced, and no customer/financial records changed. Permanent installation, compatible API/client deployment, hosted function/HTTP acceptance and manual journeys remain pending.


## Authorized restaurant database rollout — migration 032

On 9 October 2026 the owner approved proceeding after the four-proposal hosted rehearsal. Migration 032 now installs the guest-order access, legacy RPC, five core-table and business-integrity corrections in one transaction. This supersedes the earlier **uninstalled / pending rollout** statements above; earlier test results remain historical evidence for their recorded revisions.

The exact numbered artifact passed hosted rehearsal with in-transaction catalog verification and rollback, permanent installation, and independent read-only verification. Nine function bodies match the approved fingerprints; ten function authority/search-path checks, five core-table service/browser privilege checks, two enabled settlement triggers, both added columns and the expanded lifecycle constraint passed. Core publication membership is zero. All five service REST zero-row reads resolve. Retained row counts were unchanged under schema locks; no business functions, sequence advancement, repricing, backfill or fixture writes occurred. All original 36 installed SQL files remain unchanged; 032 is now immutable too.

The guarded deployment verifier has 19 passing refusal/operation tests. See [exact artifact, commands and results](../testing/restaurant-integrity-rollout.evidence.json) and [operating/recovery instructions](../operations/BUSINESS_INTEGRITY_FIXES.md). The provider registry is incomplete for manual migrations; installed feature markers and function fingerprints were checked instead of assuming registry completeness.

Hosted API/client deployment, live business-function/application-HTTP acceptance, existing-channel revocation and manual/device journeys remain **NOT RUN / unverified**. No application deployment was performed here. IMP-02 and all affected parent packages remain in-progress; paid production is **not certified**.


## Compatible restaurant application preparation

The subsequent proceed instruction advanced API/workspace deployment preparation. Fixed development-origin leakage across workspace HTTP clients and HTTP/private-IP table QR destinations. Production defaults to the hosted `/api`; shared URL validation and public-origin QR generation have 24 new regressions. All 264 workspace tests passed and the workspace production bundle/TypeScript checks succeeded with a 512 MB heap cap after the initial 384 MB attempt exhausted memory. Entry-point import (test mode, fetch forbidden), configured server-secret scan and structure/lint checks passed; see [artifact evidence](../testing/restaurant-application-preparation.evidence.json).

No hosting target/project association or credentials are available in this checkout; a target/URL clarification is pending. No hosted API/client deployment, browser/manual journey or production signoff is claimed. The root Vercel configuration serves the workspace/API only, not the separate website/admin applications. Migration 032 and its installed fingerprints remain unchanged.


## Existing API startup and image-upload corrections — 10 October

Removed automatic public bucket provisioning during API import, including its erroneous create-after-inventory-failure behavior. Storage setup is now a separate project-bound check/create operator command that refuses outages and existing-policy changes. Hosted processes use explicit environment configuration without private dotenv fallback; production/Vercel guest signing requires a stable key. Housekeeping timers no longer keep idle import-only processes alive.

Corrected the implemented dish-upload client/API mismatch: raw bounded image bytes now reach storage, MIME signatures are checked, object paths come from verified business identity plus a generated UUID, and storage failures cannot return success. The upload mount applies the same Mess/restaurant product gate as dishes. Existing base64 requests use the same validation; unsupported multipart uploads remain explicitly rejected.

See [operating contract and limits](../operations/API_STARTUP_AND_IMAGES.md) and [fingerprinted evidence](../testing/api-startup-images.evidence.json). API regressions passed 914 tests across 31 files, including 12 guest-key and 23 upload cases; 14 operator and four isolated production-startup checks passed. A legacy test timer stub was updated to represent Node's Timeout after the full suite exposed its numeric return value. No live storage, provider or database operation occurred; 032 remains immutable. Hosted deployment and manual acceptance remain unverified; parent tasks and paid certification remain open.


## Existing billing/order integrity follow-on — 12 October 2026

Closed status-only paid/confirmed bypasses, required current payment totals, reconciled split tender including tips, corrected receipt totals and organization scope, and refused unverified item reads. Staff creation/confirmation now use service-only atomic transactions for order/items/KOT/seating/audit; concurrent confirmation verifies one dispatch. Legacy monthly generation now uses canonical periods, complete member paging, exact database money and scoped serialized member/month transactions preserving issued invoices. Ambiguous history requires review. Sequence width preserves all digits beyond 9,999. Finance refreshes after interrupted batches and hides stale balances on failed reads.

Final local checks: **994 API tests / 34 files**, **282 workspace tests / 24 files**, **44 legacy invoice + 44 staff acceptance + 19 sequence native assertions**. Native races observe held database locks before releasing competitors; injected item/KOT/audit/seating failures leave no partial staff acceptance. Workspace TypeScript/production build passed at 512 MB; focused new/changed test lint and 353-source structure checks passed. An initial API run found a missing Express `res.set` fixture method; corrected before the passing full run. Native socket startup required scoped sandbox escalation; no hosted connection was used.

See [operating and rollout record](../operations/BILLING_AND_ORDER_ATOMICITY.md), [HTTP monthly contract](../api/legacy-billing.openapi.json) and [fingerprinted evidence](../testing/billing-order-atomicity.evidence.json). All **37 installed SQL files remain unchanged**. Three new unnumbered proposals remain **uninstalled**; do not deploy this API revision against migration 032 alone. Hosted actual-schema rehearsal, approved forward installation, API/client deployment and manual/device/recovery acceptance remain NOT RUN. No live business data or provider state changed.

This strengthens implemented flows without completing parent requirements or financial/release policy. Staff creation still lacks request-key deduplication after an ambiguous network response; inspect existing orders before resubmitting. Direct privileged invoice writes remain outside the monthly generator lock protocol. Existing full audit/stock/outbox/refund obligations remain in the plan. Next: target-catalogue preflight and coordinated forward rollout of these exact proposals, then compatible application deployment and scoped manual acceptance. Paid production remains **not certified**.


## Staff order retry protection — 13 October 2026

Closed the known staff-create retry gap recorded above. A required UUID request ID is persisted with the exact draft before sending; actor/business/location-scoped session storage preserves it through same-tab reload. The server commits a durable acceptance receipt in the same transaction as order/items/KOT/seating/audit. Concurrent exact retries return that original receipt; changed payloads conflict. A cancel-pending action serializes on the same key: it either retains a canceled-key record preventing delayed creation, or returns the order that already won. It never voids accepted food.

Pending controls block new creation until a verified result, survive feed errors, and reject stale actor/location/credential/mount responses. Verified acceptance survives storage-cleanup failures so an accepted cart cannot reopen as an apparently failed order. Independent review also added current-authority rechecks after the original-order lock wait, with native revocation regression checks.

Validation: **1,018 API tests / 34 files**, **340 workspace tests / 25 files** (52 new client tests and six additional rendered-control cases), and **138 focused native PostgreSQL assertions**. Workspace typecheck, focused client/test lint and 355-source structure checks passed. Current proposal/source fingerprints, production build and documentation results are recorded in [retry evidence](../testing/staff-order-retries.evidence.json). Previous evidence files remain historical snapshots rather than being overwritten.

Started rollout preparation with an independent **read-only hosted migration 032 verification**: nine function fingerprints, ten function authority checks, five core-table guards, two triggers, zero core publication rows and five zero-row REST reads passed. Initial sandbox DNS failure was followed by the approved network rerun. No new hosted functions were installed, no business operations ran and no customer rows were returned. All 37 installed local SQL files remain unchanged.

The existing **uninstalled** staff acceptance proposal now includes three service-only functions and its protected request table. The legacy invoice and sequence-width proposals remain pending. Older staff clients without request IDs must update together with the API after target-catalogue rehearsal/installation. Session storage does not recover a discarded tab or a different device; if its request identity is lost, reconcile recorded orders before recreating them. The server does not infer duplicate intent across different request IDs. See [operation/recovery instructions](../operations/STAFF_ORDER_RETRIES.md).

Next: preflight the actual catalogue for all three new artifacts, rehearse the exact combined forward SQL and verify privileges/retention, then perform the scoped installation and compatible API/client deployment. Hosting project/URL remains unresolved. Manual browser/device/printer, recovery and release signoff remain unverified. Parent requirements remain in progress; paid production is **not certified**.


## Billing/order hosted rollout preparation — 13 October 2026

Reproduced and fixed another implemented-flow authorization flaw: confirmation could wait for an order lock, outlive revocation of the staff member's permission, and still dispatch. Confirmation now rechecks after the order lock (including confirmed retries) and after seating/item locks before allocating a ticket. Fresh seated creation rechecks after the table lock before pricing or numbering. The native staff suite passes **163 assertions**, including five observed-lock revocation cases; the pre-fix regression failed by successfully dispatching after revocation.

Added a project-bound, fingerprinted preflight and rollback-only rehearsal operator. Independent review strengthened exact-cent numeric checks and complete trigger definitions. The first hosted preflight deliberately refused six unreviewed provider DDL hooks. Read-only source inspection and two independent reviews confirmed their relevant effects are transactional; their definitions, configuration, ownership and event tags are now pinned. No hook was disabled or changed.

Hosted preflight and combined rehearsal **passed**: 22 required tables, 121 columns, keys/relationships, trigger definitions, ten baseline functions/nine source fingerprints and five protected core tables. Within the rehearsal, all four new functions, replacement QR function and protected request table verified. DDL rolled back and a separate read-only query confirmed migration 032's original bodies and absence of new objects. No customer records were returned, business functions invoked, sequences advanced or persistent schema changes made. This is metadata/rehearsal evidence, not a retained-history audit or hosted business-flow acceptance.

See [current source fingerprints and commands](../testing/billing-order-rollout-preparation.evidence.json) and [operator instructions](../operations/BILLING_AND_ORDER_ATOMICITY.md). Previous retry/atomicity evidence remains historical; all 37 previously installed SQL files are unchanged. Permanent forward installation, compatible API/client deployment, manual/device/recovery acceptance and release signoff remain pending. Paid production is **not certified**.

Prepared **uninstalled migration 033** from the exact combined proposal body (numbered SHA `82a56014316bb98e8eff887947278ebbee7c40a7414beba38c8f4029b0a46ffd`). Its separate installer requires the exact fingerprint and repeats full baseline/result catalogue assertions inside the final transaction before commit. **59 preparation + 13 installation + 19 historical rollout tests pass**. The hosted numbered rehearsal also passed with both assertions, rolled back, and independently verified the old baseline. Permanent installation is ready for scoped owner approval; the earlier migration 032 approval does not extend to this new artifact. No application publication or production certification is implied.


## Authorized billing/order database installation — 13 October 2026

The owner's subsequent continue instruction authorized the exact migration 033 presented for approval. It is now **installed and independently verified** on `axhuylprunsmngrmknwp`, with SHA-256 `82a56014316bb98e8eff887947278ebbee7c40a7414beba38c8f4029b0a46ffd`. This supersedes earlier pending/uninstalled statements for the staff acceptance/retry, legacy invoice and sequence-width proposals; all earlier test reports remain historical snapshots.

The guarded installer repeated rollback rehearsal, validated the complete baseline and resulting catalogue inside the final transaction before commit, and reported `installed: true` and `catalogValidatedBeforeCommit: true`. Independent verification passed 14 function authority checks, 13 source fingerprints (including the replacement QR body), 22 required tables/121 columns plus the protected durable receipt table, five core-table guards, two settlement triggers, zero publication membership and six pinned provider DDL hooks. No business functions were invoked, customer rows changed, sequences advanced or backfill performed. All 37 earlier SQL files remain unchanged; migration 033 is now immutable.

See [installation artifact and verification evidence](../testing/billing-order-installation.evidence.json), [billing/order operator guide](../operations/BILLING_AND_ORDER_ATOMICITY.md) and [staff retry recovery](../operations/STAFF_ORDER_RETRIES.md). Current hosted checks must use the 033 verifier; the older 032 and preparation checks intentionally expect the previous QR body and absence of the new objects.

The owner delegated the hosting choice, and Vercel was selected to match the existing checkout configuration. Hosting connection, project association and public URL remain unresolved; compatible API/client deployment has **not** occurred. Hosted business-function/application-HTTP, browser/device/printer, recovery and release acceptance remain pending. The installation establishes database metadata and permissions, not those journeys. Parent packages remain in progress and paid production remains **not certified**.


## Vercel application preparation — 13 October 2026

The owner delegated hosting selection. Chose Vercel using the existing root workspace/API configuration, searched the available integration directory and suggested the Vercel connection. No existing project link, deployment login or public application URL is available in the checkout; connection remains pending. No provider account, paid plan or public deployment was created.

The host review caught an implemented image-upload mismatch: the application allowed 5 MiB, exceeding Vercel's documented 4.5 MB function payload ceiling. A shared limit now selects 4 MiB for both API startup and the Vercel browser build; standalone hosting retains 5 MiB. The picker and transport show the actual limit, and oversized images stop before fetch/storage. No storage bucket policy or legacy JSON parser limit changed.

Added a root deployment-input allowlist excluding private environment files, operator scripts/SQL, archives, docs and uploaded image files. Required runtime/workspace inputs passed local inventory checks; no files were uploaded. Focused verification passed **26 API + 14 client tests**, **four isolated production-startup tests**, and the Vercel-mode production build (**2,493 modules**). Focused lint, syntax, whitespace, 362-source structure and documentation/register checks passed. Initial sandbox subprocess failures passed after scoped escalation. See [fingerprinted deployment preparation](../testing/vercel-deployment-preparation.evidence.json) and [host configuration instructions](../operations/VERCEL_DEPLOYMENT.md).

Migration 033 remains installed and verified. The next external step is installing/connecting Vercel so its authorized team/project can be inspected and a preview deployed with private environment settings. Hosted application/manual/device/recovery acceptance and production signoff remain pending. Paid production is **not certified**.


## GitLab source and deployment workflow — 14 October 2026

The owner selected GitLab-origin Vercel deployments and requested repository preparation. This supersedes the earlier connector prerequisite: a chat connection is optional. The reviewed working tree now includes a secret-free GitLab pipeline, Node 24 selection, locked installs, a merge-request template, current host/environment instructions and a publication guard for recognized credential formats and private/generated paths. Production deployment remains tied to reviewed merges to the protected production branch; native Vercel Git builds do not automatically wait for GitLab CI.

Removed embedded credentials and credential logging from legacy/manual helpers. Private account exports, the personal provisioning helper, uploads and generated reports remain local and excluded. A privileged Supabase credential for the current project and a Razorpay test-key export were already present in earlier Git history. Their validity has not been tested; revocation/rotation if still valid and private consumer updates remain required before deployment. History was not rewritten and no credential was rotated automatically.

A fresh temporary copy installed **813 locked dependencies** without private environment files or existing node_modules. Verification passed **1,406 unit tests**, **105 isolated operator tests**, **five publication-guard tests**, **four network-forbidden startup tests**, structure/documentation/register checks, generated HTML, the **2,493-module Vercel build** and admin/website typechecks. All **38 installed SQL fingerprints** remain unchanged. Broad lint retains pre-existing failures and is not represented as passing. See [repository readiness evidence](../testing/gitlab-repository-readiness.evidence.json) and [GitLab/Vercel workflow](../operations/VERCEL_DEPLOYMENT.md).

The source is prepared for a feature branch and merge request. Remote CI, branch protections, credential rotation, preview verification and release acceptance are separate remaining steps. No application deployment or database mutation was performed. Paid production remains **not certified**.

The prepared source was pushed as `e4bc418` on `chore/gitlab-vercel-ready` and [draft merge request !1](https://gitlab.com/surajsurve4511/mess/-/merge_requests/1) was opened. GitLab's CI configuration validation passed. The first automatically triggered pipeline was not observed; an explicit API run [2947407480](https://gitlab.com/surajsurve4511/mess/-/pipelines/2947407480) then passed all four jobs: source/docs, unit tests, startup/operator guards and the Vercel-profile build/typechecks. GitLab now rejects direct pushes and force pushes to `main`, retains maintainer merge access, and requires a successful pipeline with skipped-pipeline merges disabled. These are verified remote settings, not merely instructions. The follow-up documentation commit records that source revision's results; no merge or application release has occurred.


## Public loading and restaurant ingredient/stock workflow — 14 October 2026

The owner supplied screenshots showing deployment `47dfdc7` ready at `mess-zeta-rust.vercel.app` and requested the missing restaurant ingredients/inventory workflow. The public catalogue now mounts eagerly on `/` and `/products`, without loading the authenticated application or displaying the unstyled product-bundle fallback. Restaurant navigation now includes **Ingredients & Stock**, with explicit ingredient creation and received/used/wasted stock recording scoped to the selected location. Existing restaurant subscription and verified actor/location guards remain enforced.

The legacy stock implementation performed non-atomic read/update/history writes and ignored database errors. Those mutation endpoints are retired; the new stock RPC updates the balance, ledger and durable retry receipt in one transaction, rejects insufficient stock and rechecks authority after lock waits. Ingredient history is retained instead of deleting linked recipe/stock/transaction rows. Browser drafts are persisted and read back before sending, are scoped by actor/business/location, and retry ambiguous responses with the same identity. Unknown stock and query errors are not presented as verified zero balances.

Verification passed **1,036 API + 349 workspace + 42 root unit tests**, **22 isolated PostgreSQL checks**, and the workspace production build. Prepared **uninstalled migration 034**, SHA `f802b9c9af7c19aa0155badf6e2b80b2b987a644ab69e5eb191e832d1eaa16ec`. The hosted rehearsal verified the installed 033 catalogue, validated new-object privileges in a transaction and ended in **ROLLBACK**. No stock function was invoked or customer stock modified. Permanent schema installation is awaiting scoped owner approval. See [inventory guide](../operations/RESTAURANT_INVENTORY.md) and [evidence](../testing/restaurant-inventory.evidence.json).

This covers manual restaurant ingredient/stock tracking, not unified finite-pool availability, automatic recipe deductions, units/yields/cost history or supplier accounting. IMP-10 and IMP-25 parent acceptance remain open. The supplied deployment screenshot establishes the published build's status, not hosted financial/security/manual release acceptance. Paid production remains **not certified**.

## Password recovery verification follow-on — 14 October 2026

Reviewed the execution record against the current source and selected the dependency-ready account/recovery portion of IMP-01 (IAM-01), with related IMP-04 UX and IMP-02 account-isolation safeguards. The latest inventory migration 034 remains awaiting scoped installation approval; this independent slice requires no database change.

The previous recovery watcher deferred generation invalidation until its next identity check, allowing an older result to enable Save after a new account event. It now invalidates synchronously, binds event-driven verification to the event's actor, rejects sessionless events and suppresses checks superseded by signout, cleanup or newer events. Initial listener events retain their actor binding. Missing/rejected sessions offer a fresh-email action; provider/network failures offer read-only verification retry instead of declaring an expired link. Existing restored verified-session support is retained.

Isolated synthetic verification: `node scripts/password-session.test.mjs` passed **12 tests**; the focused Vitest run passed **15 tests** (four rendered recovery notices plus eleven existing workspace-session regressions). The regular `npm run test:unit --workspace @hospitalityos/workspace` then passed **353 tests across 27 files**. Workspace TypeScript checking passed with a 512 MiB heap cap after the initial 384 MiB attempt exhausted memory. Changed identity-file ESLint, `npm run docs:check`, `npm run check:structure` (372 sources) and whitespace checks passed. Tests used no database, provider, email or browser. The notice suite is included in the regular workspace unit command.

See [recovery workflow and manual cases](../operations/RESUMABLE_ACCOUNT_SETUP.md#password-recovery-verification). Actual inbox, expired/used/cross-device links, device interaction, hosted redirects and independently reviewed privileged recovery remain **NOT RUN**. IMP-01/02/04 remain in-progress; this does not certify the complete account lifecycle or paid production. No remote mutation or application deployment occurred.

## Authorized inventory installation and pilot policy decisions — 14 October 2026

Suraj's goal instruction authorized enabling and verifying the prepared inventory migration before continuing pilot work. Rechecked the exact immutable artifact SHA `f802b9c9af7c19aa0155badf6e2b80b2b987a644ab69e5eb191e832d1eaa16ec` and repeated hosted rollback rehearsal after installed-033 catalogue verification. Initial sandbox DNS failure was followed by an approved network rerun. The exact project-bound keep-existing-data installation committed successfully on `axhuylprunsmngrmknwp`. Migration **034 is installed and immutable**; its prepared header and earlier preparation evidence are preserved as history.

A separate read-only verification rechecked 033 and both exact inventory function bodies, signatures, security-definer/configuration and effective execute privileges, plus all ten receipt columns, keys/restricted-delete references, RLS and effective table/column access. It returned no retained stock/customer records and invoked no business functions. The new verifier's **21 isolated synthetic tests** pass and are included in GitLab's operator-guard job. See [installation evidence](../testing/restaurant-inventory-installation.evidence.json) and [inventory workflow](../operations/RESTAURANT_INVENTORY.md). Hosted stock movements/manual journeys and deployment confirmation for inventory revision `1fa881a` remain NOT RUN.

Suraj subsequently delegated professional policy drafting and product decisions, asking for strict owner safeguards. [Pilot policies v1](../business/PILOT_POLICIES.md) records prospective purchased terms, manual evidence, owner-only recent-MFA financial approvals, liability-backed atomic refund reservation, uncertain-return reconciliation and complaint controls. Qualified DEC-11 review remains separate; existing purchases are unchanged, statutory remedies preserved, and no bank/provider payment is initiated. Current official legal sources were checked, including the future 1 January 2027 commencement of the announced 2026 e-commerce amendments. These are implementation decisions, not compliance/release certification.

Local follow-on validation passed `npm run docs:check` (42 documents, unchanged 123-requirement/35-task coverage), `npm run check:structure` (374 sources), operator syntax and whitespace checks, and `npm run check:repository` (five publication-guard tests, 740 candidate files). The publication scan's sandbox subprocess denial passed after the approved read-only rerun. No new application build/publication or hosted stock operation was performed.

Next pilot implementation: business-owner MFA and audited financial controls, then the policy-backed returned-refund/correction workflow and complete statements/closeout. Independent recovery, applicability/release evidence and operator-run acceptance continue alongside implementation readiness; no browser automation is authorized. Parent tasks remain unaccepted and paid production remains **not certified**.

## Business-owner MFA for team and fixed-financial actions — 15 October 2026

Implemented the next dependency-ready IMP-03/IAM-05 slice under the owner's policy delegation. All team requests, fixed-contract service cancellations and fee-credit approvals (including saved-request replays) now require current persisted merchant ownership, a current verified factor and the existing signed actor-bound MFA window strictly younger than 900 seconds. Password-only, stale/future/wrong-actor assurance, removed factors, platform-admin ownership substitution and verification outages deny before private team reads or sensitive RPC invocation. A credential-free security status binds the server window to actor and business.

Team, cancellation and credit forms mount only after server assurance. Explicit TOTP setup/challenge uses a shared injected authenticator helper also used by the existing admin app; verified/other-app factors are not removed, and raw provider errors are sanitized. Setup secrets/codes remain ephemeral. Synchronous generation invalidation, current actor/business checks and before/after identity checks reject obsolete results and stop an older verification from overwriting a newer credential. Expiry and tab resumption recheck the gate. Existing actor/resource-scoped cancellation/credit drafts survive gating and replay unchanged; a denial is not proof of an earlier rollback. Private platform requests use no-store transport with structured security failures.

Final isolated verification: **1,057 API tests/36 files** and **407 workspace tests/32 files**, workspace and admin typechecks, changed workspace/admin lint, Node syntax, whitespace, documentation/register, 386-source structure and publication checks (five tests, 755 candidate files) passed. Initial workspace lint found a render-time clock read and an unused exported helper; both were corrected. The admin check uses its workspace-selected compiler; the initial root-compiler invocation could not interpret the admin's TypeScript-6 deprecation setting. No schema change, remote/provider factor enrollment, browser, deployment or financial operation occurred.

See [operating policy and manual cases](../operations/BUSINESS_OWNER_SECURITY.md), [HTTP contract](../api/owner-security.openapi.json) and [fingerprinted evidence](../testing/business-owner-security.evidence.json). Compatible hosted API/client deployment, actual authenticator/device acceptance, remaining sensitive owner actions, complete audit/recovery/support and transaction-time assurance remain open. IMP-03 remains in-progress. Next financial implementation is the policy-backed refund reservation/returned-money ledger with full statements/closeout; no paid-production certification is granted.

## 16 October 2026 — FIXED-PILOT completion implementation

Implemented daily fixed-member meal windows, pre-cutoff participation, as-of preparation snapshots, bounded late admission and atomic redemption; staff-assisted paginated member statements; owner-MFA staff access closeout and obligation-checked archive; durable signed-payment inbox with leased retries and atomic payment application. Existing fixed attendance toggle/bulk routes cannot bypass redemption. Migration 036 promotes the existing manual-refund proposal; actual provider transfers remain excluded.

[Implementation and operation details](../operations/FIXED_PILOT_COMPLETION.md), [local evidence](../testing/fixed-pilot.evidence.json), and [API contract](../api/fixed-pilot.openapi.json) distinguish local validation from hosted acceptance. Migrations 035–038 are **not installed**. Actual-schema rollback rehearsal, hosted API/client deployment, external scheduler/alert delivery, real-email/device/provider acceptance, complete IMP-02 review and release policy/signoff remain pending. No parent work package or release gate is accepted. Deferred products were not expanded.

## 28 October 2026 — continued cleanup

Reduced workspace lint from 481 to 317 errors without disabling rules; 12 warnings remain. Fixed hook ordering, kitchen clock updates, obsolete business-tag results and audit-history reset; narrowed request inputs and caught failures. All 453 workspace unit tests and the production build pass. Browser pacing now has a separately timed fixture and recognizes new server windows. Complete browser verification is still being resolved; intermediate cooldown-timeout failures are not waived.

## 28 October 2026 — aggregate run and finance recovery

The complete 45-case browser command passed in 18.5 minutes, one tab and zero password sign-ins. Cooldown uses its own fixture timeout and honors the server window. Later finance error handling passed two targeted browser cases; the expanded suite has 46 cases. Finance now hides retained totals after failed reads and scopes queries by actor/business/location/date. Latest workspace units 456 passed, API units 1,169 passed, refund database checks 25 passed and workspace build passed. Lint is 312 errors/11 warnings. Further acceptance remains open; see the latest report and lint evidence.

## User-approved testing finish line

The user approved a bounded fixed-period MessMaster pilot acceptance phase for demonstrations and a controlled pilot. Its exit criteria are recorded in PRODUCTION_READINESS.md. Remaining work prioritizes workflow evidence, critical access gaps and business correctness; harmless lint debt and preview-product breadth do not expand this phase. Deliver an explicit go/no-go report and stop when the agreed gates are satisfied. Paid hosted release remains separate.

## Bounded pilot execution

Added `test:pilot` to select MessMaster owner, location, meal, financial, anonymous-access and team cases, excluding preview transaction suites. Added real-server confirmed-email mismatch rejection before/after invitation revocation; identity validation occurs before revoked-state validation, so this does not certify intended-recipient revocation. Fixed-pilot isolated PostgreSQL suite passed again, including contract overlap, scoped collection, tenant denial, closeout and staff-revocation races. The bounded acceptance matrix retains explicit staff and menu/report gaps.

Bounded pilot result: **20/20 passed in 6.2 minutes**, one visible Chrome tab and zero password sign-ins. Evidence saved under docs/testing/evidence. Recipient/staff lifecycle and pilot menu/report acceptance remain open; no final controlled-pilot sign-off or deployment is claimed.

## 23–24 November 2026 — Foundation Slices: Ownership Transfer, Support Access, Workspaces UX, and Safe Restore (IMP-02, IMP-03, IMP-04, IMP-05, IMP-10, IMP-11)

### 1. Ownership Transfer and Explicit Team Role Revocation (IMP-02)
- Added migration `045_ownership_transfer_and_revocation.sql` providing atomic `transfer_business_ownership` and `revoke_team_role` RPCs with row-level locks, sole-owner protection trigger `protect_owner_profile()`, and immutable audit logs in `ownership_transfer_logs`.
- Implemented API endpoints `POST /api/team/transfer-ownership` and `POST /api/team/roles/revoke` with MFA assurance validation.
- Validated via 17 unit tests in `apps/api/src/tests/ownershipTransfer.unit.test.js` and 22 native PG assertions in `scripts/test-ownership-transfer-db.mjs`. Operational guide: [OWNERSHIP_TRANSFER.md](../operations/OWNERSHIP_TRANSFER.md).

### 2. Privileged Support Access and Recovery Audit (IMP-03 / IMP-10 / IMP-11)
- Added migration `046_support_access_and_audit.sql` with time-bounded support grants (`support_access_grants`) and append-only audit log (`support_access_audit`).
- Implemented `verify_support_access` RPC and Express middleware `apps/api/src/platform/security/supportAccess.js`.
- Implemented `/admin/support-grants` and `/admin/telemetry` endpoints.
- Validated via 15 unit tests in `apps/api/src/tests/supportAccess.unit.test.js` and 35 native PG assertions in `scripts/test-support-access-db.mjs`. Operational guide: [SUPPORT_ACCESS_AND_RECOVERY.md](../operations/SUPPORT_ACCESS_AND_RECOVERY.md).

### 3. Product Workspaces, Error Boundaries, Network Status & Job Separation (IMP-04)
- Implemented accessible, theme-consistent `ErrorBoundary.tsx` sanitizing tokens/secrets and preventing white-screen crashes.
- Implemented `NetworkStatusBanner.tsx` for real-time offline alert (`role="status"`) and reconnect feedback.
- Enforced query cache cancellation and invalidation on location switch across `App.tsx`.
- Enforced job separation via `filterNavigationByRole` and `isPathAllowedForRole` across kitchen, cashier, reception, and floor roles with accessible restricted-access boundary cards.
- Global 360px touch targets (`min-height: 44px`) and `:focus-visible` ring across interactive controls.
- Validated via 16 unit tests in `ProductNavigationRoles.unit.test.ts` and 4 unit tests in `ErrorBoundary.unit.test.tsx`. Operational guide: [PRODUCT_WORKSPACES.md](../operations/PRODUCT_WORKSPACES.md).

### 4. Location Archive Lifecycle, Checklist Obligations, and Safe Restore (IMP-05)
- Added migration `047_location_restore_lifecycle.sql` defining immutable `location_restore_receipts` table, relaxing state transition constraint to permit `'archived' -> 'active'`, and creating `restore_archived_location` RPC.
- Enforced the Non-Resurrection Invariant: restoring operational availability never resurrects cancelled contracts, checked-out stays, expired table sessions, or revoked staff roles.
- Enhanced `ClosureChecklistPanel.tsx` and `LocationArchiveControls.tsx` with actionable blocker links to corresponding workspaces and restore controls when archived.
- Added API endpoint `POST /api/messes/:id/restore` with owner checks, MFA assurance, and idempotency replay.
- Validated via 7 unit tests in `apps/api/src/tests/locationRestore.unit.test.js` and 34 native PG assertions in `scripts/test-location-lifecycle-db.mjs`. Operational guide: [LOCATION_RESTORE_AND_LIFECYCLE.md](../operations/LOCATION_RESTORE_AND_LIFECYCLE.md).

### 5. Safe Imports, Opening Balances and Formula-Neutralized Exports (IMP-06 / PLT-10 / FIN-01 / ACC-08 / NFR-07)
- Created shared data-transfers contract `@hospitalityos/contracts/data-transfers` with formula injection neutralization (`sanitizeCsvCell`), bounded RFC 4180 parsing (`parseCsvContent` with 2 MB and 2,000 row limits), and Zod validation schemas.
- Prepared migration `048_data_imports_and_exports.sql` with staged import preview tables (`data_import_batches`, `data_import_rows`), atomic `commit_member_import_batch` RPC enforcing DEC-13 opening balance cutover dates and zero automated customer messaging (PLT-10), 1-hour expiring export tokens (`data_export_jobs`), and append-only audit trail (`data_export_audit`).
- Implemented API services and routes at `/api/data-transfers`: `POST /preview`, `POST /commit` (requiring MFA assurance), `GET /batches/:id`, `POST /export`, and `GET /exports/download/:token` with streaming formula-neutralized CSVs and deterministic cursor pagination (`ORDER BY id ASC LIMIT 500`).
- Implemented accessible UI `DataTransferControls.tsx` in `apps/workspace/src/platform/dataTransfers/` integrated into `MessReportsPage.tsx` supporting dataset exports and staged member imports with conflict resolution.
- Validated via 18 unit tests in `apps/api/src/tests/dataTransfers.unit.test.js`, 5 unit tests in `DataTransferControls.unit.test.tsx`, and 28 native PG assertions in `scripts/test-data-transfers-db.mjs`. Operational guide: [DATA_IMPORTS_AND_EXPORTS.md](../operations/DATA_IMPORTS_AND_EXPORTS.md).

### 6. Entitlements, Trial Lifecycle, Expiry and Obligation Closeout (IMP-07 / SUB-01 / SUB-02 / SUB-05 / SUB-11 / DEC-03 / DEC-04 / DEC-05 / ACC-06 / ACC-09 / ACC-11)
- Created shared entitlement contracts `@hospitalityos/contracts/entitlements` providing authoritative server-side `evaluateProductEntitlement` with tamper-proof state derivation (`trial_active`, `trial_expired`, `active`, `renewal_failed`, `period_expired`, `cancelled_pending_end`, `cancelled_effective`, `suspended`, `rejected`, `pending_approval`) and explicit capability projection (`canReadHistory`, `canCloseoutObligations`, `canCreateCommitments`).
- Enforced DEC-04 unapproved grace boundary: zero renewal grace granted by default (`graceDeadline: null`).
- Prepared migration `049_entitlements_and_closeout_lifecycle.sql` introducing append-only immutable `product_trial_grants` table with `reject_trial_grant_mutation` trigger ensuring strictly one 14-day trial per organization/product forever (`TRIAL_ALREADY_USED`).
- Implemented `start_product_trial` RPC enforcing organization active status (rejecting `BUSINESS_SUSPENDED` and `ORG_NOT_ACTIVE`), immutable trial grants, and status updates.
- Updated mutating procedures `record_member_collection`, `issue_member_credit_note`, and `member_refund_authority` to enforce the Existing-Obligation Closeout Invariant (SUB-05 / DEC-05): pre-existing invoices can be collected and refunds/credits issued after subscription expiration (`isCloseout: true`), while security suspension strictly denies all operations with `COLLECTION_ACCESS_DENIED`, `CREDIT_ACCESS_DENIED`, and `REFUND_ACCESS_DENIED`. Added `check_product_entitlement` SQL helper.
- Guarded API routes in `apps/api/src/platform/subscriptions/products.js` with `requireProduct` evaluating entitlements, permitting history reads (`GET`) and obligation closeouts (`isCloseout: true`), and blocking new commitments (`create_fixed_member_contract`, etc.) with `402 PRODUCT_EXPIRED` / `402 TRIAL_EXPIRED`.
- Validated via 17 unit tests in `apps/api/src/tests/entitlements.unit.test.js`, 23 unit tests in `productRoutes.unit.test.js`, and 22 native PG assertions in `scripts/test-entitlements-db.mjs` (`npm run test:entitlements-db`). Operational guide: [ENTITLEMENTS_AND_CLOSEOUT.md](../operations/ENTITLEMENTS_AND_CLOSEOUT.md).

### 7. SaaS Payment Lifecycle, Reconciliation, and Mode Isolation (IMP-08 / SUB-03 / SUB-04 / SUB-06 / SUB-10 / INT-04 / ACC-09 / ACC-10 / ACC-11 / ACC-26 / DEC-03 / DEC-04 / DEC-05 / DEC-11)
- Prepared migration `050_saas_payment_reconciliation_and_mode_isolation.sql` defining dedicated `saas_invoices` table ensuring platform revenues and merchant diner/guest collections never share tables, accounts, or ledger sequences (SUB-10 / ACC-26).
- Added `saas_subscription_orders` table recording outbound checkout order intent prior to external network calls, preventing duplicate provider subscriptions on network timeouts (SUB-04 / INT-04).
- Enforced strict database-level test/live mode isolation in `claim_product_checkout` and `apply_product_payment_event`: rejects test events on live subscriptions with `TEST_EVENT_CANNOT_ACTIVATE_LIVE` and rejects mode switching on active subscriptions with `MODE_SWITCH_FORBIDDEN` (SUB-10 / ACC-09).
- Added deduplicated webhook processing and out-of-order event protection: replayed events return `duplicate: true` idempotently without duplicate invoicing; older failure events cannot roll back an active subscription.
- Implemented three-state cancellation tracking (`cancellation_requested_at`, `cancellation_confirmed_at`, `cancellation_effective_at` with `cancel_at_period_end = true`) in `request_subscription_cancellation` and `confirm_subscription_cancellation` RPCs (SUB-06 / ACC-11).
- Implemented fresh purchase restart workflow (SUB-06): when a subscription is cancelled and effective, restarting via `claim_product_checkout` clears the old provider ID, archives it into `previous_provider_subscription_ids`, increments `restart_count`, and creates a fresh checkout claim rather than reusing an invalid provider object.
- Added API endpoints in `billing.routes.js`: `GET /invoices`, `GET /invoices/:id`, `GET /reconciliation`, with pure validation in `paymentSecurity.js` (`detectProviderMode`, `validProviderInvoice`).
- Validated via 10 unit tests in `apps/api/src/tests/saasPayments.unit.test.js` and 27 native PG assertions in `scripts/test-saas-payments-db.mjs` (`npm run test:saas-payments-db`). Operational guide: [SAAS_PAYMENTS_AND_RECONCILIATION.md](../operations/SAAS_PAYMENTS_AND_RECONCILIATION.md).

### 8. Packages, Metering, Capacity Guards, and Plan Change Boundaries (IMP-09 / SUB-07 / SUB-08 / SUB-09 / ACC-12 / DEC-03 / DEC-04 / DEC-11)
- Authoritative versioned package catalogue (`@hospitalityos/product-catalogue`) specifying explicit units (`mess`: members, `restaurant`: tables, `room_service`: rooms), integer paise pricing, and strict capacity limits (Starter: 150 members, 30 tables, 30 rooms, 1 location; Pro: 500 members, 100 tables, 100 rooms, 3 locations).
- Prepared migration `051_packages_metering_and_capacity_guards.sql`:
  - `guard_location_capacity` trigger on `public.messes` blocking location additions beyond plan limits with `LOCATION_CAPACITY_EXCEEDED`.
  - Atomic, race-safe `restaurant_add_table` RPC locking parent organization `FOR UPDATE` to serialize concurrent requests for the final available slot and rejecting over-quota allocations with `TABLE_CAPACITY_EXCEEDED` (SUB-08 / ACC-12).
  - Occupied resource guards on disabling/deleting: `guard_occupied_table_disable` preventing disabling/deleting a restaurant table while marked `occupied` or having active unfulfilled orders (`TABLE_OCCUPIED_CANNOT_DISABLE`), and `guard_occupied_room_disable` preventing deletion of rooms with checked-in guest stays (`ROOM_OCCUPIED_CANNOT_DISABLE`) (SUB-09).
  - Explicit capacity count definitions (SUB-09): `get_organization_active_member_count` counting distinct members with paid or credit-approved contracts with `ends_on >= CURRENT_DATE` without active cancellation record (`member_contract_cancellations`), with temporary leaves counting towards capacity and expired/unpaid contracts excluded.
  - Updated `create_fixed_member_contract` locking organization row `FOR UPDATE` and blocking non-renewal purchases exceeding member capacity with `MEMBER_CAPACITY_EXCEEDED`.
  - `preview_plan_change` RPC blocking downgrades when active usage exceeds target capacity with `CURRENT_USAGE_EXCEEDS_CAPACITY` or when locations exceed target limits with `LOCATION_COUNT_EXCEEDS_CAPACITY`, requiring resource resolution prior to execution and setting `effectiveAt: 'cycle_end'` without invented proration.
- Updated API routes: `POST /tables` in `staff.routes.js`, `POST /` in `locations.routes.js`, and `POST /plan-change-preview` in `billing.routes.js`.
- Validated via 5 unit tests in `apps/api/src/tests/packagesMetering.unit.test.js` and 35 native PG assertions in `scripts/test-packages-metering-db.mjs` (`npm run test:packages-metering-db`). Operational guide: [PACKAGES_METERING_AND_CAPACITY.md](../operations/PACKAGES_METERING_AND_CAPACITY.md).

### 9. Immutable Money Ledger, Corrections, and Actual Refunds (IMP-10 / OPS-04 / OPS-05 / OPS-06 / OPS-07 / OPS-08 / FIN-01 / FIN-02 / F0-09 / ACC-20 / ACC-26 / DEC-07 / DEC-11)
- Shared Finance Contracts (`@hospitalityos/contracts/finance`):
  - `reconcileTenderSplits(totalPaise, splits)` enforcing exact integer paise summation (`sum(tender.amountPaise) === totalPaise`), rejecting fractional currency, negative values, and split sum mismatches (`SPLIT_SUM_MISMATCH`).
  - `PAYMENT_EVIDENCE_TYPES`: `['provider_verified', 'manual_upi', 'manual_card', 'manual_bank', 'cash_handed']`.
  - `paymentReversalInputSchema` & `paymentReversalReceiptSchema` enforcing negative reversal amount and linked original payment pointers.
  - `BILL_RECEIPT_DISCLOSURE`: standard required disclaimer stating commercial Bill / Receipt status without uncertified GST claims (OPS-08 / DEC-11).
- Updated `apps/api/src/lib/billGenerator.js` to render `BILL_RECEIPT_DISCLOSURE` on all generated customer receipts (OPS-08 / DEC-11).
- Prepared migration `052_immutable_money_ledger_and_reconciliation.sql`:
  - Reversal-compatible `guard_fixed_invoice` allowing transition of invoice status back from `paid` to `partial` or `generated` upon payment reversal.
  - Reversal-aware `member_invoice_amounts` and `record_member_collection` permitting valid negative reversal rows with `reversal_of IS NOT NULL`.
  - `evidence_type` and `reversal_of` columns on `public.payments`.
  - Append-only `public.payment_reversals` table with `retained_payment_reversal` trigger (`RECEIPT_IMMUTABLE`).
  - Atomic `record_payment_reversal` RPC locking invoice `FOR UPDATE`, checking caller authority, appending linked negative payment entry, rolling back invoice status, preventing double-reversals (`PAYMENT_ALREADY_REVERSED`), and returning idempotent receipts on replay.
  - `get_payment_reconciliation_queue` RPC returning duplicate payment references, unsettled refunds, and overpayment liabilities (`memberCreditPaise`).
- Updated API routes in `apps/api/src/products/mess/billing.routes.js`: added `GET /reconciliation` and `POST /payments/:id/reversal` with owner and recent MFA assurance.
- Validated via 13 unit tests in `apps/api/src/tests/immutableMoneyLedger.unit.test.js` and 22 native PG assertions in `scripts/test-immutable-money-ledger-db.mjs` (`npm run test:immutable-money-ledger-db`). Operational guide: [IMMUTABLE_MONEY_LEDGER.md](../operations/IMMUTABLE_MONEY_LEDGER.md).

### 10. Platform Owner Console, Scaled Directory, Operations Telemetry, and Subscription Reporting (IMP-11 / ADM-01 / ADM-02 / ADM-03 / ADM-04 / ADM-06 / ADM-07 / ACC-28 / ACC-29 / DEC-03 / DEC-05 / DEC-06 / DEC-12)
- Prepared migration `053_platform_telemetry_reporting_and_courtesy_grants.sql`:
  - Explicit test/demo tenant isolation with `is_test BOOLEAN NOT NULL DEFAULT false` column on `public.organizations`.
  - Immutable, time-bounded courtesy access grants table `public.courtesy_grants` with `guard_courtesy_grant_immutability` trigger (`RECEIPT_IMMUTABLE`).
  - Added `is_courtesy` and `courtesy_grant_id` tracking on `public.product_subscriptions`.
  - Atomic RPC `grant_courtesy_access` granting reasoned, bounded access (1 to 30 days) and activating subscription tier without generating payment records.
  - Atomic RPC `revoke_courtesy_access` revoking active courtesy grant and terminating period.
  - Authoritative reporting procedure `admin_platform_reporting` computing full-dataset activation, paid conversion, paid MRR, overdue collections, cancellations, and support load with explicit numerators and denominators (`{ numerator, denominator, ratePercentage }`), strictly excluding test/demo organizations and courtesy grants from paid revenue (ADM-07 / ACC-28).
  - Scaled single-statement directory query `admin_business_directory` supporting >200 tenants with whole-dataset totals and `is_test` tagging (ADM-01 / ACC-28).
- Updated Express routes in `apps/api/src/platform/admin/admin.routes.js`:
  - `GET /telemetry`: enhanced to distinguish configured vs verified working provider integration (`verifiedWorking`), compute oldest unresolved backlog age (`oldestUnresolvedIssueAgeMinutes`), expose failed background data transfers, report verified backup status, and evaluate honest incident state (`operational` / `degraded` / `outage`) without false green defaults (ADM-03 / ADM-06).
  - `GET /reporting`: serves validated platform subscription and commercial metrics (ADM-07 / ACC-28).
  - `POST /organizations/:id/courtesy-grant`: creates reasoned time-bounded courtesy grants (ADM-04 / ACC-28).
  - `GET /courtesy-grants` and `POST /courtesy-grants/:id/revoke`: manages courtesy grants lifecycle.
- Updated Admin Client UI in `apps/admin/`:
  - `DashboardPage.tsx`: mounted Platform Operations & Integration Health card, Subscription & Growth Metrics panel with transparent denominators, and `[TEST / DEMO]` badges on client directory table.
  - `api.ts`: typed client SDK methods for telemetry, reporting, and courtesy access grants.
- Validated via 52 unit tests in `apps/api/src/tests/admin.unit.test.js` and 30 native PG assertions in `scripts/test-platform-console-db.mjs` (`npm run test:platform-console-db`). Operational guide: [PLATFORM_CONSOLE_AND_REPORTING.md](../operations/PLATFORM_CONSOLE_AND_REPORTING.md).

### 11. API Contracts, Durable Jobs, and Event Delivery (IMP-12 / OPS-11 / INT-01 / INT-02 / INT-03 / NFR-04 / ACC-25 / ACC-27 / ACC-30 / ACC-31 / DEC-07 / DEC-12)
- Shared Jobs and Error Contracts (`@hospitalityos/contracts/jobs`):
  - Standardized API Error Response Schema (`apiErrorResponseSchema`) with stable error codes (`STABLE_ERROR_CODES`: `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `CONCURRENT_REQUEST`, `IDEMPOTENCY_PAYLOAD_MISMATCH`, `VALIDATION_FAILED`, `RATE_LIMITED`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`, `INVALID_OR_EXPIRED_LEASE`, `JOB_DEAD_LETTERED`, `RECEIPT_IMMUTABLE`).
  - `sanitizeError`: scrubs all SQL queries, Postgres internal codes/relations, passwords, database URLs, and bearer tokens, producing clean, structured, user-safe error responses.
  - `computePayloadHash`: deterministic recursively key-sorted SHA-256 payload hashing for request idempotency comparison.
  - Schemas for `outboxEventSchema`, `publishOutboxEventInputSchema`, `scheduledJobSchema`, and `idempotencyRecordSchema`.
- Prepared migration `054_durable_jobs_and_event_outbox.sql`:
  - `public.event_outbox` table with status (`pending`, `leased`, `dispatched`, `failed`, `dead_letter`), lease token, expiry timestamp, attempts, max attempts (5), and reconciliation ref.
  - `public.scheduled_jobs` table registering recurring background sweeps (`meal_cutoff_sweep`, `subscription_expiry_sweep`, `payment_reconciliation_sweep`, `event_outbox_sweep`).
  - `public.api_idempotency_keys` table tracking request hashes, execution states (`in_flight`, `completed`, `failed`), and cached responses for 24 hours.
  - `publish_outbox_event`: race-safe idempotent event publication returning `{ id, status, duplicate }`.
  - `claim_event_outbox`: atomic `SKIP LOCKED` batch lease acquisition.
  - `complete_event_outbox`: lease-fenced event completion storing external reconciliation reference.
  - `fail_event_outbox`: bounded exponential backoff with automatic transition to `dead_letter` after 5 failed attempts.
  - `operator_retry_dead_letter_event`: platform operator retry resetting dead-lettered events to `pending` with zeroed attempts.
  - `acquire_job_lease` & `release_job_lease`: distributed scheduled task locking preventing concurrent execution across multiple workers.
  - `check_or_record_idempotency` & `complete_idempotency`: atomic request idempotency check, payload mismatch detection (`IDEMPOTENCY_PAYLOAD_MISMATCH`), and cached response retrieval.
- API Middleware & Outbox Engine (`apps/api/src/platform/jobs/`):
  - `correlation.js`: attaches and propagates `X-Correlation-Id` across requests and responses.
  - `errorSanitizer.js`: global Express error handling middleware ensuring zero leakage of SQL, secrets, or internal stacks.
  - `idempotency.js`: request idempotency middleware intercepting duplicate mutations and serving cached responses.
  - `outboxWorker.js`: decoupled event worker with handler registry, automatic retries, and kill-worker fencing.
  - `scheduledJobWorker.js`: atomic scheduled job lease coordinator.
- Non-Rollback Decoupling Guarantee (OPS-11): external delivery or printer timeouts never roll back or delete committed sales, members, or ledger records.
- Added admin endpoints in `apps/api/src/platform/admin/admin.routes.js`: `GET /jobs`, `GET /outbox`, `POST /outbox/:id/retry`, and `POST /jobs/:jobName/retry`.
- Validated via 15 unit tests in `apps/api/src/tests/durableJobs.unit.test.js` and 44 native PG assertions in `scripts/test-durable-jobs-db.mjs` (`npm run test:durable-jobs-db`). Operational guide: [DURABLE_JOBS_AND_EVENT_DELIVERY.md](../operations/DURABLE_JOBS_AND_EVENT_DELIVERY.md). OpenApi contract: [durable-jobs.openapi.json](../api/durable-jobs.openapi.json).





