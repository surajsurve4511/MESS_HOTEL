# Immutable Money Ledger, Corrections, and Actual Refunds

**Scope:** IMP-10 / OPS-04 / OPS-05 / OPS-06 / OPS-07 / OPS-08 / ACC-20 / ACC-26 / DEC-07 / DEC-11  
**Authority:** Migration `052_immutable_money_ledger_and_reconciliation.sql`, Migration `036_member_refunds.sql`, Migration `024_member_collections.sql`, Migration `028_cancelled_contract_credit_notes.sql`, `packages/contracts/src/finance.js`, `apps/api/src/products/mess/billing.routes.js`, `apps/api/src/lib/billGenerator.js`, `public.record_payment_reversal()`, `public.get_payment_reconciliation_queue()`, `public.transition_member_refund()`, `public.member_refund_amounts()`.

---

## 1. Architectural Scope & Core Invariants

HospitalityOS treats all monetary interactions as an immutable double-entry ledger. Financial records are never updated in place or deleted; corrections post as linked reversing entries, overpayments are tracked as explicit liabilities, and refund reservations are evaluated atomically.

### Core Invariants:

1. **Exact Integer Paise & Tender Splitting (OPS-04 / DEC-07 / ACC-20)**:
   - All charges, line items, taxes, fees, and tips are computed on the server in integer paise (`paise = round(amount * 100)`).
   - Split tenders across multiple payment methods must reconcile exactly to the total amount:
     `sum(tender.amountPaise) === totalPaise`.
   - Any split sum mismatch is rejected with `SPLIT_SUM_MISMATCH`. Float math and unallocated rounding drift are strictly forbidden.

2. **Append-Only Immutability & Linked Corrections (OPS-05 / DEC-07)**:
   - Once issued, payment receipts and billing records are append-only. Triggers (`retained_payment`, `retained_collection_request`, `retained_payment_reversal`, `retained_member_refund_case`) throw `RECEIPT_IMMUTABLE` on any `UPDATE` or `DELETE`.
   - Tender corrections post as linked reversal entries via `record_payment_reversal()`.
   - A reversal appends a negative payment row (`amount = -original.amount`, `reversal_of = original.id`) and logs an immutable audit receipt in `public.payment_reversals`.
   - An already-reversed payment cannot be reversed again (`PAYMENT_ALREADY_REVERSED`).
   - The associated invoice status updates truthfully (e.g. from `paid` back to `partial` or `generated`).

3. **Overpayment Liability Tracking (OPS-05)**:
   - When net payments exceed the net billed obligation (e.g. customer overpaid or an owner credit note reduced billed debt after collection), the excess is tracked as an explicit debt liability (`memberCreditPaise`), **never as extra revenue**.
   - Overpayment liabilities are reported in the reconciliation queue for audit and potential refund.

4. **Atomic Refund State Machine & Eligibility Bounds (OPS-05 / ACC-20)**:
   - Member refunds proceed through seven explicit states:
     `requested` → `approved` → `dispatched` → `returned` (successful return)
     or `rejected`, `withdrawn`, `failed_reconciled` (failed payout reconciled).
   - Atomicity and Reservation:
     - Upon approval or dispatch, funds are atomically reserved:
       `availableRefundPaise = memberCreditPaise - returnedPaise - reservedPaise`.
     - Competing parallel refund requests exceeding `availableRefundPaise` are rejected with `REFUND_EXCEEDS_AVAILABLE`.
     - An uncertain or failed payout does not release the reservation while in `dispatched` state; reservation is released **only** after explicit operator reconciliation (`reconcile_failure`).
   - Fee credit notes (`member_invoice_credit_notes`) reduce debt but are not cash returned.

5. **Distinct Payment Evidence Types (OPS-06)**:
   - Payments carry an explicit `evidence_type`:
     - `provider_verified`: Automated gateway webhook capture.
     - `manual_upi`: Staff-entered UPI UTR reference.
     - `manual_card`: Staff-entered terminal auth code.
     - `manual_bank`: Staff-entered bank transfer / NEFT / RTGS reference.
     - `cash_handed`: Physical cash handover with recipient acknowledgement.
   - Staff-entered references and screenshots are **never** labelled bank-verified.

