# Cancelled-contract fee credits

Author: Codex, 7 October 2026. Partial implementation of MES-11/MES-12 and OPS-04/OPS-05. This is not the complete adjustment/refund ledger or paid-launch approval.

## Delivered boundary

15 October follow-on: credit approval and saved-request replay also require current persisted ownership and recent signature-verified MFA at the API. The owner verifies through the [business security gate](BUSINESS_OWNER_SECURITY.md) before opening credit controls. Existing draft identities, ledger/receipt snapshots and SQL are unchanged; an assurance denial does not cancel an earlier uncertain decision.

In **MessMaster → Dues**, the persisted business owner can open **Credit note / review** on a fixed-contract bill. Service must already have been cancelled, with the first excluded date reached in Asia/Kolkata. Scheduled future cancellations, active contracts and legacy bills cannot receive these credits. This conservative boundary avoids changing the purchased access policy or making an unpaid active contract eligible through a financial adjustment.

The owner explicitly enters an amount and reason and confirms the displayed result. There is no automatic refund percentage, fee proration, skipped-meal discount or tax calculation. This is an internal fee-credit record, not a claim of GST-compliant documentation. Member-facing financial terms and accounting/legal review remain DEC-11 release gates.

One service-only PostgreSQL transaction checks the authenticated owner, organization, location, active/trial MessMaster access, effective cancellation and original bill. Managers may record collections under existing location authority but cannot issue credit notes. Active and closing locations are supported; expired SaaS HTTP write restrictions are unchanged.

The original bill, purchased fee/dates, receipts and attendance are never edited. Each append-only credit note retains its original invoice, business/location, source product, INR amount in integer paise, owner, reason, creation time and request receipt. Cumulative credits cannot exceed the original billed fee. A credit cannot restore service or affect another renewal. Posted credits cannot currently be reversed; use synthetic records for acceptance.

## Balance meaning

Adjusted charge = original fee − credit notes. Remaining debt = max(adjusted charge − money received, 0). Money owed back = max(money received − adjusted charge, 0). Debt and money owed back cannot both be positive for the same bill. This increment has no refund entries; all received receipts remain unchanged.

| Original fee | Received | Fee credit | Still due | Owed back, not refunded |
| --- | --- | --- | --- | --- |
| ₹3,000 | ₹1,000 | ₹500 | ₹1,500 | ₹0 |
| ₹3,000 | ₹3,000 | ₹500 | ₹0 | ₹500 |
| ₹3,000 | ₹0 | ₹3,000 | ₹0 | ₹0 |

New collections cannot exceed the adjusted debt. Dues and the legacy Finance screen distinguish the original fee, credits, received money, adjusted charge and member liability. A bill settled partly or wholly by credit is not displayed as fully collected. Database `invoices.status` retains its original full-cash-collection meaning; it is not authority for adjusted remaining debt. Cancellation remains the authority stopping service even after full payment.

Monthly dashboard dues now subtract partial receipts and fee credits; the member liability is shown separately. Its cash collection metric still has the existing **collections on paid monthly bills** scope, not all cash received or profit. Dashboard alerts exclude zero adjusted debts. The closure checklist's invoice-balance count includes either remaining debt or money owed back. Archival stays blocked; legacy active-member counters remain conservative and are not full cancellation-aware forecasts. Bill-list summaries cover the displayed page, not a complete statement/export or all-history reconciliation. Long-history pagination and reporting completeness remain open.

## Retry and concurrent decisions

The form stores the full decision, UUID key and reviewed `{billedPaise, paidPaise, creditPaise}` snapshot before sending. Storage is scoped to owner, organization and invoice. A stale snapshot rejects the whole transaction: a cashier recording money or another owner decision requires the amount and resulting liability to be reviewed again. Location/invoice locks serialize these writers.

An identical retry returns the original receipt, including the original balance at that decision. It is not a refreshed balance. Reusing a key with another amount, reason, snapshot or actor conflicts. After an uncertain response, reopen the same bill in the same browser tab and retry the saved request unchanged. Do not approve a new note merely because a response was lost. The review action remains available after the uncredited fee reaches zero.

Only known `not_issued` rollbacks release editing; authorization failure, product expiry, key conflict, malformed receipt and network error do not. Clearing browser storage or switching devices can lose recovery context; reconcile the audit before any new request. Cross-device recovery is not implemented. Old collection receipts still replay their original amounts, even after subsequent credits. New collection receipts include optional `creditPaise`; clients validate received + credit + remaining = original bill.

## Installation and verification

Migration **028 was installed and verified on 7 October 2026** after isolated transaction/concurrency checks and a Supabase rollback rehearsal. Installation issued no credit notes and rewrote no existing bills, receipts or purchased terms. Post-install synthetic fixtures rolled back, and a zero-row REST request verified the invoice/credit/cancellation relationships without returning customer data.

The guarded script is `apps/api/scripts/supabase-products.mjs`, always with the explicit project `--project=axhuylprunsmngrmknwp`:

- `--preflight-credit-notes`: read-only schema inspection.
- `--validate-credit-notes`: pre-install migration and synthetic tests inside a rollback transaction.
- `--upgrade-credit-notes --keep-existing-data`: one-time additive installation; refuses existing/partial objects.
- `--verify-credit-notes`: post-install synthetic rollback checks plus zero-row relationship verification.

Do not edit/reapply installed SQL; further changes use migration 029 or later. API, client and database must deploy together. Never restore an older collector that ignores credits or remove credit records to recover a UI release. Keep database protections and reconcile saved requests on the compatible client.

Tests cover exact paise, unpaid/partial/paid balances, explicit owner authority, tenant denial, effective dates, stale approvals, excessive credits, immutable originals, history retention, receipt replay, unreturned liability and checklist counts. Native competing sessions verify same-key replay, different-key stale approval and both credit/collection race orders. Mocked clients and server-rendered components run in Node memory; no browser/cursor automation is used.

Verification on 7 October: the unit suites total **503 passing tests** (25 Node, 94 workspace, 384 API), alongside isolated database transaction/concurrency checks, workspace typechecking, structure checks and documentation validation. Coverage percentage was not measured; these results are not device or paid-launch acceptance.

## Manual acceptance

1. Restart the existing development session once with `npm run dev`. Use a dedicated test location with active MessMaster access and synthetic members. Sign in as the confirmed owner.
2. Create a ₹3,000 fixed contract covering today. Record a synthetic ₹1,000 cash receipt, then cancel service from today before marking any attendance. In Dues, select the contract's starting month.
3. Open **Credit note / review**. Enter ₹500 and a meaningful reason. Check the preview: adjusted charge ₹2,500, received ₹1,000, remaining ₹1,500, owed back ₹0. Confirm once.
4. Check **Bill and adjustments**: original fee and receipt remain unchanged, owner/reason/time appear, and service remains cancelled. Record only the remaining ₹1,500; no further money should be collectible.
5. Use a separate fully paid ₹3,000 synthetic cancelled contract. Issue a ₹500 credit. It must show ₹500 owed back and explicitly **not refunded**; the ₹3,000 receipt must remain. Do not transfer real money to test this.
6. A same-location manager must not see the credit action and cannot submit it through the server. An active contract, future-effective cancellation or amount beyond the uncredited original fee must reject.

HUMAN REVIEW REQUIRED: owner wording, member agreement, device usability and accounting/legal review before paid use. Remaining work: credits for other contract states, linked credit-note reversals/debit corrections, receipt reversals, refund requests/approval/reservations, manual/provider returned-money evidence, reconciliation and complete statements. This feature does not send money or establish an automatic refund policy.
