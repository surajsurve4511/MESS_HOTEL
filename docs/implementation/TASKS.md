# Remaining implementation work packages

**Owner scope decision, 31 October 2026.** HospitalityOS independently implements hotel-owner operations. External PMS integration, including QloApps, and hotel-discovery marketplace features are outside the current scope. This decision supersedes conditional connector requirements below. STY-11 is excluded by this approved standalone mode. Native folio and guarded checkout acceptance remains required.

Prepared by Codex, 8 October 2026. Read the [execution guide](README.md) first. Exact SRS ownership, dependencies, ACC scenarios, decisions and baseline statuses are in [traceability.json](traceability.json). Every initial-release package remains unaccepted until its current evidence is recorded. “Extend” means preserve working code and close gaps, not rebuild everything.

For **every** package, deliver the necessary database invariants/migration, shared request/response contracts, authorized API, product-appropriate UI, focused tests, operational documentation and acceptance evidence. Some packages need no schema change; record why. Apply the common integrity contract in the execution guide. The “Pass” lines below supplement—not replace—the full mapped SRS and ACC scenarios.

Execution update, 9 October: [account/setup, Settings, recent platform MFA, audited/paginated admin including application rejection/legacy review, session/cache isolation, customer status and request-log privacy slices](PROGRESS.md) have been coded and tested. Migrations 029–032 are installed and verified; [032 rollout evidence](../testing/restaurant-integrity-rollout.evidence.json) does not certify hosted API/client deployment or manual acceptance. IMP-01/02/03/04/11/28/30 are in-progress; none of their complete mapped requirements is accepted merely because that slice is delivered. Keep the build/pass descriptions below as remaining parent-task obligations, not instructions to replace correct new code.

## Shared foundation: IMP-01–13

### IMP-01 — Account, invitation and first-business lifecycle

**Baseline:** Supabase account flows, invitations and atomic bootstrap exist; end-to-end acceptance incomplete. **Start:** `apps/api/src/platform/identity/`, `platform/team/`, `apps/workspace/src/platform/identity/`, `platform/team/`, migrations 020–021.

**Build/verify:** Complete signup → confirmation → resumable business setup, signin/signout and recoverable password reset; distinguish confirmed identity from organization approval. Invite acceptance must bind the intended verified identity, role and location, atomically consume the private invitation and create one membership. Add clear expiry/revocation/wrong-account states. Keep one-business-per-identity constraint explicit, without email-based merging or auto-created demo records. Collect timezone and billing contact progressively.

**Pass:** Lost response/repeated setup or invite acceptance creates one canonical result. Expired/used/cross-device recovery gives actionable UX. Metadata/email tampering grants no role; staff invitation does not create an owner business. Manual inbox tests use the user's own test identities, no shared login.

### IMP-02 — Tenant, location, role, guest and realtime isolation

**Baseline:** Scope helpers and several safeguards exist; exhaustive endpoint/RPC/realtime proof missing. **Start:** `apps/api/src/platform/security/`, every product and operations route, Supabase policies/RPCs, workspace query subscriptions.

**Execution slice:** Task/worker reads and all eight existing-resource mutation routes now check current location authority; assignee/menu linkage and malformed-grant denial have 53 focused mocked tests. See [scope matrix and remaining limits](../operations/STAFF_LOCATION_AUTHORITY.md). Parent acceptance remains open, including fine-grained action permissions, retained directory removal, DB/realtime revocation and the complete channel inventory.

**Shared-guard follow-on:** Role/policy preflight now uses tenant-safe location grants; platform administration cannot substitute for merchant ownership. Legacy kitchen mutations, global report/payment sources and dispatch operations have additional resource/destination checks and 53 new mocked tests. See [authority matrix](../operations/OPERATING_AUTHORITY.md). Complete channel, DB/RPC/realtime and ownership/retention acceptance remains required.

**Guest follow-on:** Status and feedback now require stored session/table/location bindings, current expiry/closure and product access. Guest tracking uses serial minimal API polling with late-response suppression. The anonymous-read SQL correction is installed in 032; static-QR seating issuance, raw realtime and privileged RPC authority remain open. See [guest boundary and rollout](../operations/GUEST_ORDER_AUTHORITY.md).

**RPC/replay follow-on:** Both guest replay paths now reload current session-scoped receipts. Three legacy definer RPCs have execution/search-path/sequence restrictions installed in 032 with inherited-grant and signature refusal, tested using actual historical SQL in disposable PostgreSQL. Full RPC actor and all-table direct-write authority remains open. See [RPC matrix and rollout](../operations/LEGACY_RPC_AUTHORITY.md).

**Core-table/staff-feed follow-on:** Orders/KDS now use scope/credential-bound serial API polling with clear failure and stale-response rejection. Migration 032 closes direct client paths and raw Supabase publication membership after legacy RPC restrictions, with inherited/service/publication rollback gates. See [core scope, evidence and remaining channels](../operations/RESTAURANT_CORE_AUTHORITY.md).

