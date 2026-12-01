# Existing billing and order corrections

Codex, updated 13 October 2026. **Migration 033 is installed and independently verified; API/client deployment and production certification remain pending.** This continues the review of implemented workflows under IMP-02 and the existing billing/order packages. It does not approve new pricing, tax, refund or release policy. See [execution progress](../implementation/PROGRESS.md), [original local evidence](../testing/billing-order-atomicity.evidence.json), [installation evidence](../testing/billing-order-installation.evidence.json), [restaurant HTTP contract](../api/restaurant-actions.openapi.json) and [monthly billing contract](../api/legacy-billing.openapi.json).

## Corrected behavior

| Existing failure | Correction |
| --- | --- |
| Generic status update marked an order paid without verified tender | Status-only payment is rejected. Payment requires a method and displayed base total; nonempty splits reconcile to base plus tip in paise. Payment details and paid state share the conditional write. |
| Tip was collected but omitted from receipt total | Cashier and receipt show base plus tip; stale-bill comparison still uses the base amount. |
| Receipt branding could resolve another location with the same name | Organization joins through the authorized order location. Unverified order, organization or item reads fail unavailable. |
| Staff order could survive a failed item, kitchen or table write | One service-only transaction prices and persists the order, items, kitchen ticket, seating and confirmation audit. Missing sequence/RPC support fails without a legacy fallback. |
| Confirmation could succeed before kitchen dispatch, or skip a previous failed dispatch | Pending snapshot, ticket, item dispatch, status, seating and audit commit together. Concurrent confirmations return one verified dispatch; historical half-writes require review. Generic status-only confirmation is rejected. |
| Monthly generation could duplicate invoices or truncate members at the REST row cap | Member discovery uses ordered keyset pages through an empty page. Each member/month transaction serializes under location/member locks and preserves an existing invoice. |
| Noncanonical dates, missing plans or ambiguous invoice/attendance history could produce incorrect bills | Canonical first-of-month identity, exact NUMERIC money and retained-history checks refuse ambiguity. Existing monthly/per-meal/absence-credit rules remain; fixed-period functions are unchanged. |
| A member moved after the scan could be billed at another location | The RPC receives the requested location and rechecks membership under its lock. |
| Order numbering collided beyond 9,999 | QR and staff order numbers preserve every sequence digit, keeping the four-digit minimum. No sequence reset or historical renumbering. |
| Interrupted generation left the UI stale; read failure looked like an empty list | Generation refreshes bills after success or failure. Unverified reads hide old balances and collection rows and offer retry. |

## Transaction and retry boundaries

`generate_legacy_member_invoice(p_org,p_actor,p_mess,p_subscriber,p_month)` checks persisted business, actor, selected location, role, entitlement and member scope before creating or returning an invoice. It locks the selected location then member. Both `YYYY-MM` and `YYYY-MM-01` identify the same month. A batch commits each member separately: if a later member fails, earlier invoices remain. Error counts report confirmed results only; a lost response can leave a committed invoice uncounted. Retrying the same month returns that retained invoice without repricing it.

Malformed retained dates, duplicate months, cross-location records, invalid snapshots, missing/invalid plan prices and ambiguous attendance require review. No history is repaired automatically. Closing locations retain the previously implemented settlement behavior; inactive/archived locations and fixed-period members are rejected. The RPC serializes its callers; unrelated privileged direct invoice writes are outside this guarantee.

`restaurant_create_staff_order(p_mess,p_actor,p_request)` and `restaurant_confirm_order(p_order,p_mess,p_actor)` reuse installed catalogue and action guards. Creation refuses to overwrite a table's existing current order. Confirmation preserves a different current-order pointer when existing QR orders share a seating. Confirmed retries verify retained dispatch. Staff creation now requires a stable request ID, retains its original receipt atomically, and returns that receipt for an exact retry. Changed payload conflicts. See the [staff retry and cancellation guide](STAFF_ORDER_RETRIES.md) for browser persistence, cancel-versus-create resolution and remaining device limits.

The 13 October rollout review also reproduced confirmation using stale authority after a database lock wait. Confirmation now checks current authority after the order lock, including completed-dispatch retries, and again after seating/item locks before allocating a kitchen number. Fresh seated creation rechecks after the table lock before pricing or allocating an order number. Five observed-lock revocation regressions preserve prior commitments and sequence positions; the focused native staff suite now passes 163 assertions.

Payment remains the implemented conditional status/tender update, protected by installed settlement triggers. This work does not certify a complete payment ledger, refunds, transactional status audit for every other transition, stock reservation or printer/outbox delivery. The existing 5% calculation is preserved, not a tax-policy approval.

## Database rollout and recovery

Installed migrations through **033 remain immutable**. Three proposals are combined in the **installed and verified** migration [033](../../database/migrations/033_billing_order_atomicity.sql):

1. [Staff acceptance](../../database/proposals/restaurant_staff_acceptance.sql): three service-only atomic functions plus the protected durable request table.
2. [Legacy invoices](../../database/proposals/legacy_invoice_generation.sql): one service-only function; no historical update, backfill or destructive unique-index creation.
3. [Sequence width](../../database/proposals/restaurant_sequence_width.sql): forward replacement of `create_qr_order`; existing browser denial and search path preserved.

The database dependency is satisfied on `axhuylprunsmngrmknwp`: the complete 033 catalogue passed verification after installation. Any other deployment target must pass the 033 verifier before receiving this API revision. Absent functions deliberately make staff creation, confirmation and monthly generation unavailable; migration 032 alone does not satisfy these dependencies.

