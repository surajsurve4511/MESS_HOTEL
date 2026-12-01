# Fixed-period MessMaster pilot policies v1

Decision date: 14 October 2026. Suraj delegated policy drafting and product decisions to Codex, requesting professional, strict owner safeguards. These are accepted **implementation decisions** under that delegation. They are not qualified legal/accounting approval, signed customer terms or paid-release authorization. Commercial use requires the documented release gates, named operators and qualified DEC-11 review. Existing purchased terms and records remain unchanged.

Scope: fixed-period MessMaster, manual merchant receipts and staff-assisted member service. DineMaster/StayServe sales, meal packs, integrated merchant payment/refund dispatch, campaigns and imports remain excluded. SaaS money remains separate. This advances DEC-02/07/11 without accepting unrelated prices, grace periods, tax treatment or reliability promises.

## Purchased terms and cancellation

Before purchase disclose and snapshot the merchant, member, location, inclusive dates, meal entitlement, agreed fee, payment schedule, approved credit and cancellation/contact terms. Record policy version and acknowledgment. Taxes require reviewed seller configuration. Later template/menu/policy edits cannot rewrite a purchase.

Ordinary fixed-period skips/leave do not automatically reduce fees or extend validity. Eligibility requires payment or explicit named owner/manager credit under existing rules. Cancellation records a prospective first-excluded service date, reason and member notice; it does not erase debt, attendance or prove a refund. Renewal retains member identity with a new non-overlapping period.

The merchant may approve a specific bounded fee reduction after effective cancellation through the existing credit-note workflow. No automatic daily proration, blanket forfeiture, percentage deduction or hidden cancellation fee is introduced. Service failure and legally required remedies receive documented owner review; a blanket “no refunds” clause cannot exclude statutory rights. Unsupported remedies must be recorded and escalated, not falsely shown complete or ignored.

## Receipts, authority and corrections

Cash and staff-entered UPI/card/bank transfers are manual evidence. A typed reference/screenshot is not bank/provider verification. Confirm bill, amount, currency, payer and tender; issue the recorded receipt. Never request an OTP, UPI PIN, card security code or account password.

Issued bills, purchased terms, receipts and adjustments remain immutable. Corrections link the original, actor, reason, evidence and request identity. Duplicate references/disputed collections enter reconciliation; never delete records, allocate a receipt twice, count owed money as sales or automatically offset another member/contract.

Only the current persisted merchant owner approves fee credits, refund reservations and posted financial corrections. Authorized location managers may collect and request refund review; they cannot approve or attest a returned refund. Platform-admin status grants no merchant authority. Approval, returned-money recording and reconciliation require recent verified MFA under the existing 15-minute assurance rule, a reason and append-only audit. This coverage must be implemented and tested before sale.

## Liability-backed refund eligibility

The first refund implementation returns an **already recorded member liability on a fixed-contract invoice**, after effective cancellation and approved fee credit. It does not calculate a new fee remedy. Active/legacy disputes and receipt reversals need their own linked-correction implementation and evidence. A software restriction cannot extinguish a valid external/legal claim: record and escalate it, then reconcile the authorized remedy through supported postings.

Use integer INR paise and authoritative records:

- `adjustedCharge = originalBill - postedFeeCredits`
- `received = eligible posted receipts`
- `returned = completed refund postings`
- `reserved = approved refunds not completed or reconciled as not returned`
- `availableRefund = max(received - adjustedCharge - returned - reserved, 0)`

A new reservation cannot exceed this amount or eligible receipt funds remaining after returns/reservations. Returned and reserved amounts never count twice. Funds cannot be pooled across invoices/members/businesses. A later correction cannot reduce backing liability below returns/reservations; resolve it through a reviewed linked correction. Original bills/receipts remain visible.

Example: ₹3,000 billed/received, ₹500 fee credit → ₹500 liability. Reserving ₹300 leaves ₹200 available. Completing that return leaves ₹200 owed and no reservation. A concurrent ₹250 reservation must reject.

## State transitions and return evidence

| State/action | Required authority/evidence | Effect |
| --- | --- | --- |
| Requested | Scoped staff/owner; invoice, requested amount, reason | Review queue; no reservation/payment |
| Rejected/withdrawn before approval | Owner reason and member communication | Retain request; liability remains |
| Approved and reserved | Current owner, recent MFA, current balance review and atomic invoice/receipt locks | Reserve once with approval/audit/request receipt |
| Dispatch recorded / outcome uncertain | Owner records manual external attempt/reference | Reservation remains; no automatic resend/release |
| Returned | Owner, recent MFA, date, tender, verified recipient, acknowledgment/evidence and applicable reference | Post one immutable return and consume reservation |
| Reconciled not returned | Owner, recent MFA and evidence that funds were not returned | Linked audited release; liability remains payable |