**Restaurant-action follow-on:** Seven order/payment/KDS mutations now enforce existing action policies at their stored location; server hints drive client controls and KDS parent checks fail closed. No schema or remote change occurred. See [action matrix and transaction/manual limits](../operations/RESTAURANT_ACTION_AUTHORITY.md).

**Business-journey follow-on:** Eight existing-flow corrections and atomic session-owned guest acceptance now have focused handler, UI and native concurrency/rollback checks. Their SQL dependency is installed in 032; compatible hosted API/client deployment remains unverified; see [corrections and rollout](../operations/BUSINESS_INTEGRITY_FIXES.md). Full parent acceptance remains open.

**Build/verify:** Create an action/role/resource authorization matrix and inventory every route alias, direct DB/RPC entry, export, worker and realtime subscription. Enforce current membership and relevant location server-side. Implement protected sole-owner handling and accepted ownership transfer. Guest capabilities are narrowly scoped, hashed, expiring/revocable, never staff accounts; public room/table IDs confer no bill access. Revoke realtime access, reconnect/resync by revision and eliminate token logging. Ownership transfer must not silently move a user between businesses.

**Pass:** Two tenants × two locations × owner/manager/staff/member/guest tests cover read/write/export/job/realtime/direct DB denial. Revocation applies on next operation and prevents further private events on existing channels. Cross-tenant IDs, stale tokens and service-role RPC actor spoofing fail. UI-only guards do not count.

### IMP-03 — Privileged actions, MFA and support access

**15 October owner slice:** Every team request, fixed-contract cancellation and fee-credit attempt now requires current persisted merchant ownership and recent signature-verified MFA, with usable client enrollment/verification and shared authenticator orchestration. See [owner coverage/manual limits](../operations/BUSINESS_OWNER_SECURITY.md). Other sensitive actions, complete audit/recovery/support, transaction-time assurance and hosted/manual acceptance remain required.

**Baseline:** Basic admin approval exists; complete privileged authentication/audit/support policy not demonstrated. **Start:** identity/security/admin modules and `apps/admin/src/`.

**Build:** Document and enforce privileged MFA plus recent reauthentication at the server for owner/platform sensitive actions, not just at login. Require reason and append-only actor/target/time/outcome audit. Add safe recovery procedures. Support access must be tied to an authorized ticket, tenant, purpose, allowed actions and expiry; no silent impersonation or blanket service-role browsing. Default deny exports/financial mutations unless specifically authorized.

**Pass:** Direct calls without required assurance or with stale reauthentication fail. Expired/revoked support grants stop immediately; tenant switching fails. Audit never contains tokens, passwords or unnecessary personal data. Recovery cannot bypass owner protection.

### IMP-04 — Consistent product workspaces and resilient UX

**Baseline:** Product-owned navigation, theme, selection and welcome/error states exist. **Start:** `apps/workspace/src/platform/products/`, `platform/locations/`, product pages, `packages/ui/`.

**Build/verify:** Finish scope isolation across all legacy pages; IDs-only preference reconciliation on login, refresh and permission change. Enforce product actions through deep links/public routes as well as navigation. Ensure consistent forms, focus, labels, touch targets, loading/empty/error/forbidden/offline/conflict states at 360px and desktop. Separate kitchen, owner, cashier and reception jobs. Ensure error boundaries show recoverable failures instead of white screens.

**Pass:** Slow response from A never fills B, deleted/archived last site produces no stale label/action, failed fetch is not a false empty account, revoked entitlement disables stale actions. User manually confirms keyboard/mobile/desktop flows; no browser automation without fresh permission.

### IMP-05 — Resolve obligations and safely archive locations

**Baseline:** Checklist and closing guards exist; archive deliberately rejects requests. **Start:** `apps/api/src/platform/locations/`, workspace closure controls, migrations 022–023/028.

**Build:** Complete active → closing → archived transition with serialized revalidation against every enabled product's live obligations, net balances, refunds, contracts/credits, stays, orders and unsettled transfers. Closing permits only approved closeout, not new commitments. Provide actionable links to resolve each blocker and explicit, policy-approved transfers if supported. Archive preserves history/exports, revokes guest links and refreshes selectors. Define restore as reopening availability only—not resurrecting subscriptions, stays or guest tokens. No normal cascade delete.

**Pass:** Concurrent archive and new obligation cannot both succeed; checklist pagination cannot hide blockers. Outstanding refunded/owed amounts block until resolved. Last-site refresh is correct; history remains scoped. A restore does not reactivate old access. Do not simply change `canArchive` to true before transaction and financial resolution exist.

### IMP-06 — Safe imports, opening balances and exports

