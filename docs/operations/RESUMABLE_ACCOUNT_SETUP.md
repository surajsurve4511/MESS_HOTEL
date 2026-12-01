# Resumable account and business setup

Implemented by Codex, 8 October 2026. Supports the fixed-period pilot account lifecycle (IMP-01), with related scope/UI/billing safeguards. Migration **029 is installed in the configured Supabase project** and its synthetic fixtures passed in a rollback transaction. Device, actual email and production acceptance still require the operator's manual tests.

## User workflow

1. Run `npm run dev` from the root. Open the website, then Create account.
2. Enter name, reachable email, initial product and matching 12–128-character passwords. Signup creates a Supabase identity. It assigns no organization approval, paid plan, location or platform-admin role.
3. Open the confirmation email. If necessary, use Resend confirmation email on the confirmation screen. Sign in at the customer application.
4. A new owner opens `/setup-business`: business name/ID, optional phone, selected product, billing contact email and business timezone. Location setup follows separately. Correct a taken business ID and retry **with the same confirmed account**.
5. Save setup. The server's verified identity—not an email match, editable role metadata or client organization ID—owns the transaction. It creates one pending business, six system roles, one owner grant and one initial billing/timezone snapshot.
6. The platform operator verifies MFA and approves the business with a reason in the admin panel. The customer can choose **Refresh business status** without signing out; the refresh rechecks verified identity before adopting context. Product trial/checkout activation remains separate. Restaurant/room-service operational sales remain previews.
7. Owners see recorded billing contact/timezone in Settings. Existing owners without a snapshot may complete it at `/setup-business`; repeating setup does not rename/move their business, reset a trial or change previously recorded settings. Business settings are read-only here; later editable settings require their own authorized workflow.

Only Asia/Kolkata and UTC are selectable in this initial setup, matching current location support. Business timezone is a setup preference; it does not rewrite existing location timezones or the fixed-contract India service-date rules.

## Password recovery verification

The `/reset-password` form verifies the current Supabase identity before enabling Save. Account/session events immediately disable Save and invalidate earlier verification results; a returned identity must match the event's account. Signout and unmount also discard queued and in-flight checks. Restored verified sessions remain supported when the emailed recovery event occurred before the page mounted.

Missing/rejected sessions offer **Request a fresh reset link**. Network/provider verification failures show **Retry verification**, which reruns the read-only identity check without sending another email or changing a password. Password Save remains disabled during checks and failures. No new API, migration, financial policy or recovery privilege is introduced; Supabase continues to authorize the actual password update.

Manual acceptance (NOT RUN for this slice): open a fresh emailed link; try expired/used links; interrupt and restore connectivity; retry verification; switch/sign out of the account during verification; reload a valid recovery session; save matching passwords and sign in again. Perform these with operator-owned test identities. Provider redirect configuration, cross-device link behaviour and independent privileged recovery review remain release obligations.

## Behaviour and safeguards

- `/api/auth/me` reads context and returns `BUSINESS_SETUP_REQUIRED` for an unprovisioned owner. It no longer creates a business on GET. Staff signup uses original private invitation acceptance; it cannot enter the owner flow.
- Both `/api/v1/identity/business-setup` and the compatibility `/api/auth/business-setup` use the same handlers. POST requires strict fields and a confirmed verified Supabase identity. GET additionally checks the persisted owner of the current business.
- `complete_owner_workspace_setup` locks the Auth identity and reuses the installed atomic bootstrap. Database errors roll back metadata, organization/profile/roles and setup settings together. Account UUID is the durable one-time setup identity; retries do not create another business or silently change accepted details.
- Conflicting directory identity and existing staff membership produce operator-review errors rather than email-only merging or cross-business reassignment. Broken membership is not recreated automatically.
- `organization_setup_settings` has RLS, no browser privileges, and only SELECT granted to the service role. Writes occur inside the controlled service-only setup function. Supabase default privileges are explicitly revoked before granting that access.
- Malformed bearer headers never reach Auth. Unconfirmed/banned/deleted identities are rejected. Verification/database outages produce retryable 503 responses rather than reporting an invalid password or empty authorized business.
- Password change checks the verified Auth email/UUID on a disposable client and ends only that verifier's temporary session. It never signs in on the shared service-role client. Profile inputs and password length bounds are validated.
- Settings now contains working profile/password actions, read-only business details and the real Team link. Inert organization-save, role-edit and notification controls were removed. Delayed setup/profile responses cannot adopt another account's context.
- Customer status distinguishes pending, legacy pending-approval, suspended, rejected and unknown states. Restricted businesses cannot open operational/product-launch pages; available account settings and status refresh remain accessible. Account switching/signout invalidates delayed workspace context; token refresh rechecks membership. Failed verification clears private state and provides retry. This is not full realtime/role-matrix certification or an automatic rejected-account appeal workflow.
- The legacy `/api/admin/organizations/:id/activate-plan` returns `409 MANUAL_PAID_ACTIVATION_DISABLED` without writes. No manual API may mark a plan paid just by supplying months/plan text. Existing payment history and product periods remain intact.

See the scoped [identity HTTP contract](../api/identity.openapi.json). Secrets stay in private environment files; there are no default credentials or retained synthetic accounts.

## Migration checks

The guarded script verifies the configured project and certificate. These commands were used during implementation; **do not reapply installed migration 029**.

```sh
node apps/api/scripts/supabase-products.mjs --preflight-business-setup --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --validate-business-setup --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --upgrade-business-setup --keep-existing-data --project=axhuylprunsmngrmknwp
node apps/api/scripts/supabase-products.mjs --verify-business-setup --project=axhuylprunsmngrmknwp
```

Preflight reads schema flags. Validation creates migration objects/fixtures inside one transaction and rolls back. Upgrade refuses already/partly installed objects; adds schema without rewriting existing users/business/financial records. Verify runs randomly identified synthetic fixtures and rolls back, without external Auth/email/payment calls. Local `npm run test:foundation-db` also checks real transaction/concurrency behaviour in a temporary small PostgreSQL cluster independent of Supabase.

Recovery is forward-only: keep installed schema, disable new setup if a defect is found, and reconcile a saved result by confirmed identity. Never delete existing Auth users/businesses or edit an installed migration as a rollback shortcut.

## Manual checks for Suraj

- New confirmed owner: save setup, see pending approval, approve from the admin panel, then create a real test location. Refresh/relogin retains one business and no seeded location.
- Taken business ID: use a deliberately prepared second test signup, choose the existing ID, verify clear conflict; correct it on the same account and save once. Do not create extra accounts to recover an ordinary setup error.
- Lost response or context outage: retry/reload the saved account. One organization/owner grant/settings snapshot; no false empty account or extra trial.
- Existing owner: sign in normally; existing contracts/receipts/subscriptions unchanged. Completing missing billing setup records the initial snapshot; repeating with different text keeps established details.
- Staff invitation: confirmed invited identity accepts the private link once/replays safely; owner setup does not create a new owner business for already attached staff.
- Valid/expired/used/cross-device confirmation and recovery links: verify explanations, actual delivery and successful signin with the new password; rejected old password. Provider redirects and inbox tests require your browser/email.
- Settings on phone/desktop/keyboard: profile saves persist after reload; password bounds match the server; staff cannot load owner billing details; signout clears workspace. Switching accounts during a pending response must not display the earlier account's profile.
- Legacy paid-plan activation cannot grant access; approval and captured product billing remain separate. Full billing/provider/manual acceptance belongs to the release checklist.

Browser, inbox and screen/cursor automation were not run. The remaining task register and production gates remain authoritative for completion.
