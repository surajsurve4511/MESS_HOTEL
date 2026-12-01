# Privileged platform access and client administration

Implemented by Codex, 8 October 2026. Covers the platform-owner slice of IAM-05, ADM-01 and ADM-02; **not** full IMP-03/IMP-11 acceptance. Migrations 030–031 were rehearsed locally and against the real Supabase schema, then installed without changing existing approvals, roles or payment records. Old actions are not backfilled into invented audit history.

## Security policy v1

Every `/api/admin/*` request requires a confirmed, currently available Supabase identity, current persisted platform-admin authority, a currently verified MFA factor, and this credential's signature-verified `aal2` claims. Its most recent recognized MFA authentication must be strictly within the server-configured **15–60 minute** window, defaulting to **60 minutes** through `PRIVILEGED_MFA_MINUTES`. Future, malformed and wrong-actor authentication evidence is rejected. A recent password alone does not qualify. This is recent second-factor step-up authentication, not a claim that a fresh password is collected on each action.

The API uses Supabase `getUser(token)` for current identity and `getClaims(token)` for the credential's verified assurance/authentication-method evidence. It never trusts a decoded JWT, browser roles, editable metadata or an email-only administrator allowlist. Provider outages return retryable errors; they cannot open the directory or approve a business. Relevant provider references: [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa), [TOTP enrollment](https://supabase.com/docs/guides/auth/auth-mfa/totp), [verified JWT claims](https://supabase.com/docs/reference/javascript/auth-getclaims).

The admin app offers Supabase TOTP enrollment/verification before loading client data. Enrollment happens only after an explicit click. It never removes a verified factor, and can replace only its own unfinished enrollment. Verified account checks surround delayed factor operations; stale reads cannot populate another account's gate. QR/secret/code state stays in component memory, is cleared after success/unmount, and is never stored by application code, sent to the business API or logged. Supabase manages MFA credentials and sessions. Do not screenshot/share the setup key. The server remains authoritative even if the browser clock or UI is manipulated.

## Operator workflow

1. Run `npm run dev` from the repository root. Open the admin panel at `http://localhost:5175` and sign in with your own authorized Supabase account; there are no default credentials.
2. Verify the authenticator code. On first use choose **Set up authenticator**, scan privately in an authenticator app and enter its current six-digit code. TOTP must be enabled in Supabase Auth. A provider/configuration failure is displayed, not bypassed.
3. Search the directory and select status/page. Search is a literal, case-insensitive substring of business name/ID or owner name/email. Search length is bounded to 100; default page size is 25, API maximum 100. Equal creation timestamps use UUID as the stable secondary order.
4. Overview counts cover **all businesses matching the search**, before the selected status filter; the directory total covers that filter. No first-200 cap or client-side-only search. Loading/outages show unknown counts, not zero/healthy. Pagination is a statement snapshot, not a permanent export snapshot across requests; concurrent new businesses may change subsequent pages.
5. Review **Approve account**, **Reject application**, **Suspend** or **Restore access**, as permitted by the current status. Supply a 10–500-character reason without passwords, payment secrets or unnecessary member data. Submit the action once. An uncertain outcome must be retried with the original key/reason; the dialog freezes them after submission.
6. Open **Access history** to inspect the latest 50 scoped events. No event means no recorded post-030 transition, not proof that no historical admin action occurred.

## Transaction and API contract

`POST /api/admin/organizations/:id/{approve|reject|suspend|restore}` accepts only `{key, expectedStatus, reason}`. Actor/action come from server context/path; payment plan, period, role and actor fields are rejected. Supabase service-only `transition_business_access` rechecks current confirmed/unbanned identity and persisted platform-admin authority under locks.

Installed 031 extends 030 with this explicit review matrix. Legacy statuses are handled without normalizing existing rows or fabricating past decisions.

| Current status | Reviewed action | Result |
| --- | --- | --- |
| `pending` or legacy `pending_approval` | Approve / reject / suspend | `active` / `rejected` / `suspended` |
| `active` | Suspend | `suspended` |
| `suspended` or `rejected` | Restore after a new review | `active` |
| Unknown status | None | Fail closed |