**Baseline:** No complete preview/commit/replay/export acceptance. **Start:** member/location routes, `apps/api/src/operations/reporting/`, shared contracts; add owned import/export modules as needed.

**Build:** Upload/parse with size limits; preview valid/invalid rows, duplicate candidates and explicit owner-chosen resolution. Commit a durable batch identity once, including provenance and opening-balance cutover approved under DEC-13. Resume/reconcile uncertain commits without duplicating records/debt. No automatic messages. Export full authorized datasets with stable pagination; quote/neutralize formula-leading CSV cells, audit access and expire scoped downloads. Use bounded jobs for large results, never first-page-only financial reports.

**Pass:** Repeated/concurrent imports produce one result; row failures follow a declared atomic-batch or resumable-row policy with truthful summary. Cross-scope imports/downloads fail; formula/tab/newline variants remain inert in supported spreadsheet tests. Export count/totals match authoritative records beyond page boundaries.

### IMP-07 — Entitlements, trial, expiry and closeout

**Baseline:** Product access and explicit activation exist; full lifecycle policy/coverage incomplete. **Start:** `apps/api/src/platform/subscriptions/products.js`, subscription routes, `packages/product-catalogue/`, product guards and billing UI.

**Build:** Model business approval/security status separately from per-product subscription and granted locations. Derive actions from versioned server plan and authoritative period; no browser dates or demo/courtesy payment fiction. Retain immutable one-time trial identity. Add actual failed-renewal state and approved grace deadline; enforce the same rules for staff/public/jobs/integrations. Expiry permits defined existing-obligation closeout and history access while denying new commitments. Security suspension gets its separately approved procedure.

**Pass:** Repeat trial and location/plan changes never reset dates; an expired contract/order cannot disappear. Test exact boundary instants, delayed events and unpaid renewal while a previous valid period exists. All aliases enforce the same capability decisions. Do not implement the proposed 72-hour grace as approved policy without DEC-04 acceptance.

### IMP-08 — SaaS payment lifecycle, reconciliation and mode isolation

**Baseline:** Razorpay checks/webhooks and conservative checkout release policy exist. **Start:** subscription `billing.routes.js`, `paymentSecurity.js`, `releasePolicy.js`, admin billing, related persistence.

**Build/verify:** Exact server amount/currency/product/provider mapping; captured-charge proof bound to customer and period. Durable raw-signature-verified inbox, duplicate/reordered-event handling, worker replay and reconcile view. Persist uncertain outbound subscription creation/cancellation and reconcile provider identity before retry. Separate cancellation requested/confirmed/effective, require fresh valid purchase on restart. Provide actual SaaS invoices, credit/refund/reconciliation history. Enforce test/live isolation in stored identities and entitlement writes—not only labels or prefix checks.

**Pass:** Authorization-only callbacks grant no paid access; duplicate capture adds one period; old failure cannot roll back newer paid state; wrong business/mode/amount/plan rejected. Timeout before/after provider acknowledgement does not create two purchases/refunds. Test event sent to live path cannot activate production. Real provider/manual flows and mode configuration need release evidence; valid keys alone are not success. Keep previews/live sales blocked until signed release authorization.

### IMP-09 — Packages, metering, capacity and plan changes

**Baseline:** Catalogue exists; final commercial rules and race-safe usage enforcement not accepted. **Start:** `packages/product-catalogue/products.json`, subscription services and every resource-creation/disable route.

**Build:** Version approved packages and purchased terms; count active valid paid/approved-credit members once, including leave; enabled operational tables/rooms as specified. Enforce final slot in the same transaction as creation/activation, including imports/renewals and parallel locations. Prevent disabling occupied/open resources to evade capacity. Preview plan change price, effective period, capacity and provider action; support-assisted changes are acceptable if auditable. Downgrade below use needs a resolution plan, not deletion. No invented proration.

**Pass:** Two requests for the last unit permit at most one; expired prospects do not count; temporary leave does count; old customer terms remain intact after catalogue edits. Downgrade never silently destroys obligations. Final approved prices/limits match provider mapping and marketing.

### IMP-10 — Immutable money ledger, corrections and actual refunds

**Baseline:** Atomic fixed-member receipts and bounded fee credits exist; returned money/reversal/reconciliation not complete. **Start:** mess collection/credit-note modules, migrations 024/028, shared finance contracts; implement reusable ledger primitives under operations without conflating products.

**Build:** Integer-paise charge snapshots and exact rounding; immutable receipts with invoice allocations, overpayment liability and evidence type. Linked correction/reversal policy and visible statements, never edit/delete issued money. Refund state machine distinguishes requested, approved, reserved, dispatched/uncertain, returned and reconciled failure; reserve eligibility atomically across pending/completed returns. A fee credit may create a member liability but is not cash returned. Manual returned-refund evidence is allowed only under reviewed authority/accounting policy; provider verification must remain distinct. Reconciliation queues flag duplicates, unmatched references and amount mismatches. Keep merchant and SaaS ledgers/credentials separate. Implement reviewed seller invoice/receipt numbering and required disclosures before claims of compliance.