Approval and reservation commit atomically; there is no approved-but-unreserved gap for competing refunds. These actions do not initiate bank/provider transfers. **Returned — staff recorded** differs from provider-confirmed settlement. One owner may approve and record a manual return; do not describe this as independent verification or invent a second approver.

Prefer the original tender and verified payer. Cash/different-tender exceptions need an owner reason, recipient verification and member acknowledgment. Collect only necessary destination/evidence data and keep it out of shared kitchen/staff views. Disputed evidence/destination remains pending and escalated, never marked returned just to clear closing.

Save scope, exact payload and request identity before sending a transition or making a manual external attempt. Identical retries return the original receipt; changed payload/key reuse conflicts. Timeout, outage, lost tab and uncertain bank outcome do not authorize another payment. Pre-dispatch withdrawal can release a reservation only through an owner record establishing no transfer attempt occurred. After dispatch, release requires reconciled non-return. Cross-device recovery inspects saved requests before creating another identity.

## Complaints and operating safeguards

Before launch name real merchant/platform grievance contacts, addresses, channels, hours, responders and escalation. Give each complaint a reference and a copy of its recorded content. Adopt internal targets of acknowledgment within 48 hours, routine evidence review within five working days and resolution within one month, or a shorter applicable requirement. Applicability/statutory duties require review; support capacity must exist before publishing promises.

Process accepted refunds promptly within applicable requirements. Show uncertain bank/provider outcomes, next update and responsible owner honestly. Do not impose an undisclosed fee, demand complaint withdrawal, retaliate, or promise bank timing outside the merchant's control. Explain calculations, evidence status, decision and next step plainly. Manual sharing is not a delivered automated message.

Owner protection comes from clear terms, evidence, restricted authority, exact balances, MFA, retained audit and reconciliation. It does not require retroactive charges or exclusion of mandatory remedies. Retain ledger/audit/complaint evidence under a qualified, purpose-based schedule; remove unnecessary attachments through reviewed processes without destroying required history. Do not guess a universal retention period or claim GST/privacy compliance.

## Closeout, security and adoption

Closing stops new commitments while preserving authorized resolution of existing contracts, debt, refunds and history. Owed, reserved/uncertain returns and unresolved obligations block archival. Account/location deletion cannot erase them. Expiry closeout and security-suspension assistance still need DEC-05 implementation/review before pilots can create obligations those controls would strand.

No shared passwords, support impersonation or MFA bypass. Lost-factor recovery requires independent identity verification and audited authorized provider recovery. Support needs tenant/ticket/action/time bounds. These controls require implemented operator runbooks and acceptance, not merely policy text.

Prospective customer terms require legal/accounting/security review, deployed behaviour verification and scoped signoff. Refund state transitions, corrections and owner MFA are intended controls, not certified implemented by this document. Review seller/tax/invoice treatment, mandatory remedies, consumer/e-commerce applicability, privacy notices and retention/deletion before launch. Do not automatically backfill policy acknowledgment on old purchases.

Legal source review, 14 October 2026: [Consumer Protection Act, 2019](https://www.indiacode.nic.in/indiacode/handle/123456789/21423?view_type=browse) and [National Consumer Helpline explanation](https://consumerhelpline.gov.in/public/knowledgebasedetails/Consumer%20Protection%20Act%202019) inform the unfair-contract/remedy boundary. The [Department annual report](https://consumeraffairs.gov.in/public/upload/files/1617263115_AR2020-21_1733218509.pdf) describes e-commerce grievance acknowledgment/redress duties. The [official September 2026 announcement](https://www.pib.gov.in/newsite/erelcontent.aspx?lang=2&reg=48&relid=294532) describes amendments effective **1 January 2027**, which must not be represented as already in force. Qualified reviewers determine applicability to this merchant/platform model and recheck operative law before release.

## 16 October owner clarification

Suraj authorized original public policy drafting and supplied SURVE COMPANY, Shivaji Nagar, Pune, and the HospitalityOS brand. The implemented public notices and primary-source research are recorded in [public policies](PUBLIC_POLICIES.md). Telegram replaces WhatsApp as the selected communication channel. Public text does not certify data-retention operations, independent legal review or paid-release readiness.

Suraj also authorized selecting an open-source PMS and an affordable thermal profile. The earlier QloApps selection was superseded on 31 October 2026. Hotel operations are implemented independently and external PMS integration is outside the current scope. The raw printer profile and local submission tool require hardware qualification. See [PMS and printing limits](../operations/PMS_AND_PRINTING.md). These additions do not alter existing purchased terms, enable merchant bank transfers or approve missing meal-pack/session ledgers by implication.
