# Fixed-period member contracts

Author: Codex, updated 6 October 2026. Implements the approved fixed-period portion of DEC-02 toward MES-02/MES-03/MES-11/MES-12. The initial new-member slice is extended by migration 026's sequential renewals and 027's service-only cancellation. This is not complete M1.

## Accepted rules and delivered boundary

15 October security follow-on: service cancellation and its saved-request replay require current persisted ownership and recent signature-verified MFA. The owner verifies through the [business security gate](BUSINESS_OWNER_SECURITY.md); saved cancellations retain their original identity/payload. Contract creation, renewal and collection permissions remain as previously documented. This is not complete owner/manager privileged-action acceptance.

Suraj approved frozen purchased price, service dates and meal windows; template edits affect future purchases; skips do not automatically refund fees or extend validity; unpaid access requires explicit location-owner/manager credit approval. Meal packs remain deferred. This approval is recorded in the SRS; pilot-facing terms and accounting/legal review remain required before sale.

**Members → Add Member** now creates a fixed-period contract. The operator selects a compatible template and explicitly confirms its full fee for the chosen inclusive dates. There is no implicit monthly renewal or proration, even though the legacy template column is named `price_monthly`. Templates with per-meal charges or automatic absence credits cannot be used. New template creation accepts only positive fixed fees, distinct supported meal windows and no automatic absence-credit rule. Existing templates and memberships are not rewritten.

One service-only database transaction creates the member profile, subscriber, immutable contract and one invoice. The member profile is a contact record, not a new login or password. Only the authenticated business owner or an admin/manager assigned to that location can create the contract. New purchases require approved business, active location and active/trial MessMaster access. The server compares the displayed expected terms to the locked template; stale terms reject the entire request.

Without credit approval the subscriber remains paused and attendance is unavailable. Partial receipts do not activate access. A complete staff-recorded collection activates the member; actual service eligibility still depends on the contract dates and frozen meal windows. A manager may instead approve unpaid access at purchase with a reason. The contract retains that actor and reason; its invoice remains due and no payment is invented. This is not bank verification.

Database guards reject contract changes, fixed-bill repricing/deletion, another monthly bill for that member, term extensions, and attendance outside the purchased windows or without payment/approved credit. Plan edits cannot change the frozen price or meals. Attendance marked absent does not change the invoice or expiry. API displays read the snapshot for fixed members and the original template for legacy members.

## Deliberate limits

- The initial release created one contract for a new member. The renewal increment retains that member/profile and adds another frozen contract and bill. Renewals are sequential: the next start must be strictly after the latest purchased end, even if that older bill is unpaid or cancelled. Overlapping periods, including different meal windows, are unsupported in this release. Owner service cancellation is available below; [fee credits after effective cancellation](MEMBER_ADJUSTMENTS.md) are now available. Other adjustments, reversals and refunds remain unimplemented.
- New people with similar names/phones are not automatically merged. Duplicate-person detection and reviewed identity linking remain open; operators must check the existing member list before adding someone. A repeat HTTP request is deduplicated, but two intentional new requests are not assumed to represent the same person.
- Existing subscribers remain `billing_mode=legacy`, with their old attendance/monthly-billing rules. The monthly generator excludes new fixed-period members. No historical prices, bills, credits or entitlements are converted. Legacy contract migration requires specific owner approval and reviewed source terms.
- Attendance guards enforce these fixed terms, but attendance remains the legacy marking workflow, not atomic session redemption, cutoff forecasting or the future meal-credit ledger. Bulk marking is not an all-or-nothing transaction. Complete capacity enforcement, renewal/aging reports and full permission/RLS/realtime review remain open.
- Account reports may still use legacy active-status summaries; those are not date-aware contract forecasts. Members and the attendance grid now resolve the contract for the service date and check that contract's own funding. The original subscriber dates/status are retained for history and are not authority for renewal entitlement. Expired product write restrictions are unchanged, including HTTP retries.

## Retry recovery

Before sending, the form stores the validated request and UUID key in session storage scoped to actor, organization and location. On an uncertain response, reopen **Add Member in the same tab** and retry the saved request. The database returns the original contract/bill. Do not create another request merely because an earlier response was lost.

Only an explicit known `not_created` rejection clears the draft for editing. A key conflict, denied access or product expiry does not prove an earlier attempt failed. The form rejects mismatched response terms. Storage is tab-local: clearing it, closing the tab or using another device can lose recovery context. Reconcile with an operator before making a new request in that case. No durable cross-device recovery is claimed.

## Migration and verification

Migration 025 adds the contract table and legacy marker without converting existing financial terms. It revokes direct subscriber insertion; the old enrollment API returns `FIXED_CONTRACT_REQUIRED` before creating any profile. The API and migration must roll out together. It also serializes receipt collection with location commitment writers to allow safe paid-member activation; this increases serialization at each location and requires future throughput measurement.