**Pass:** Partial payments and splits sum exactly; parallel refunds cannot exceed actual eligible receipts net of prior/pending refunds; uncertain failure does not prematurely release reservation. Replayed corrections/refunds post once. Duplicate UPI reference is flagged with an explicit reviewed resolution, not labelled bank-verified. Original bills/terms stay readable. Tax/refund policy requires DEC-11 review; no automated tax-compliance promise from a template.

### IMP-11 — Platform owner's client and operations console

**Baseline:** Admin panel works for basic clients/approval; listing currently capped at 200 and aggregate coverage is incomplete. **Start:** `apps/api/src/platform/admin/admin.routes.js`, `apps/admin/src/`.

**Execution slices 030–031:** Recent platform MFA, audited approve/reject/suspend/restore, new/legacy application review, reasons/history, stable pagination and full-dataset search/status counts are delivered with automated evidence. Customer status/refresh/session isolation are also implemented. Preserve these; complete owner/support security, appeal/audit export, billing/operations/revenue acceptance and manual journeys in [PROGRESS.md](PROGRESS.md).

**Build:** Server-paginated search/filter clients, actual full-dataset aggregates, approval/rejection/suspension/restoration with reason/history and immediate authorization effects. Show actual billing period, capture/failure/cancellation/reconciliation states and configured-versus-verified provider health. If courtesy grants are offered, require bounded purpose/end date/audit and exclude them from cash/MRR. Add failed jobs, oldest webhook/outbox backlog, alerts, deployment/backup/incident health with meaningful stale/unknown states. Define activation, conversion, MRR, churn and support-effort denominators; exclude synthetic/test/free access.

**Pass:** More than 200 clients still yield correct totals; pagination not silently filtered client-side. Approval/restoration does not invent payment or extend a period. No secrets in responses. Empty/unknown/unhealthy health is not green by default. MFA/support controls from IMP-03 apply to direct API calls.

### IMP-12 — API contracts, durable jobs and event delivery

**Baseline:** Mixed legacy routes and transaction coverage; no complete durable job proof. **Start:** API product/operations modules, `packages/contracts/`, `docs/api/`, new shared job/outbox module as appropriate.

**Build:** Versioned schemas, stable pagination and structured correlation/error codes for every active route/alias. Define idempotency identity/payload conflict/retention. Transactional outbox for committed business events; durable inbox/worker leases, bounded retry, failure queue, reconciliation and operator retry authority. Workers must revalidate current tenant/action/state and use event timestamps where rules require them. Decouple external calls from database transactions; never recreate a committed sale because dispatch failed.

**Pass:** Kill worker before dispatch, after external acceptance and before local acknowledgement; replay yields one internal effect and a reconcilable external outcome. Two workers cannot double-apply stock/credit/payment effects. Errors expose no SQL, secrets or unrelated tenant data. OpenAPI/runtime contracts agree, including legacy routes that remain reachable.

### IMP-13 — Shared availability and commercial source ownership

**Baseline:** Inventory and ordering modules exist; unified finite-pool atomicity is not demonstrated. **Start:** `apps/api/src/operations/inventory/`, `operations/ordering/`, restaurant/room-service routes and meal-session models.

**Build:** One authoritative finite availability pool per configured resource across enabled channels. Each source transaction records organization/location/product/source/ledger/currency and commits reservation with acceptance. Separate reserved, consumed, released, wasted and adjusted events; approved preparation-stage cancellation does not turn cooked stock into sellable raw material. Preserve one financial owner even when another product executes kitchen work. Do not force ingredient-level M2 inventory into M1/D1/S1 merely to enforce portion availability.

**Pass:** Concurrent final-portion requests across table/room channels yield one allocation; refunds do not implicitly restock. Retry/cancel/release posts once. Combined reports count one sale per source, no second charge from KDS. Stay-only licence can fulfil its own order. Disabled availability is disclosed, not shown as an accurate finite quantity.

## MessMaster: IMP-14–18

### IMP-14 — Member identity, immutable contract and renewal completeness

**Baseline:** Fixed purchase/renewal/credit-approval transactions delivered in 025–026. **Start:** `apps/api/src/products/mess/`, `apps/workspace/src/products/mess/`, fixed-contract guide.

**Build/verify:** Stable member records without compulsory email/phone, duplicate review and provenance; snapshot dates/windows/price/policy/units. Preserve fixed-period fee rules and explicit named manager credit authority. Enforce overlap and eligibility for each purchased period independently. Wire future approved pack terms without replacing fixed semantics. Preserve legacy terms; any conversion requires a separate cutover and owner signoff.