On 13 October, hosted metadata preflight and rollback rehearsal passed for the pinned combined proposals: 22 required tables, 121 columns, keys/relationships, existing trigger definitions, nine installed function fingerprints and all function privileges matched. Inside the rehearsal transaction, the four new functions, replacement QR function and protected request table passed verification. An independent read-only check then confirmed rollback restored the original function bodies and absence of new objects. No customer rows were read, so this is not a retained-history audit or a row-count comparison. See the [current preparation evidence](../testing/billing-order-rollout-preparation.evidence.json).

The owner subsequently authorized installation of the exact numbered artifact. The guarded installer repeated rollback rehearsal, checked the complete catalogue before commit and reported `installed: true` and `catalogValidatedBeforeCommit: true`. Independent verification passed 14 function authority checks, 13 function fingerprints, 22 required tables/121 columns plus the protected request table, five core-table guards, two settlement triggers, zero publication membership and six pinned provider hooks. No business functions ran, customer rows changed, sequences advanced or backfill occurred. All 37 earlier SQL files remain unchanged. See the [installation evidence](../testing/billing-order-installation.evidence.json).

Keep schema installation separate from application publication. Compatible API/client deployment remains pending. Vercel is selected under the owner's delegated hosting choice; project association and the public URL remain unresolved pending connection.

Recovery is forward: preserve recorded invoices, orders, payments and sequence positions; fix a failed proposal before deployment or add a reviewed forward correction afterward. Reconcile ambiguous requests against their existing records. Never restore non-atomic writes, broad browser grants, count-based numbering or edit installed SQL. Historical half-orders and ambiguous invoices require a separately reviewed record-specific correction.

### Guarded preparation commands

The project-bound preparation operator supports metadata preflight and rollback-only rehearsal for a target still on migration 032. These historical preparation commands intentionally refuse the now-installed 033 target; use the 033 verification command below for current checks. Its [manifest](../../database/billing-order-rollout.json) pins all three proposal files, combined SQL, function bodies and reviewed provider DDL hooks. It refuses baseline drift, partial installation, incompatible column types or money precision, ineffective trigger definitions, unexpected function access and receipt-table exposure. This preparation operation has no installation mode; the separate numbered artifact has its own [installation fingerprint](../../database/billing-order-installation.json).

```sh
npm run test:billing-order-rollout
node apps/api/scripts/supabase-products.mjs --preflight-billing-order-atomicity --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --rehearse-billing-order-atomicity --project=axhuylprunsmngrmknwp
```

The wrapper requires private connection configuration matching the project and verified TLS. Rehearsal uses a three-second lock timeout and thirty-second statement timeout. It verifies the baseline, applies the pinned DDL within one transaction, reads the resulting catalogue, rolls back, and independently verifies the original baseline and absence of new objects. It does not call business functions, generate fixtures, read customer records or advance sequences. Provider hook changes require source inspection and review before repinning; no hook is disabled or rewritten. Run the explicit `--inspect-billing-order-hooks` operation with the same project argument to inspect those definitions.

### Numbered artifact and installation boundary

Migration 033 has SHA-256 `82a56014316bb98e8eff887947278ebbee7c40a7414beba38c8f4029b0a46ffd`. Its body exactly matches the combined proposal bytes; only the numbered header and outer transaction wrapper differ. The separate installer first captures and validates a rollback rehearsal, then asserts the complete baseline catalogue before DDL and the complete rehearsed result before commit. It normalizes unordered metadata collections while preserving ordered composite keys. Any mismatch aborts the transaction. Its rehearsal mode executes these same assertions and SQL with a final rollback, then proves the original baseline remains.

```sh
npm run test:billing-order-installation
node apps/api/scripts/supabase-products.mjs --rehearse-numbered-billing-order-atomicity --project=axhuylprunsmngrmknwp
```

Scoped owner authorization was obtained and the following exact installation command completed. Retain it as the deployment record; do not rerun installation on the installed target. The separate verification command is safe for current metadata checks:

```sh
node apps/api/scripts/supabase-products.mjs --install-billing-order-atomicity --keep-existing-data --sha256=82a56014316bb98e8eff887947278ebbee7c40a7414beba38c8f4029b0a46ffd --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --verify-billing-order-atomicity --project=axhuylprunsmngrmknwp
```

The install command repeats rehearsal and validates within the committing transaction. It does not deploy the API/client or certify paid production. If the connection fails near commit, use the verification command to establish whether the complete installation exists before retrying; the installer refuses a preexisting or partial installation. After successful installation, use this 033 verifier, since the historical 032 verifier intentionally expects the older QR function body. Preserve both numbered migration files and the original evidence.

## Verification and remaining acceptance

The [fingerprinted evidence](../testing/billing-order-atomicity.evidence.json) records the final commands and counts. Native tests use disposable local PostgreSQL, synthetic records, real transaction locks, failure injection and role checks. Unit tests exercise real HTTP middleware/handlers and Node-rendered UI. These fixtures are not a hosted actual-schema or browser acceptance run.

After compatible API/client deployment, manually verify staff create/confirm and kitchen receipt, conflicting table use, base/tip/split payment and downloaded receipt, same-name location branding, legacy invoice retry and interrupted batch refresh, and recovery of uncertain requests. The hosted installation checks verify metadata, not application HTTP or business journeys. Record device/printer, expiry/revocation, migration recovery and release signoff separately. Parent tasks remain in progress; paid production remains **not certified**.
