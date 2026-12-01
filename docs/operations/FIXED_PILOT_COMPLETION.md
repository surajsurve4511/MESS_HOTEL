# Fixed-pilot implementation, 16 October 2026

Status: implemented locally; **migrations 035–038 are not installed**. Hosted acceptance, qualified policy review and the GO record remain pending. This advances IMP-05/12/15/17; no parent task is accepted.

Scope is contracted fixed-period MessMaster, staff-assisted service and manually evidenced member refunds. Meal packs, member portal, DineMaster/StayServe sales, inventory/purchasing and provider refund transfers remain excluded. No grace period, tax rule, imported opening balance or automatic fee proration is introduced.

## Installation and recovery

Rehearse 035–038 against an isolated clone of the actual installed 034 schema before installing in order. 036 promotes the existing member-refund proposal; do not apply the proposal separately. Check for a previously installed proposal and stop for reconciliation rather than overwrite its functions/tables. The local synthetic fixture does not establish actual-schema compatibility. Install with compatible API/workspace revisions in a coordinated maintenance window. Preserve all existing contracts, bills, receipts, attendance and location records. Do not deploy the new attendance client ahead of its database functions.

Run `npm run test:fixed-pilot-db` for temporary local PostgreSQL tests. No remote database credentials are read. The runner covers existing collection/creation/renewal/cancellation/credit races before installing the new migrations, then cutoff, late capacity, immutable consumption, archive, inbox replay and concurrent redemption assertions. API tests: `npm run test:unit --workspace @hospitalityos/api`. Workspace tests: `npm run test:unit --workspace @hospitalityos/workspace`.

Recovery is forward-only: stop workers and sensitive writes, inspect durable receipts and unresolved inbox rows, and roll forward compatible application/SQL corrections. Never restore broad browser write grants, reset customer tables, delete issued records or reopen old attendance toggles. Retained old attendance blocks a new redemption with `EXISTING_ATTENDANCE_REVIEW_REQUIRED`; it is never silently treated as another served meal or erased.

## Meal service

Attendance now includes explicit manager-created sessions identified by location, local service date and meal. Opening/closing instants and cutoff are immutable; an identical configuration retries safely through that natural key. Windows are same-date, opening inclusive and closing exclusive. Closing early requires cutoff to have passed. Times entered in the UI use the device timezone; the server checks the location date.

Staff select a member by name/phone or enter a UUID supplied by a QR reader. A QR is identification only: authenticated staff role, tenant, location, active product, purchased contract, payment/approved credit, cancellation and meal window are verified in the transaction. The UI does not implement camera decoding; phone camera/scanner acceptance remains NOT RUN.

Staff can record participation or a skip before cutoff. It changes preparation quantity, not money or dates. A redeemed meal cannot be skipped. The snapshot uses immutable event timestamps as of cutoff, including contract creation, receipts, fee credits and cancellation decisions. Defaults for future financial/service event timestamps use the actual write clock after acquiring the location lock, rather than transaction start time. The bounded cutoff sweep and session reads freeze the same snapshot after downtime. Later events never change its quantity. Session responses include frozen member IDs and participation events for inclusion/exclusion review.

Members already in the preparation roster can arrive after cutoff within the meal window. An eligible member outside that roster additionally needs a recorded late admission reason and an available extra place configured by the manager. Default extra capacity is zero. Redemption receipts preserve late status/reason; late counts do not inflate the frozen preparation quantity. Concurrent devices receive one consumption and its receipt; existing attendance cannot be overwritten through old mark/bulk endpoints or direct service writes.

## Statement and closeout

`GET /api/mess/members/:id/statement?page=1` returns 25 fixed contracts per page with separate billed terms, collections and references, fee credits, cancellation decisions, member credit, returned refunds and current refund case states. The Members page exposes this statement. Only owners/managers at the member's location can read financial details. An unavailable refund ledger fails closed. Archived history remains readable to the owner while product authorization permits it.

The legacy closure checklist remains read-only and does not authorize archive. A separate closeout checklist includes financial liabilities, effective current/future contracts, legacy obligations, staff grants, pending invitations and open meal sessions. Owners resolve contracts through cancellation/collections/credit/refund screens and sessions through Attendance. A recent-MFA owner action on the closing location revokes staff grants and pending invitations, retaining their prior assignments in an immutable closeout receipt. Do this after staff finish operational obligations. Archive rechecks every blocker transactionally, revokes operational guest capabilities, writes an immutable receipt and marks the location inactive/archived. It retains contracts and financial/history rows; existing active-location selection excludes it. It does not waive or invent settlement of any debt, refund or nonzero legacy credit.

## Durable webhooks and cutoff scheduling

Signed Razorpay bodies are saved before provider calls. An identical event ID/body reuses the inbox record; changed bodies conflict. Workers claim at most ten due events with two-minute fenced leases. Processing invokes the existing provider verification and applies the product event and inbox completion in one DB transaction. Failed verification/provider access remains `failed`, logs a redacted `PAYMENT_WEBHOOK_RETRY` alert and retries after 60 seconds. A process crash permits lease reclamation. Unknown event types are retained and marked processed without applying product access.

Persistent API hosting starts 15-second inbox and cutoff timers. **Serverless Vercel needs an external scheduler**: configure a high-entropy server-only `PAYMENT_INBOX_REPLAY_SECRET` and POST `/api/saas-billing/webhook-replay` with `Authorization: Bearer <secret>` every minute. Platform subscription hooks are mounted at `/api/saas-billing`; `/api/billing` is the separate merchant collection ledger. The endpoint runs bounded inbox and cutoff sweeps and returns 503 on replay failure. Do not rely on unawaited work after an HTTP response. Scheduler configuration and an actual delivered alert remain NOT RUN. Monitor oldest pending-event age, attempts and failed rows privately through the database; raw payloads have no browser/table grants. Retention review remains part of DEC-11.

## Remaining release evidence

Actual-schema rollback rehearsal and installation; all hosted application/auth/CORS/invitation/device checks; Razorpay test checkout and real signed webhook; serverless scheduler and alert delivery; refund evidence acceptance; backup restore; credential rotations; final billing/tax/privacy and pending policy decisions; complete IMP-02 authorization matrix; signed release revision/GO. Local tests and dirty-workspace builds do not satisfy these gates.

The [scoped endpoint authorization matrix](../testing/fixed-pilot-authorization.md) records each MessMaster and new closeout/webhook surface; it does not certify the full platform IMP-02 package.