**Pass:** Editing a template changes no existing purchase. Unpaid new/renewed period is not usable unless explicitly approved credit; another period's receipt does not fund it accidentally. Double retry produces one contract/invoice; overlap/race fails correctly. Cancellation does not enable a cheaper overlapping replacement inside original purchased dates contrary to current rules.

### IMP-15 — Daily sessions, fixed participation, cutoff and redemption

**Baseline:** Attendance exists; full session/cutoff model remains. **Start:** mess menu/attendance/fixed-entitlement modules, workspace mess pages, IMP-12 jobs.

**Build:** Unique location/date/window session with capacity and versioned menu; fixed contracts derive expected participation, packs contribute held reservations through IMP-16. Before-cutoff skips/leave change count with visible fee effect (no automatic fixed fee reduction/extension). Freeze explainable preparation snapshot using event times; expose late deltas. Owner-cancelled service differs from member no-show. Atomic member/window/contract/session redemption plus staff-authorized QR lookup. Late skipped members need reasoned admission and capacity; non-member walk-ins create a separate charge. Record actual preparation/waste quantities for reports, not guesses from attendance.

**Pass:** Two counters yield one redemption; delayed/retried cutoff produces same base count; past redemption cannot be undone by leave. Holiday/service cancellation cannot consume member no-show credits. Late entry never invents stock or entitlement. Operator cancellation and notifications follow approved terms and enabled communication policy.

### IMP-16 — Meal-pack credit ledger and no-show reconciliation

**Baseline:** Not complete; pack part of DEC-02 still unapproved. **Start after decision:** mess contracts/session module and transactional credit ledger, not a mutable balance field alone.

**Build:** Issuance, reservation hold, redemption consumption, release, expiry/revocation of unused credits and linked reversal events. Available = issued − consumed − active holds − expired/revoked unused, with explicit reversals. Atomic capacity and credit hold with reservation. Disclosed cutoff/no-show/expiry policy frozen per purchase; session close consumes eligible no-show hold once. Operator cancellation releases unused holds even after cutoff. Define renewal interactions without silently resetting old credit dates.

**Pass:** One credit with two simultaneous reservations yields one hold; duplicate close job consumes once; cancellation/no-show race has one policy-correct result; retries/corrections never mint extra credits. Audit explains every unit. Unapproved policy remains blocked rather than filled with AI-selected defaults.

### IMP-17 — Statements, cancellation/adjustments and private member access

**Baseline:** Cancellation, fee-credit controls and invoice ledger exist; comprehensive statement, refund and self-service acceptance incomplete. **Start:** mess billing/member/cancellation/credit-note routes and pages, IMP-10 finance.

**Build:** Unified member statement separates purchased fixed fees, pack units, extras, allocations, due balance, credits, overpayment/returned refund and pending liability. Retain prospective cancellation rules and immutable bill history; provide approved corrections and actual refund workflow. Verified member-account linkage or audited invitation; no unverified phone matching. Members may view only their own history and eligible meal actions. Staff-assisted service remains available for members without devices. Pilot may explicitly exclude member self-service, not financial correctness.

**Pass:** Cancellation alone does not change price or return money; fee credit adjusts due/owed balance correctly, subsequent collection uses net cap; completed refund resolves liability once. Member cannot swap another member ID. Manual and self-service requests share identical entitlement/cutoff rules. Exports agree with statements and closure blockers.

### IMP-18 — Renewal, overdue and kitchen outcome workspaces

**Baseline:** Dashboard/reporting exists; complete action queues and honest operational measures not accepted. **Start:** mess product pages, `operations/reporting/`, IMP-27 definitions.

**Build:** Responsible-staff renewal/overdue queues with aging, next action and source links; explicit manual reminders first. Owner/kitchen reports separate expected, prepared, redeemed, no-show, waste, invoiced, collected and outstanding values by scope/period. Explain unknown/missing quantities/cost; do not label incomplete margin as profit. Make blocked eligibility/due errors actionable and exportable.

**Pass:** Partial collection updates dues without pretending a full bill was paid; upcoming unpaid renewal remains separate. Missing preparation/cost is unknown rather than zero or fabricated savings. Archived history is optionally included and labelled; pagination totals remain complete. Bulk outreach remains off until consent/review is implemented.

## DineMaster: IMP-19–23

### IMP-19 — Outlet, table session and truthful menu configuration

**Baseline:** Tables/menu/public pages exist. **Start:** `apps/api/src/products/restaurant/`, `operations/menu/`, table/session migrations and restaurant workspace pages.

**Build:** Outlet hours, tables, takeaway, channels and kitchen destinations; private seating authority or staff-confirmed chargeable order flow. Version menu price, variant/modifier bounds, channel stock and dietary/allergen information. Static QR cannot reveal past/current private bills without session authority. Public menu remains useful without a diner account.

