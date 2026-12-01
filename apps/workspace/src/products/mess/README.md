# MessMaster workspace

Author: Codex, 6 October 2026. Fixed-period member purchase, renewal, collections and service cancellation share the platform theme and Supabase identity. Legacy workflows remain explicitly separate.

`FixedContractHistory` renders frozen periods, per-bill funding and service cancellations. The owner-only `CancellationModal` explicitly warns that debt and receipts remain unchanged. Its client validates both requests and receipts and persists actor/org/contract-scoped tab-local retries before sending. The server/database remain authority for roles, dates, attendance and idempotency; hiding a button is not authorization.

See [rules, limitations and manual checks](../../../../../docs/operations/FIXED_MEMBER_CONTRACTS.md). Unit checks render in Node memory with no browser or cursor automation. Refunds, reversal of cancellation and cross-device recovery are not implemented.

Update 7 October: `CreditNoteControl` and `InvoiceLedger` add [explicit owner fee credits](../../../../../docs/operations/MEMBER_ADJUSTMENTS.md) for effectively cancelled fixed contracts. The client retains the approved balance with its retry key, and the ledger distinguishes debt, received cash and unreturned member liabilities. Posted-note reversal, refunds, active/legacy bill adjustments and cross-device recovery remain unavailable.

15 October: cancellation and credit-note forms mount only after the [owner security gate](../../../../../docs/operations/BUSINESS_OWNER_SECURITY.md) confirms current actor/business-bound recent MFA. Expiry/account events remove the forms without dropping persisted submitted requests; reverify and replay unchanged. The API independently checks the same policy on every attempt.

Fixed-pilot sessions, cutoff, staff skips and redemption are in `MealSessions.tsx`; consolidated member history is in `MemberStatement.tsx`. [Installation and acceptance limits](../../../../../docs/operations/FIXED_PILOT_COMPLETION.md) apply: migrations 035–038 and hosted/device acceptance are pending.
