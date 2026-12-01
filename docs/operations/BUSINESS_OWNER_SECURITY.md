# Business-owner sensitive access

Codex, 15 October 2026. Implements a bounded IMP-03/IAM-05 slice under the owner's policy delegation. Full privileged-action, support/recovery and release acceptance remain open. This change adds no database migration and changes no purchased terms, roles or money during deployment.

## Protected actions and policy

Every `/api/team/*` request (including directory, invitations and security status) requires current persisted merchant ownership and signature-verified recent MFA. Fixed-contract `/api/v1/mess/contracts/cancellations` and `/credit-notes` also require both before request validation or transaction invocation, including saved-request retries. The existing active-business/product and transaction authority checks remain applicable. A platform administrator is not the merchant owner.

Reuse the existing security policy: confirmed current Supabase identity, at least one currently verified MFA factor, actor-bound signed `aal2` claims, and recognized MFA authentication strictly younger than the server-configured window (`PRIVILEGED_MFA_MINUTES`, integer 15–60, default 60 minutes). A recent password, stale/future claim, browser role or editable metadata cannot qualify. Provider verification failure returns a safe retryable 503; an invalid session returns 401; insufficient assurance returns 403 `RECENT_MFA_REQUIRED`.

`GET /api/team/security-status` returns only `actorId`, `organizationId`, `verifiedAt` and `expiresAt`. It reveals no token, factor key/code or customer directory. The browser validates the actor/business and bounded whole-minute window from 15 to 60 minutes. HTTP transport uses `cache: no-store`, and the server sends no-store on verified access.

## Owner workflow

1. Sign in with the business owner's own confirmed account. Open **Team & Access**, a fixed contract's cancellation, or an eligible bill's credit review.
2. On first use choose **Set up authenticator**, scan privately with an authenticator app and verify a six-digit code. Enrollment never starts automatically. A verified TOTP factor is reused, including one already used by the same identity in the platform console. Setup replaces only an unfinished factor named `HospitalityOS business`, never verified or other-app factors.
3. After verification the client refreshes the provider session and requests server assurance; a successful challenge alone does not open team/financial controls. The server checks every subsequent request.
4. At expiry, signout or account/session change the gate hides sensitive children, clears setup/code state and rechecks current authority. Expired timers also recheck when the tab regains focus/visibility. Retries show unavailable verification honestly rather than adopting old data.
5. If a submitted cancellation/credit outcome is uncertain, retain its existing actor/business/resource-scoped request. Verify again, reopen the same form and retry the original saved identity/payload. Expiry or an MFA denial is not proof that a prior mutation rolled back. Do not issue another adjustment merely because a response was lost.

Factor setup keys/QR/codes exist only in component/provider memory; application code stores none in local/session storage, business APIs or logs. Do not include keys or real member data in support screenshots. Provider SDK operations use the same injected, identity-bound helper in workspace and admin; no second authentication system was added.

## Rollout and remaining controls

Deploy compatible API/client changes together. Otherwise older clients can encounter new MFA denials without an enrollment path. Existing installed SQL through 034 is unchanged. Role, cancellation and fee-credit transactions retain their original audit/locks/idempotency; MFA assurance is checked at HTTP entry. This slice does not add durable denied-outcome audit or transaction-time assurance revalidation after a long lock wait. These remain privileged/release hardening work; no full IAM-05 signoff is implied.

Other sensitive owner actions (including subscription administration, ownership transfer, location lifecycle/configuration and future refunds/corrections), direct DB/RPC review, reasons/idempotency for retained team actions, time-limited support authority and independent lost-factor recovery still require completion. Financial/contract debt, fee-credit, refund and closeout limitations remain as documented. Do not bypass MFA, restore broad client grants or delete factors to clear a customer workflow.

## Verification and manual acceptance

Isolated tests cover real router denial before private reads/RPCs, current persisted owner versus platform-admin status, actor/business-bound assurance, signature/current-factor/expiry/outage checks, deferred SDK work, canceled/late verification/enrollment/challenges, safe errors and Node-rendered private-child suppression. Existing financial handler/draft tests and full API/workspace suites passed; these do not exercise a real authenticator/browser/provider.

Manual checks remain **NOT RUN**:

- With operator-owned isolated test accounts, enroll and verify an authenticator; try an invalid code and provider outage/retry. Never publish the setup key.
- Confirm no team directory or financial approval form before assurance; a manager/platform administrator cannot substitute for merchant ownership.
- Verify once, perform authorized team and synthetic cancellation/credit actions, then inspect retained business audit and original bill/receipts.
- Wait until the configured window expires, background/foreground the tab, and verify the form gates again. Attempt a direct expired-credential request and confirm denial.
- Switch/sign out during delayed status, factor read, enrollment and challenge; no former account's data/setup may appear.
- With an already saved uncertain cancellation/credit, verify again and retry unchanged. Confirm one posting and preserved history.
- Test keyboard/mobile form use and hosted Auth/MFA configuration. Independent lost-factor recovery must be reviewed and rehearsed separately.

See [HTTP contract](../api/owner-security.openapi.json), [pilot policy](../business/PILOT_POLICIES.md) and [execution record](../implementation/PROGRESS.md). No hosted Auth factor, browser or customer financial operation was performed for this slice.

31 October 2026: user requested fewer verification interruptions. The window now defaults to 60 minutes from the signed MFA timestamp, with no sliding extension on requests or token refresh. Invalid configuration fails startup. This applies to the shared owner/admin guard; deployment and hosted verification are still required.