**Pass:** Old/other-table link cannot access new seating bill; closed channel is not orderable; unavailable/unknown allergen info is not “allergen-free.” Server rejects unconfigured modifier combinations. Capacity and role checks protect table enable/disable and menu changes.

### IMP-20 — Atomic restaurant order acceptance

**Baseline:** Several POS/public/staff ordering paths; unified transaction proof needed. **Start:** restaurant routes, `operations/ordering/pos.routes.js`, `public.routes.js`, shared contracts.

**Build:** Route all accepted order paths through authoritative selling-location/menu-revision/modifier/quantity/charge-policy validation. Commit immutable price snapshots, lines, availability reservation and dispatch outbox together. Stale price requires explicit reconfirmation. Persist scoped request identity before acknowledging; different payload under same key conflicts.

**Pass:** Tampered price/quantity and cross-location IDs fail; final portion race accepts once; lost response returns original order; accepted order survives dispatch outage. Legacy POS or public aliases cannot bypass Dine entitlement, table authority or the transaction.

### IMP-21 — Kitchen changes, printer delivery and uncertain connectivity

**Baseline:** KDS exists; reliable delta/print/offline acceptance not complete. **Start:** `operations/ordering/kitchen.routes.js`, restaurant KDS, shared outbox and approved printer adapter.

**Build:** Permissioned accepted/preparing/ready transitions and rejected items with reasons, channel/table/pickup/modifier/promised-time context. Version post-acceptance additions/cancellations; require manager/waste decision after preparation. Display dispatch/print pending/acknowledged/failed/uncertain states and clearly marked reprints. Offline drafts/paper fallback have identities and cannot display accepted/paid until reconciliation. State the tested hardware and online-first limits.

**Pass:** Lost printer acknowledgement never creates a second order; retry/reprint is attributable and uncertainty visible. Cooked cancellation does not restore stock automatically. Reconnection after an unknown order response reconciles by key before creating another ticket. User tests actual printer and connection-loss journeys; supported hardware is not guessed.

### IMP-22 — Table bills, adjustments, tender settlement and shift close

**Baseline:** Billing/POS features exist; full split/refund/shift invariants not accepted. **Start:** `operations/ordering/tabs.routes.js`, POS, restaurant finance pages, IMP-10 ledger.

**Build:** Multiple orders per seating bill, guarded table transfer and explicit split quantity allocations. Exact paise rounding and tender allocations with partial payment/change/refund distinguished. Role limits/reasons for discounts, comps, voids and refunds, bounded stacking; base-price editing cannot evade approval. Shift opening float, cash movements, receipts/refunds by evidence type, expected/actual close and immutable variance/corrections.

**Pass:** Concurrent splits cannot allocate a line twice; tenders sum to bill exactly; refund bounded by actual eligible money. Closed shift cannot be silently rewritten; correction references original. Manual UPI is never provider-verified. Unresolved orders/tenders are disclosed rather than hidden during close.

### IMP-23 — Restaurant customer consent and service reporting

**Baseline:** Customer and report pages exist; complete consent/metric semantics not proven. **Start:** restaurant customer/order/finance pages, shared reporting/consent modules.

**Build:** Optional identity capture with distinct receipt and marketing purposes; anonymous ordering/payment stays supported. Report item/channel service times, sales, tender variance and contribution only with sufficient cost data. Identified repeat/new-customer counts show coverage/denominator and do not infer anonymous identity.

**Pass:** Refusing marketing does not block receipt/payment; opt-out honored by enabled send paths. Test anonymous-heavy data, returned orders, splits, missing costs and pagination. No claim that all unidentified diners are new customers or all sales are profit.

## StayServe: IMP-24–26

### IMP-24 — Rooms, active stays and private guest access

**Baseline:** Room/stay/guest routes exist in migration 017; concurrency and full access lifecycle need proof. **Start:** `apps/api/src/products/room-service/`, room-service workspace/guest pages.

**Build:** Unique property room identity, operating availability and one active primary stay per room under DB constraint/lock. Reception validates arrival/departure/minimal guest context and records manual/PMS source. Booking reference alone cannot activate stay. Private hashed stay capability or verified identity; disclose shared-occupant access policy, rotate/revoke access and exclude secrets from logs. Public room QR only starts verification.

**Pass:** Two concurrent check-ins cannot occupy one room; cross-property IDs denied; prior occupant/private link cannot view or charge the new stay. Disabling occupied room cannot evade plan limits. Reception tasks remain separate from full PMS reservation management.

### IMP-25 — Room-service ordering, delivery and room changes

**Baseline:** Guest menu/orders exist; complete assignment/delivery/move/extension path remains. **Start:** room-service routes/pages, shared availability/outbox, kitchen execution.

