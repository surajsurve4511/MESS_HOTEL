# Member collections and staff location scope

Implemented by Codex, 3 October 2026. Increment toward IAM-03/IAM-04 and MES-08/MES-11/MES-12; not full acceptance of those requirements or an M1 release.

## Delivered behaviour

Member collections now use one database transaction. The server supplies the authenticated actor and business; clients supply an invoice, UUID retry key, positive integer paise amount, method and reference. Invoice locking serializes competing cashiers. The same key and payload return the original receipt; changing the payload conflicts. An excess collection is rejected, not converted into an advance or silently reduced.

The transaction verifies an approved business, persisted owner or admin/manager assignment at the invoice's location, active/trial MessMaster access and an active/closing location. It inserts the payment and immutable request receipt together; full original-fee collection marks the original invoice paid. Partial collections remain allocated to that invoice. Bill-list balances sum all receipts, not only paid bills, and now account separately for owner fee credits. Adjusted settlement is derived rather than relabelling a fee credit as received money. Invalid legacy balances require review rather than guessed correction. This is a **staff-recorded receipt**, not Razorpay verification, bank reconciliation or a tax invoice. Electronic methods require a reference, which is evidence supplied by staff, not proof of capture.

Shared API location guards now check persisted ownership or assignments at the requested location. A manager role at A cannot be borrowed for B's guarded manager action. The scoped list helper excludes unassigned sites. Attendance marking resolves the member within the selected site and checks active status and membership dates. It is still legacy attendance, not the atomic contract/meal-credit redemption engine required by MES-08.

StayServe staff board requests require `messId` and server-filter rooms, menu, stays, payments and orders to that property. Mutations resolve existing resource locations on the server rather than trusting a supplied location. Its order board remains bounded to the latest 500 property orders; it is not a complete history or guaranteed complete unresolved queue.

## Retry and correction rules

The shared collection form stores the complete request in session storage **before** sending it. A network failure or unverified response freezes that request; reopen the form in the same tab and use **Retry saved request**. Do not collect the money again. Paid invoices retain a review action so a lost full-payment response can be replayed. Verified receipts report the balance at that receipt, not necessarily today's balance after other collections.

Only explicit, known transaction rejections carrying `outcome: not_recorded` release the draft for correction. A key conflict, permission error or subscription error is not proof that an earlier attempt failed. Session storage survives reloads but is not durable across tab closure, other devices or cleared browser storage. If that draft is lost after an uncertain outcome, reconcile existing receipts with an operator before trying a new collection. Cross-device recovery remains open; do not bypass the safeguard by clearing storage.

Receipt edits/deletion and legacy direct payment insertion are blocked. Migration 028 now supports [owner fee credits after effective cancellation](MEMBER_ADJUSTMENTS.md): new collections are capped at adjusted debt and excess received money is an explicit member liability, not a refund. Credit notes never edit original receipts or purchased terms. Refunds, receipt/credit reversals, advances, active/legacy bill corrections and contract repricing remain unimplemented. Do not repair financial history with ad hoc SQL.

## Installed migration and operator checks

Migration `024_member_collections.sql` was rehearsed against the project's actual schema in a rolled-back transaction, installed in Supabase project `axhuylprunsmngrmknwp`, and verified on 3 October 2026. Existing business records and payments were preserved. Synthetic verification records were rolled back. Service-only RPC execution, receipt RLS and denial of direct browser/service payment insertion were verified. Installation did not record a customer payment.

From the repository root, the installed-state check is:

```sh
node apps/api/scripts/supabase-products.mjs --verify-collections --project=axhuylprunsmngrmknwp
```

This creates only synthetic fixtures inside a rolled-back transaction; it is not a purely read-only metadata check. The script uses private local connection configuration and verified TLS. Never paste credentials into commands or documentation.

For a separate approved environment that does **not** already have migration 024:

```sh
node apps/api/scripts/supabase-products.mjs --preflight-collections --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --validate-collections --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --upgrade-collections --keep-existing-data --project=axhuylprunsmngrmknwp
```

The project argument must match the deliberately approved target. Validation is pre-install only. Do not rerun the upgrade on this installed project or edit migration 024; corrections require migration 025 or later. The API must deploy together with this migration because legacy direct payment writes are now denied.

## Verification and manual acceptance

Isolated unit tests cover exact paise conversion, checked responses, preserved retry keys, ambiguous errors, partial balances, branch-role denial and attendance membership/date validation. `npm run test:foundation-db` also tests real PostgreSQL transactions: simultaneous identical retries insert once, competing different-key collections cannot exceed the balance, closing-site receipts work, and receipt mutation is denied. Live Supabase verification used rollback fixtures; concurrency tests used the temporary local database, not the shared project. Browser/device acceptance remains manual.

1. Stop the existing development session and restart once with `npm run dev`. Sign in with your confirmed account; no shared credentials were added.
2. In a dedicated test location with active MessMaster access, open Dues for a synthetic ₹3,000 bill. Record ₹1,000 cash only as a test fixture: remaining must become ₹2,000, not ₹3,000 or paid.
3. Attempt ₹2,000.01: it must be rejected without another receipt. Record ₹2,000: remaining becomes zero and the invoice becomes paid. The review action must remain available.
4. Check that UPI/card/bank-transfer requests require a reference and that the UI calls them staff-recorded, not bank-verified.
5. For an uncertain response, reopen the form in the **same tab** and retry its saved request. Expect the original receipt, not another payment. Do not intentionally interrupt real collections to test this; isolated tests already exercise lost responses.
6. With a test manager assigned only to A, verify B's attendance, guarded manager operations and StayServe board are denied. An owner can still operate both. Use separately invited test accounts, never change production roles just for testing.
7. On a dedicated already-closing test site, an existing bill can be collected while MessMaster access is active. Closing does not authorize new commitments or archival.

## Remaining business-logic work

The complete route/RLS/realtime/action permission audit is not done. Existing shared resources and legacy routes still need explicit review. The current expiry middleware still rejects collection writes after product expiry, including HTTP replays; action-specific closeout access remains an unresolved delivery item. The function's replay support does not bypass the HTTP entitlement gate.

Contract snapshots, fixed-plan versus pack rules, overlap checks, atomic redemption, immutable issued-bill adjustments, aging/renewal queues and complete financial statements remain open. Legacy bill generation and dashboard summaries must not be sold as that finished ledger. A human reviewer must accept the financial policies and permission matrix before release. AR remains on hold.