The migration and rollback fixtures passed on an isolated PostgreSQL database and in a Supabase rollback rehearsal; migration 025 was then installed on 5 October 2026. Concurrent native tests cover repeated signup creating one member/bill and independent partial collections settling/activating once. No browser automation, provider payment or customer communication was performed. Existing financial terms were not converted and synthetic verification records were rolled back.

Migration 026 removes the one-contract-per-member restriction, retains one invoice per contract, and locks the stable member before checking its complete purchased history. Its deferred invoice foreign key permits the contract and its bill to be created atomically, while the bill guard rejects unlinked extra bills or reassigning a legacy bill to a fixed member. It replaces the attendance guard with per-date/per-contract funding checks. No existing member, contract or invoice values are rewritten. See the database README for installation status; rehearsal alone is not installation.

Migration 026 was installed and verified on 6 October 2026. Synthetic Supabase verification rolled back cleanly; zero-row REST requests confirmed the member-history and invoice relationships without returning customer records. The completed unit suites total 400 passing tests, alongside local database concurrency checks, workspace typechecking and structure/document checks. These checks do not include browser/device acceptance. Restart the existing development session once with `npm run dev` to load the coordinated API and workspace changes.

Pre-install operator rehearsal (private connection configuration and TLS verification required):

```sh
node apps/api/scripts/supabase-products.mjs --preflight-contracts --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --validate-contracts --project=axhuylprunsmngrmknwp
```

An approved installation uses `--upgrade-contracts --keep-existing-data` with the same explicitly approved project. After installation, use `--verify-contracts` instead of reapplying migration 025. Verification creates only synthetic fixtures inside a rolled-back transaction. Corrections to installed SQL require a forward migration.

## Manual acceptance on your device

1. Restart the existing development session once with `npm run dev`. Sign in with your confirmed owner account and use a dedicated test location with active MessMaster access.
2. In Plans, create a ₹3,000 fixed-fee lunch template. In Members → Add Member, enter a synthetic member and inclusive service dates covering today. Leave credit approval unchecked and confirm the agreed terms.
3. Confirm one member and one ₹3,000 bill in Dues. The member must be paused/awaiting payment and absent from the eligible attendance list. Do **not** click monthly generation to create this contract bill; it already exists.
4. Record a synthetic ₹1,000 cash receipt. Dues must show ₹2,000 remaining; access must stay blocked. Record ₹2,000: access becomes active for the purchased dates and lunch only.
5. Mark a valid lunch absent. Confirm the fee and final service date remain unchanged. The purchased terms must not be editable from the member card.
6. Add a second synthetic member with credit approval and a meaningful reason. Confirm access is permitted within its dates, the full invoice is still due, and no collection was created by approval.
7. With a manager assigned only to another location, verify contract creation is denied. Check that legacy members retain their existing records and bills. No database role editing is needed for this test; use the existing invitation workflow.

Template-change, stale-submit, uncertain-response, direct-write and concurrency cases are covered by automated isolated tests; do not edit database financial rows or intentionally disrupt real payments to simulate them. HUMAN REVIEW REQUIRED: device usability, manager approval wording, member-facing terms and later cancellation/refund policy. Unit success is not a production release certificate.

## Renewal workflow and manual checks

In Members, fixed-period members now have **Purchased contracts** history and **Renew membership**. Review the next dates, meal windows and fee, then confirm. The form suggests the day after the latest purchased end, but the operator must agree and confirm the actual dates. Gaps are allowed and grant no access. Renewing does not change or settle older bills; it does not carry credit approval from an older period into a new one. Each renewal needs full collection of its own bill or a newly recorded manager credit reason.

The member card distinguishes active, awaiting-payment, scheduled and expired based on today's contract using Asia/Kolkata for the India-focused workspace. Attendance uses the requested service date. Paying a future renewal cannot unlock an unpaid earlier period. A current paid contract cannot unlock an unpaid later period. At the period boundary, access is derived on the next server request; no midnight activation job is required. UI data may require refresh after another operator acts.

1. Use an existing synthetic fixed-period member; note the member identity and original contract/bill. Legacy members deliberately have no renewal action.
2. Open Renew membership. Select a compatible template and a period after the latest purchased end. Review and confirm the fee; leave credit approval off for this test.
3. Confirm there is still one member, with another entry in Purchased contracts and one additional bill in Dues. The original price/dates/meals must remain unchanged.
4. Confirm a start on the old final day is rejected; the day after it is valid. A second fresh request for the same purchased period must be rejected, not produce another bill. Use the retained request to recover an uncertain result rather than creating another.
5. Record only a partial synthetic receipt for the renewal. On its service date, it must remain ineligible. After full collection, only its purchased dates/meals become eligible. An older unpaid bill must remain due and must not gain access from the renewal's payment.
6. Test another period with a new explicit manager credit reason. Its bill remains due, and the history displays credit approval separately from a receipt. A gap between periods must not grant attendance access.

Browser/cursor automation remains disabled. Concurrency, cross-location denial, closing-site denial, stale prices and lost-response recovery are covered with isolated automated tests; manual checks establish device usability, not a reason to modify database financial rows.

