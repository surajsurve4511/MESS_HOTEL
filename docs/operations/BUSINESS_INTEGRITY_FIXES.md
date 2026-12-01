# Implemented business-flow corrections

Codex, 9 October 2026. This corrects eight defects in existing workflows, then continues IMP-02 with session-owned guest acceptance. It does not add or approve deferred pricing, refund, pack, provider or sales policy. Read [execution progress](../implementation/PROGRESS.md), [HTTP actions](../api/restaurant-actions.openapi.json), [guest contract](../api/guest-orders.openapi.json) and [test evidence](../testing/business-integrity.evidence.json).

## Corrected journeys

| Existing failure | Corrected behavior and regression |
| --- | --- |
| Rejected/repeated payment changed recorded tender | Payment details and paid state share one conditional write. Invalid state or failed write changes neither. Zero tip is explicit. The cashier supplies its displayed total; a changed bill conflicts before recording payment. SQL also refuses silent financial edits to settled orders. |
| Paid/closed order accepted more food | Billed/terminal/paid parents reject before API writes and again under the database parent lock. Valid additions commit lines, KOT and adjusted totals together; concurrent additions serialize. Existing non-item charges remain preserved. Adding to ready/served reopens preparation without downgrading previously served/cancelled lines. |
| Completing A released B's reused table/session | Both API predicates and atomic settlement trigger bind cleanup to the exact order/session. A new current order and other session survive. Cancellation cleanup also has a current-order compare predicate. |
| QR customizations charged the base dish only | Current scoped catalogue variant/option prices are calculated in PostgreSQL, bounded selections checked, and the same snapshot is used for lines and totals. Invalid/duplicate choices reject. Existing receipts are never repriced. Zero-priced variant display also preserves zero. |
| Legacy monthly billing silently failed/underbilled | Subscriber, existing-invoice and attendance lookup failures abort; failed inserts do not count as generated. Earlier successful invoices in a batch remain retained and a retry skips them. No zero invoice is fabricated from missing attendance data. Fixed-contract billing is unchanged. |
| Default Active view returned no lifecycle orders | Active expands to the explicit live lifecycle set (including retained legacy active rows), excluding settled/rejected/cancelled/voided/completed states. |
| Voided kitchen work returned to preparation | Forward KOT edges and eligible parent states are required. The RPC locks the parent against concurrent settlement/void, changes the ticket and corresponding eligible lines together. |
| Payment broke guest tracking and feedback | Only explicitly settlement-closed sessions retain minimal access to their own paid/completed orders until original expiry. Ordering remains denied. Revoked/expired/unclassified closed sessions are denied. Guest history keeps served/billed/paid/completed tracking and feedback mounted; it no longer collapses at served before feedback can appear. |

## Next foundation slice implemented

The current [plan](../implementation/TASKS.md) calls for continuing guest/service authority and transaction boundaries in IMP-02. `create_session_qr_order` now commits acceptance, session linkage and quota increment together. Its table/session locks use the same order as settlement cleanup. Concurrent same-key retries return one scoped receipt/count; different normalized payloads conflict. Retry is checked before the new-order quota/cooldown gates. Failure linking/counting rolls back the new order and its lines/table update. The server no longer reports success before those follow-up writes.

The normalized request snapshot is retained with the new order for replay identity. Existing orders are not backfilled with guessed payloads: an old receipt without that snapshot produces a conflict requiring staff reconciliation. Keys remain optional for legacy clients; only clients supplying a key obtain retry deduplication. Product/business checks still run at each HTTP operation. Static-QR issuance/rotation, quota abuse across sessions, full menu-revision reconfirmation, durable stock/outbox, full table-bill allocation and complete provider/payment/refund acceptance remain separate work.

## Coordinated rollout and recovery

On 9 October, the owner authorized the rollout after the combined hosted rollback rehearsal. [Migration 032](../../database/migrations/032_restaurant_business_integrity.sql) is now **installed and verified** on the configured project. It promotes the anonymous-order-read, legacy-RPC, core-table and business-integrity proposals together in one transaction. The original proposal files remain historical inputs; do not apply them again. Installed SQL through 032 is immutable.

The numbered artifact passed a second hosted rehearsal with all catalog checks inside the transaction, followed by ROLLBACK. Permanent installation and independent read-only verification then passed: nine function bodies match their approved SHA-256 values, ten functions have the expected definer/search-path/effective execution protections, five core tables deny browser table/column access while preserving service CRUD, both settlement triggers are enabled, and all five core tables are absent from the raw realtime publication. The lifecycle constraint retains legacy `active` and supports the existing application states `partially_ready`, `bill_requested` and `rejected`. Five zero-row service REST reads also resolve, including both new columns.