**Build:** Actual hours/prices/portions/charges and disabled reason; atomic stay/access/menu/availability validation with idempotent acceptance and delivery-room snapshot. Assigned accepted → preparing → ready → out_for_delivery → delivered transitions, timestamps and explicit rejected/failed financial outcome. Private guest status/assistance; staff overdue/unassigned queue with configurable targets. Transfers/extensions preserve stay identity/history, revalidate occupancy and reroute pending delivery explicitly; verify current destination before handoff.

**Pass:** Room moves during accepted/delivering order preserve original address history and require confirmed new destination. Failed delivery never silently vanishes or becomes a paid delivered order. StayServe-only licence can execute its kitchen work; expired stay/capability and stale price rejected. Guest cannot see another stay's queue or bill.

### IMP-26 — Standalone service folio and guarded checkout

**Baseline.** Folio and checkout routes exist. Comprehensive obligation checks still require verification. Begin with room-service routes and shared finance.

**Build.** Maintain service charges, credits, collections, refunds and settlement evidence. Aggregate all obligations across the full stay. Checkout atomically requires resolved orders and completed balances and refunds, then closes the stay and revokes its guest capabilities.

**Pass.** Checkout racing a new order or charge allows one valid outcome. Open orders and outstanding balances or refunds block checkout with an actionable reason. Verify collection replay safety and guest-link revocation. The owner approved standalone mode on 31 October 2026, making STY-11 external PMS integration outside this release scope.

## Value, hardening and release: IMP-27–30

### IMP-27 — Action queues, honest value metrics and communication controls

**Baseline:** Product reports exist; end-to-end outcome and messaging semantics incomplete. **Start:** `operations/reporting/`, each product workspace and admin metrics, new shared consent/communication module only when enabled.

**Build:** Small product-scoped action queues with source/reason; activation and value baseline/period/completeness. Scoped exports and metric definitions distinguish observed fact, estimate and unknown. For **any enabled outbound channel**, persist purpose, consent/source, opt-out, sender authority, delivery state and cost/usage cap; review recipients/cost before bulk sends. Keeping automation disabled is valid initially; manual sharing must not masquerade as a delivered platform message.

**Pass:** Values reconcile with source records and whole-dataset totals; absent cost does not produce profit claims. Opt-out/revoked scope stops pending promotional work. Delivery failure is visible; retry deduplicates provider requests as supported. Website enquiry remains truthful mailto/approved booking flow, not fake submitted success.

### IMP-28 — Security, privacy and production configuration review

**Baseline:** Security middleware/config guards exist; complete threat model and release audit not recorded. **Start:** security/config/logging/upload/public routes, frontend env usage, deployment config.

**Build/verify:** Threat-model auth/recovery/invites, QR tokens, public order abuse, tenant boundaries, imports/exports, webhook replay and uploads. Validate requests, rate limits, CORS/redirect allowlists, CSRF where relevant, headers and safe errors/log redaction. Inventory secrets and ensure no server credentials/bundled key exports. Verify certificate validation and workspace-required TLS capability with documented compatibility review. Minimize personal data; implement reviewed retention/export/deletion request process that preserves required financial/audit history. Qualified reviewers own legal/tax/privacy approval.

**Pass:** Negative tests and manual configuration review identify no unresolved critical/high security finding. Non-secret example config is usable; HTTPS paths and certificate failures behave correctly. A privacy request cannot cascade-delete immutable money/audit history, and retained data is purpose-limited and access-controlled.

### IMP-29 — Measured performance, alerting, restore and incidents

**Baseline:** API logging exists; production load/restore/operational proof missing. **Start:** observability module, database indexes/query plans, deployment/backup/job infrastructure, operations runbooks.

**Build:** Correlated latency/error/job/dispatch/webhook/reconciliation telemetry with alerts and named responders. Accept infrastructure/budget/targets under DEC-12. Rehearse isolated backup restore, financial/event reconciliation and deployment recovery, measuring RPO/RTO. Measure uptime at an agreed point; no unproven SLA. Run SRS load profile on approved isolated infrastructure (not the laptop): proposed 20 requests/sec for 15 minutes, 100 sessions, 100 tenants × 500 members and 100k history rows; report p95 lists 750ms/writes 1.5s targets, provider latency separately, p99/errors/cold-start/query plans. Review exact NFR-05 workload and document any accepted changes before tests.

**Pass:** Proposed 15-minute RPO/4-hour RTO and 99.9% availability commitments require funded capability/evidence or explicitly accepted revised targets, not green checkboxes. Stopped workers generate timely actionable backlog alert; recovery avoids duplicated ledger events. Restored environment is isolated from live providers/email until reconciled. User approves heavy tests/infrastructure cost before execution.

### IMP-30 — Migration/test harness, deployable release and handoff