Rejection is an application decision, not an active customer's cancellation/refund; active or suspended customers cannot be rejected. Restoration of a rejected application requires a separate reviewed reason/key; it does not renew/reset a trial. Search/filter counts expose both legacy pending and rejected records independently. A formal appeal/support ticket channel remains open work.

An actor/request-key advisory lock serializes retries across targets; an organization row lock serializes competing decisions. The reviewed status must still match. Identical retries return the immutable original receipt even if later decisions changed the business again; they never reapply an old approval. Different payload/target with the same key conflicts. A stale different-key decision conflicts. Revoked/banned admins cannot replay a request. State and immutable actor/target/time/reason event commit together. Browser execution of arbitrary-actor RPCs and direct event writes/reads are denied; the API reads history under its privileged guard.

Business eligibility is **not payment**. No action writes subscriptions, changes their periods, records cash, starts a new trial or refunds/cancels an existing obligation. A suspension stops access under existing guards but does not resolve obligations; approved security-suspension/closeout procedures remain a release gate. Legacy `/activate-plan` returns `MANUAL_PAID_ACTIVATION_DISABLED`; legacy business-ID PATCH returns `BUSINESS_TAG_CHANGE_UNAVAILABLE` until an audited rename workflow is designed.

OpenAPI: [admin access and directory](../api/admin.openapi.json). History is bounded recent history, not complete audit export. Search counts include legacy/test records and are **not paid-customer/MRR metrics**. Billing readiness reports configuration, not successful provider delivery.

## Recovery, deployment and verification

15 October follow-on: [business-owner team and fixed-financial MFA](BUSINESS_OWNER_SECURITY.md) now protects all team requests, fixed-contract cancellations and fee credits. Admin and workspace reuse the same injected authenticator helper; the platform enrollment name/verified factors and server policy are preserved. Other owner-sensitive actions, transaction-time assurance, complete audit/recovery/support and manual acceptance remain open.

Never disable MFA to recover a lost factor. Independently verify the operator and approve a documented recovery before a privileged operator uses Supabase's recovery mechanisms. No automated support impersonation, factor-reset endpoint or bypass account was added. Full independently-reviewed recovery and tenant-scoped support-grant workflows remain open. Owner/staff business-sensitive actions still need their own MFA/reauth UI/server coverage; protecting the platform console alone does not satisfy all IAM-05.

Installed 030 and 031 are immutable. Changes require a forward migration. Migration 030 adds append-only events and two service-only RPCs; 031 extends their review matrix/status counts with no automatic approval or financial backfill. Guarded project-bound commands support `--preflight-admin-access`, `--validate-admin-access`, `--upgrade-admin-access --keep-existing-data`, and `--verify-admin-access` on `apps/api/scripts/supabase-products.mjs`. The corresponding 031 flags are `--preflight-admin-rejection`, `--validate-admin-rejection`, `--upgrade-admin-rejection --keep-existing-data`, and `--verify-admin-rejection`. Never rerun upgrades against installed objects. Validation and verification fixtures always roll back and call no external Auth/email/payment provider. The verification script's 251 businesses are temporary synthetic rows, not customers.

Automated evidence: API admin/MFA/client-orchestration unit tests, all frontend typechecks, focused admin lint, isolated native PostgreSQL rollback/race tests, real-schema rollback rehearsal and installed verification. See the dated [execution record](../implementation/PROGRESS.md) for command/results.

Manual checks still **NOT RUN**: actual authenticator enrollment/code refresh/invalid code; first factor expiry at 15 minutes; signout/account switch while requests are slow; confirm no private directory before verification; approve/reject/suspend/restore and inspect reason/history; customer refresh/access denial after rejection/suspension; wrong/stale request conflict; mobile/keyboard controls. Run these yourself—no automated browser, cursor or screen control was used. Do not include QR keys or real customer data in evidence.

Customer status distinguishes suspended/rejected/legacy-pending/unknown states and offers identity-verified **Refresh business status**. After platform review, a customer can refresh the recorded decision without a new account. Restricted product/setup deep links are gated; account settings remain available. This does not complete a formal appeal/support workflow or an approved suspension/expiry obligation-closeout policy.