Renewal operator commands use `--preflight-renewals`, `--validate-renewals`, `--upgrade-renewals --keep-existing-data`, and `--verify-renewals` on `apps/api/scripts/supabase-products.mjs`, with the explicitly approved `--project=axhuylprunsmngrmknwp`. Pre-install validation rolls back migration and fixtures; post-install verification rolls back only fixtures. Do not reapply migration 026. API and database changes must deploy together: the member relationship changes from one contract object to a contract array. The new API normalizes both shapes, and invoice-to-contract remains one-to-one.

Remaining work includes audited financial adjustment/refund, cancellation restoration or replacement during the original period, legacy conversion, duplicate-person review, automated renewal/overdue queues, messaging, complete contract-history pagination for long-lived accounts, capacity checks and atomic meal-session redemption. No new pricing, grace or meal-pack policy was inferred from renewal approval.

## Owner service cancellation

Delivered 6 October 2026: **Members → Purchased contracts → Cancel service**. Only the persisted business owner can submit a cancellation; having an admin/manager role or a client-side owner flag is insufficient. This is service-only, not a financial correction or refund policy. The existing bill stays collectible at its full agreed fee, recorded money stays recorded, and no funds are moved. A later receipt or existing credit approval cannot override the cancellation.

Choose the first day **without** service. It must be today or later in **Asia/Kolkata**, within the purchased start/end dates. Any existing present or absent mark from that date through the original end blocks the decision; choose a later date rather than erase history. Cancellation and attendance use the same location lock: whichever commits first prevents the other incompatible operation. Earlier eligible dates and separately purchased later contracts are unaffected. The member card becomes cancelled on the effective date, without a scheduled job; refresh after another operator acts.

The append-only audit retains the owner ID, timestamp, effective date, reason and retry receipt. The original purchased dates, fee, meal windows and policy remain unchanged. Cancellation cannot currently be undone, backdated or used to purchase a replacement inside the original period. A future contract may be cancelled from its first day. Active or closing locations are supported. Existing product-expiry HTTP restrictions remain, including saved-request replays; expiry closeout policy is still an open release gate. Legacy memberships are not converted. Legacy dashboard/closure counters are not yet contract-cancellation-aware and may overstate active members; archival remains blocked.

The form saves a request in tab-local session storage scoped to the owner, organization and contract. After an uncertain result, reopen the same contract in the same tab and use **Retry saved request**. **Review cancellation** remains available to the owner when a cancellation already appears, so its saved request can still be verified. Never generate a new key merely after a timeout. Only known rolled-back errors permit editing. Closing the form does not cancel a sent request. Clearing storage or switching devices requires operator reconciliation; cross-device recovery is not implemented.

### Installation and verification

Migration **027 was installed and verified in Supabase on 6 October 2026** after isolated concurrency checks and an actual-schema rollback rehearsal. No existing memberships were cancelled and no existing contracts, invoices or payments were rewritten. Synthetic post-install verification rolled back; a zero-row REST request confirmed the nested cancellation history relationship without returning customer records. The completed unit suites total **438 passing tests**; browser/device acceptance is not included.

Guarded operator commands are `--preflight-cancellations`, `--validate-cancellations`, `--upgrade-cancellations --keep-existing-data`, and `--verify-cancellations`, on `apps/api/scripts/supabase-products.mjs` with `--project=axhuylprunsmngrmknwp`. Rehearsal is pre-install only. Do not reapply 027 or edit installed SQL; use forward migrations from 028. Deploy database/API/workspace together because the read selection now includes cancellation history. Keep the database protection if rolling back a UI release; do not restore an older attendance guard.

### Manual cancellation acceptance

1. Restart the existing development session once with `npm run dev`. Sign in as your confirmed owner and use synthetic members at a dedicated test location with active MessMaster access.
2. Open a paid or explicitly credit-approved fixed-period member. In Purchased contracts, select **Cancel service**, choose today or a future date with no attendance on/after it in that period, enter a reason and confirm the service-only warning.
3. Verify the history shows the effective date/reason, original fee/dates stay unchanged, and Dues and collections are unchanged. The member must be ineligible for attendance on/after the chosen date, even if its full bill is paid later.
4. Verify earlier eligible dates and an independently funded later renewal still work. A cancellation may not overlap recorded attendance or start outside the purchased dates. If today's attendance exists, try a later unused date.
5. Sign in with a same-location manager: renewal/collection authority does not provide cancellation authority; the owner cancellation buttons should be absent. Recheck the owner's result after refresh.

HUMAN REVIEW REQUIRED: owner confirmation wording, member-facing terms and manual device acceptance. As of 7 October, [explicit fee-credit adjustments](MEMBER_ADJUSTMENTS.md) are available only after cancellation takes effect. Receipt/credit-note reversals, refund approval/reservation and evidence of returned funds remain separate work; this does not satisfy the complete MES-12/OPS-05 refund workflow or make the platform ready for unrestricted paid launch.
