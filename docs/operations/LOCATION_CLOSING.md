# Location closing: operating scope and acceptance

Prepared by Codex, 2 October 2026. This phase implements **active → closing**, not full **closing → archived**. It advances PLT-07/PLT-09 and ACC-07; it does not complete F0 or certify every permission, financial or product workflow.

Migration 023 was installed in the configured Supabase project after isolated SQL/concurrency checks and actual-schema rollback validation. Read-only verification confirmed audit-table RLS, client-denied/service-only closing RPC execution, all 12 commitment triggers and denied direct service receipt insertion. Both existing locations remained active; no customer/business/financial records were deleted or reassigned. Manual closing acceptance is still required.

## Behaviour

Migration 023 adds lifecycle state and an owner-attributed, reasoned, immutable closing receipt. The owner submits a UUID retry key and a 5–500-character reason through `POST /api/v1/locations/{id}/closing`. The transaction rechecks persisted owner/business/location scope and locks the location. Repeating the same key and request returns the original receipt; changing actor, target or reason with that key conflicts. A timeout can follow a commit: the UI retains its submitted key/reason for retry and refreshes server state instead of claiming nothing happened.

Existing inactive locations are **not** silently archived or reactivated. Closing locations retain legacy `is_active=true` so authorized staff can select them for closeout. The selector, location cards and operational boundary label them **Closing · closeout only**. Closing does not cancel a SaaS subscription, reduce billed capacity, resolve a member credit, issue a refund or transfer a liability. There is no ordinary reopen action in this release.

Database triggers—not the UI or a read-before-write alone—serialize these commitment paths against the same location lock:

- New members/plans, changed contracts and expiry extensions; cancelled/expired membership reactivation.
- POS/restaurant/service orders and added or commercially changed order items; charge changes and reopening terminal orders.
- New stays and stay extensions/reactivation, new table sessions and session extensions/reactivation.
- New reservations, new destination dispatches and commitment-changing updates.

Existing attendance and member cancellation, order/kitchen progress, receipts, folio settlement and stay checkout remain possible **under the existing organization, product and role access rules**. Existing credit changes caused by attendance remain possible; this is not an audited credit/refund ledger. Preparation/menu/inventory work needed to fulfil existing commitments is not wholesale disabled. Cross-location rebinding requires a future recorded transfer workflow and is blocked, not silently reassigned.

Legacy order headers and items are still created in separate API writes. Closing refuses an open POS/restaurant order with missing items or an item-sum/header-total mismatch, leaving the site active and creating no receipt. This prevents closure from stranding the initial snapshot or a partly appended order. Known lifecycle conflicts are returned safely; relevant item/total write failures are no longer ignored. These safeguards do **not** make legacy order creation fully transactional, idempotent or launch-ready.

Permanent location/member/plan deletion is disabled in the normal API/UI. Database DELETE triggers also preserve members, plans, attendance, order snapshots, stays, invoices, payments and closing receipts, including service-backed legacy delete attempts. No existing rows are deleted by installation. This is not a privacy retention/purge implementation or protection against a privileged operator deliberately disabling database safeguards.

`POST /api/v1/locations/{id}/archive` deliberately returns **409 ARCHIVAL_NOT_READY**. The checklist continues to return `canArchive:false`, even at zero counts. Complete member contracts, recorded refunds/transfers, reconciled liabilities, guest-link revocation and explicit historical/export access must be implemented before archival is enabled. Never clear counters by deleting records or editing amounts/credits without their proper ledger actions.

Update 7 October 2026: migration 028 allows [owner fee credits](MEMBER_ADJUSTMENTS.md) on effectively cancelled fixed contracts at active/closing locations under existing product gates. The checklist's invoice-balance count now compares original fee minus credit notes against receipts: it includes remaining debt **or** an amount owed back. A credit note alone never clears an unreturned member liability. Other counters and the archival block retain their existing limitations.

## Rollout and checks

Use the guarded operator script from `apps/api` with the explicit configured project:

```sh
node scripts/supabase-products.mjs --preflight-lifecycle --project=axhuylprunsmngrmknwp
node scripts/supabase-products.mjs --validate-lifecycle --project=axhuylprunsmngrmknwp
node scripts/supabase-products.mjs --upgrade-lifecycle --keep-existing-data --project=axhuylprunsmngrmknwp
node scripts/supabase-products.mjs --verify-lifecycle --project=axhuylprunsmngrmknwp
```

Preflight/verification are read-only. Validation combines migration and synthetic fixtures in one rollback transaction, sends no emails and changes no existing records. Apply installs only the reviewed migration; it refuses an installed/partial lifecycle and does not close any site. Network/database operations may require approval. Do not reapply an installed migration. Forward corrections need a new numbered migration; do not drop receipts or reset business data.

The sequence above describes **pre-install rollout**, not commands to rerun against the now-installed project. After installation, use `--verify-lifecycle` for read-only verification or `--test-lifecycle-rollback --project=axhuylprunsmngrmknwp` for synthetic rollback assertions against the installed functions. Do not run `--validate-lifecycle` again there: it intentionally contains the unapplied migration DDL. Post-install rollback checks also confirmed cross-business denial and unchanged inactive-site handling.

Mocked API/Node-rendered UI tests cover owner denial, strict input/response validation, safe conflicts, missing migrations, retention and confirmation states. `npm run test:foundation-db` uses a private low-memory temporary PostgreSQL cluster with TCP disabled. Real SQL tests cover failed/incomplete-order rollback, replay, trigger denial, retained credits/receipts, allowed closeout and two competing sessions with order-first and closing-first outcomes. It is a schema-shaped fixture, not a full Supabase restore or performance test.

## Manual acceptance — Suraj's device only

Use a **dedicated test location**, not a location you want to reopen soon. No browser/cursor automation or heavy build is required.

1. Open Business locations → Closure checklist. Confirm the initial state is Active and review obligations. Provide a reason and check the explicit acknowledgement; Start closing must remain disabled until both are valid.
2. Start closing, refresh/relogin, then select that site. Expect a persistent Closing label and closeout notice; existing rows and counters remain. New member/plan buttons are disabled. New POS, restaurant/QR, reservation or room-service commitments must fail, including from an old open browser tab.
3. Complete a pre-existing order/attendance operation or settle a pre-existing authorized invoice/folio. Check retained receipts and remaining balances. Finishing an obligation must not imply that the location was archived.
4. Attempt member/plan/location deletion: expect a disabled control or an explicit conflict, never removed history. Archive remains unavailable even at zero counts. Another active location must still accept permitted commitments.
5. If a request times out, refresh or retry **the same** closure request. Do not change reason/key to guess whether it committed. Staff/non-owner accounts must not receive closing controls or close through a copied endpoint.

Still required: manual device acceptance; full legacy API/RLS/product-scope audit; privileged-action MFA/recent reauthentication (IAM-05); transactional legacy orders/enrollment; product-expiry closeout policy; complete member/receipt/refund ledgers; archival/revocation/export workflows; backup/restore and load evidence. No coverage percentage or production-readiness claim is made.
