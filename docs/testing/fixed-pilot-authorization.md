# FIXED-PILOT endpoint authorization review

Codex, 16 October 2026. Static review plus synthetic router/database tests; hosted revocation/device acceptance is NOT RUN. This scopes the MessMaster slice of IMP-02; platform-wide acceptance remains open.

Every `/api/subscribers`, `/api/attendance`, `/api/mess/*` and `/api/v1/mess/*` mount authenticates current identity, requires an active organization and checks MessMaster product access. `/api/billing` and `/api/v1/mess/contracts` additionally require owner/admin/manager middleware. Request bodies never supply the effective organization or actor. Location ownership/grants are read from persisted records, not a role at another branch.

| Surface | Effective authority | Resource/state enforcement |
| --- | --- | --- |
| Members/plans GET | Owner or persisted non-customer location grant | Explicit requested location belongs to organization; paginated members; frozen terms retained |
| Plan create/update | Owner or local admin/manager | Existing plan determines location on update; fixed-fee inputs only; closing commitment guard |
| Legacy member update | Owner or local admin/manager | Existing member determines location; fixed purchased terms immutable |
| Member POST, member/plan DELETE | Denied | 409; no insertion/deletion fallback |
| Menu GET/slots/publish/unpublish | Owner or persisted non-customer location grant | Explicit location ownership; linked dishes organization-scoped; existing behavior, not expanded in this slice |
| Menu week DELETE | Denied | History preserved |
| Attendance grid | Owner or local admin/manager/staff | Organization/location scope; date-specific funded entitlement |
| Legacy attendance mark/bulk | Owner or local admin/manager/staff | Fixed contracts rejected before writes; SQL also requires atomic redemption |
| Fixed purchase/renew | Owner or local admin/manager | RPC rechecks organization/product/location; immutable terms, retry conflict and non-overlap |
| Cancellation/credit | Owner with recent verified MFA | Contract/invoice-derived location; transactional eligibility/balance and immutable decisions |
| Invoice GET/generate | Owner or local admin/manager | Explicit location scope; legacy-only generation; fixed/legacy balances remain separate |
| Collection | Owner or local admin/manager | RPC derives invoice location, locks location/invoice, checks exact cap and saved retry key |
| Refund read/request | Owner or local admin/manager | Invoice-derived location; historical read/write authority checked in SQL |
| Refund approve/reject/withdraw/dispatch/return/reconcile | Owner with recent verified MFA | SQL checks owner, assurance, current version and liability; dispatched does not mean returned |
| Session GET | Owner or local admin/manager/staff | RPC checks current confirmed identity, organization, location/product; one date only |
| Session create/close | Owner or local admin/manager | Same-date immutable schedule; cutoff/closing rules; no reconfiguration bypass |
| Participation/redemption | Owner or local admin/manager/staff | Transaction checks member/location/session/contract/funding/cancellation; cutoff/window/capacity; no caller role grant |
| Member statement | Owner or local admin/manager | Member-derived location; one statement snapshot; 25 contracts/page; no portal authority |
| Location closeout | Current owner | Location belongs to organization; read does not authorize a later archive |
| Location resolve-access/archive | Current owner with recent verified MFA | Closing site, serialized obligation check, immutable closeout receipts; no debt waiver |
| Razorpay webhook | Raw-body provider HMAC | Durable inbox before provider access; local subscription mapping and provider charge verification |
| Scheduler replay | Server-only bearer secret | No customer JWT substitution; missing secret denied; bounded inbox/cutoff batches |
| Direct new table writes | Denied to browser and service role | RLS enabled, no browser policies, service-only audited RPC grants; immutable issued events |

Both versioned and requested unversioned meal/statement aliases mount the identical router/middleware. Location `/api/messes` and `/api/v1/locations` aliases share the owner and recent-MFA archive guards. Financial reads after archival remain owner-accessible; revoked staff grants do not retain operational access.

Local evidence covers malformed/forged actor input, wrong tenant, manager statement denial, no success on database failure, exact-paise balances through refund return, two-counter duplicate consumption, both cancellation/redemption orderings, request-key conflict/replay, immutable attendance, inbox fencing/reclaim and atomic application failure. Existing foundation/collection/renewal suites cover concurrent contract creation and inclusive period boundaries. This is not an authorization certification for all shared operations, exports, realtime, administrator support or other products. Those remain under parent IMP-02 and their own evidence.