6. **Reconciliation Queue & Duplicate Reference Detection (OPS-06 / ACC-26)**:
   - `get_payment_reconciliation_queue()` provides automated operational oversight:
     - **Duplicate References**: Groups repeated references (e.g. reused UPI UTRs across invoices) with payment IDs, dates, and amounts for manual review.
     - **Unsettled Refunds**: Flags cases in `dispatched` or `failed_reconciled` states requiring confirmation.
     - **Overpayment Liabilities**: Identifies accounts where funds received exceed net billed obligations.

7. **Reviewed Document Disclosures (OPS-08 / DEC-11)**:
   - In accordance with DEC-11, customer-facing bills are labeled as commercial "Bill / Receipt" or "Order Receipt".
   - Documents carry the required disclosure:
     `"Commercial Bill / Receipt for services rendered. Not a certified GST Tax Invoice. Subject to DEC-11 qualified legal and accounting review."`
   - Automated tax compliance is not claimed without qualified legal and accounting approval.

---

## 2. Refund State Machine

```
               ┌──────────┐
               │ requested│
               └────┬─────┘
                    │
         ┌──────────┴──────────┐
         │                     │
         ▼                     ▼
    ┌──────────┐          ┌──────────┐
    │ approved │          │ rejected │
    └────┬─────┘          └──────────┘
         │ (Funds Reserved)
         ▼
    ┌──────────┐
    │dispatched│◄─── (Uncertain Network / Payout State)
    └────┬─────┘
         │
    ┌────┴─────────────────┐
    ▼                      ▼
┌──────────┐         ┌──────────────────┐
│ returned │         │ failed_reconciled│
└──────────┘         └──────────────────┘
(Paid to Member)     (Reservation Released)
```

---

## 3. API Surface

| Endpoint | Method | Role / Security | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/billing/reconciliation` | `GET` | Admin / Manager | Fetches reconciliation queue: duplicate references, unsettled refunds, overpayment liabilities. |
| `/api/billing/payments/:id/reversal` | `POST` | Owner + Recent MFA | Posts a linked payment reversal entry. Reopens invoice. |
| `/api/billing/refunds/:invoiceId` | `GET` | Admin / Manager | Reads refund balance, cases, and paginated event history. |
| `/api/billing/refunds/actions` | `POST` | Staff (request) / Owner + MFA (approve, dispatch, return, etc.) | Executes atomic refund transitions. |

---

## 4. Verification Evidence

- **Native PostgreSQL Verification Suite**: `scripts/test-immutable-money-ledger-db.mjs`
  - 22 automated database-level assertions passing:
    - Receipt immutability rejecting in-place `UPDATE` and `DELETE` on payments with `RECEIPT_IMMUTABLE`.
    - Payment reversal appending linked negative payment row with `reversal_of` pointer.
    - Invoice status rolling back from `paid` to `generated` upon reversal.
    - Double-reversal rejection with `PAYMENT_ALREADY_REVERSED`.
    - Idempotent reversal replay.
    - Explicit `memberCreditPaise` overpayment liability calculation.
    - Refund request, approval, and atomic reservation.
    - Rejection of competing parallel refunds exceeding available funds (`REFUND_EXCEEDS_AVAILABLE`).
    - Dispatched state preserving reservation during uncertainty.
    - Reservation release only upon explicit `reconcile_failure`.
    - Reconciliation queue flagging duplicate UPI UTR references with exact occurrence count.
    - Verification that manual UPI references are categorized as `manual_upi`, never `provider_verified`.
- **Unit Test Suite**: `apps/api/src/tests/immutableMoneyLedger.unit.test.js`
  - 13 unit tests verifying tender split summation, evidence type schemas, reversal contracts, and DEC-11 disclosure.
- **Restaurant Bills Regression**: `apps/api/src/tests/restaurantBills.unit.test.js` (16 tests passed).