**Baseline:** Root dev command, isolated checks and documentation exist; no current paid-production certificate. **Start:** `scripts/`, `database/`, `docs/testing/`, deployment setup and [release gates](RELEASE_GATES.md).

**Build/verify:** Additive migration review/rehearsal/forward recovery, reproducible isolated fixtures with two-tenant/two-location denial/race tests. Maintain one root development command for four apps. Create reproducible deployment/build checks on approved hardware, pinned release/config/migration inventory and separate staging/production origins/keys. User-run browser/mobile/keyboard/email/printer/payment acceptance; document actual support hours/contact, incident/rollback, known limits and customer onboarding/cutover. Prepare signed release evidence, not another claim based on passing unit tests.

**Pass:** Every applicable task/ACC maps to fresh PASS evidence; no required NOT RUN/blocked items; no unresolved critical/high defect. Restorable compatible deployment and reachable HTTPS guest/auth URLs work. Marketing/package/terms and live-provider enablement match the signed scope. Rollback contains side effects and preserves issued transactions. Exact stopping checklist is in RELEASE_GATES.md.

## Later scope: IMP-31–35

These are tracked, not secretly required before initial sales. Baseline status is `deferred`; existing screens do not make these accepted products. Break each extension into detailed state/API/data contracts after discovery and approval, then apply the same integrity/release gates.

### IMP-31 — M2 stock, purchasing and explainable meal costing

**Build:** Units/conversions, versioned recipe yields/costs, received/transferred/issued/wasted/count-adjusted stock events, approved negative-stock exceptions; purchases distinguish ordered, received, returned, invoiced and paid, with supplier liabilities. Reviewable recipe/stock-based purchase suggestions and comparable supplier costs; no automatic purchase. **Start:** `operations/inventory/`, mess costing/reporting. **Pass:** Conversions/partial receipt/return/retry reconcile stock and payable once; stale/missing costs remain unknown; historical cost versions are preserved. Requires IMP-10/13 and approved operational accounting policy.

### IMP-32 — M2 consented campaigns, referrals and follow-up

**Build:** Trial-meal/renewal/feedback journeys, explicit inspectable cohorts with exclusions and operator approval; purpose-specific consent/opt-out/cost caps and deduplicated sends. Reward ledger requires qualifying paid event, reversal on qualifying refund, limits/expiry/liability and self-referral/replay guards. **Start:** mess growth/reporting, IMP-27 communication controls and finance/jobs. **Pass:** Duplicate payment/send/retry issues one reward/message; refunded qualification reverses under disclosed rules; opt-out before dispatch prevents prohibited sends. No implementation of cash-equivalent incentive policy before approval.

### IMP-33 — X delivery, advanced restaurant operation and connectors

**Build after separate specifications:** Tiffin route manifest/dispatch/proof/failed-delivery policy and delivery-linked billing; aggregator sync, reservations, delivery fleet or full offline multi-terminal POS only when approved. Each named connector needs versioned authentication, identity/idempotency, conflicts, replay/reconciliation, cost and manual fallback. **Start:** `operations/dispatch/`, restaurant integration boundaries. **Pass:** Offline/connector conflict and unknown provider outcome cannot duplicate sale/dispatch/charge; delivery failure creates policy-correct liability. Required D1 printing and required S1 PMS are **not** deferred by this X bucket.

### IMP-34 — X hotel departments, explicit allowances and upsell

**Build after discovery:** Department-specific towels/housekeeping/maintenance/laundry state/assignment/privacy/charging models; explicit room-package food allowances with once-only redemption; eligible current-stay upsell using actual availability and prices. **Start:** room-service product module, shared entitlement/availability/ledger. **Pass:** New occupant inherits no prior request/data/allowance; duplicate redemption cannot overspend allowance; room tariff alone never grants food; upsell cannot claim improved hotel occupancy from service clicks. No generic request button sold as a full operational suite.

### IMP-35 — X restaurant retention and risk-based self-approval

**Build after business/security approval:** Consented restaurant retention and margin-aware offers with identified-customer denominators; separate risk-based platform onboarding with measurable abuse checks, review queue and emergency disable switch. **Start:** restaurant reporting/growth, platform admin/identity. **Pass:** Anonymous diners are not inferred identities, offer cost/consent is explicit; self-approval cannot grant payment, skip MFA or bypass suspension. Manual approval remains authoritative until this separate policy is accepted.

## Deferred concepts outside the numbered requirement packages

The SRS also explicitly defers AR/3D, AI forecasting, nationwide marketplace, full PMS/OTA/channel management, PG rent/bed allocation, payroll/statutory HR, institutional subsidies, route optimization, stored-value wallets, lending and custom accounting. Multi-business identity switching requires DEC-14 discovery/migration. Track any approved addition as a new versioned requirement and task; do not treat a feature mentioned in an old archive or this paragraph as permission to implement/sell it. Standard images/text and normal ordering must remain usable without AR.