Migration guards require the installed 031 feature marker, refuse partial/repeated installation, and compare retained row counts under schema locks. No business functions ran, sequences advanced, customer records were rewritten or synthetic fixtures retained. The provider migration registry contains only its historical restaurant-RLS entry; it is not a complete record of this project's manual migrations. The artifact manifest and installed catalog fingerprints provide the 032 deployment evidence. See the [rollout record](../testing/restaurant-integrity-rollout.evidence.json).

Compatible API/client deployment has **not been verified**. Local source already uses the new transaction functions and API polling, but no hosted application deployment was performed in this rollout. Old clients relying on raw row access/publications must refresh to the compatible version; restoring broad grants is not a recovery option.

1. Deploy/verify the compatible API and guest/staff polling client revision together. Preserve the new SQL protections; updated APIs deliberately fail unavailable if transaction RPCs are absent.
2. Run scoped manual served → feedback → pay → paid tracking, table reuse, offline retry, kitchen void, invoice failure/retry and printer/device checks. Record existing-channel/reconnect behavior separately; publication removal alone does not prove queued-event revocation.
3. Recover forward with a new migration if needed. Reconcile uncertain requests by their original keys. Do not edit 032, reprice historical receipts, guess session/payload backfills or restore non-transactional fallbacks.

## Evidence and limits

[API regressions](../../apps/api/src/tests/businessIntegrity.unit.test.js) execute real handlers, persisted-authority middleware and the real state machine with synthetic persistence. Guest replay tests cover stored payload identity/quota and failure responses. [Guest UI render checks](../../apps/workspace/src/pages/customer/guestHistory.unit.test.tsx) render actual React history/customization components in Node. Focused native PostgreSQL tests execute the proposal, real concurrent sessions, injected ticket/count failures, role denial, receipt immutability and table reuse.

Run `node scripts/test-business-integrity-db.mjs` for the disposable socket-only cluster; it excludes remote connection environment and cleans only its generated fixture directory. This is a focused schema-shaped fixture, not a hosted/full-schema rehearsal. The hosted DDL rehearsals rolled back; the subsequent authorized migration 032 installation and read-only catalog/zero-row REST checks passed. Exact commands/counts/fingerprints are in the local and rollout evidence files. Coverage percentage is not measured. Browser timing, manual journeys, hosted business-function/application-HTTP acceptance, API/client deployment, provider/printer behavior and production readiness are **NOT RUN / not certified**.


## Compatible application preparation, 9 October

Production bundle preparation found two existing deployment defects: development API URLs could be embedded in hosted builds, and printed table QR links forced HTTP plus the server's private address. Workspace API clients now share one URL resolver; the public production default is `/api`, explicit HTTPS API roots are normalized, and unsafe production URLs fail closed. Legacy screen/image requests use that same root. Table QR destinations preserve the public HTTPS origin; LAN substitution and network-IP lookup occur only in development. The local environment example now includes `/api`.

The workspace production build and TypeScript checks passed with a 512 MB Node heap limit (the initial 384 MB attempt exhausted its heap). All 264 workspace tests passed, including 24 URL/QR regressions. Focused resolver lint, 337-source structure checks, isolated serverless entrypoint import and an exact configured-secret scan of 35 frontend artifact files passed. The optional AR model-viewer chunk still triggers Vite's size advisory; no device performance claim follows from the build.

See [application preparation evidence](../testing/restaurant-application-preparation.evidence.json). This checkout has Vercel configuration for the workspace/API, but no linked project, CLI login, deployment CLI or hosting environment credentials. The target project/URL was requested; no hosted application deployment has occurred. The prepared workspace bundle is not a complete website/admin release. Root/API source and server-only environment values must be deployed through the selected host; never upload private `.env` files as public assets. The API import smoke check used test mode with fetch forbidden and does not qualify production startup, which still has storage-bucket provisioning behavior requiring host verification.

Next: identify the hosting target, deploy the compatible API/workspace revision with its approved environment, verify live revision and origin routing, then execute the scoped manual journeys above. Migration 032 remains installed and unchanged. Paid readiness remains uncertified.


The 10 October [startup and image corrections](API_STARTUP_AND_IMAGES.md) supersede the earlier import-only startup limitation: production/serverless imports now have verified zero provider I/O, explicit hosted configuration, stable required guest signing and no bucket provisioning. The implemented upload mismatch is also corrected. Earlier evidence remains a historical snapshot; hosted deployment and manual acceptance are still pending.


The 12 October [billing/order follow-on](BILLING_AND_ORDER_ATOMICITY.md) strengthens the earlier monthly-billing and payment fixes and adds atomic staff acceptance, confirmation and sequence-width corrections. It introduces three **new uninstalled** SQL proposals; migration 032 alone is insufficient for the latest API revision.
