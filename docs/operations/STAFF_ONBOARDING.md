# Staff invitations and account activation

Implemented 2026-10-02. Migration `020_staff_invitations.sql` is installed on the configured Supabase project. Existing users and memberships were not changed. Supabase's email/password provider and email confirmation setting were checked read-only and are enabled.

## Owner workflow

15 October follow-on: all owner team requests now require recent MFA, with an enrollment/verification gate before directory loading. See [business-owner security](BUSINESS_OWNER_SECURITY.md) for the 15-minute policy, compatible rollout and remaining manual acceptance. Invitation acceptance by the intended confirmed staff identity does not require merchant-owner MFA.

1. Open **Products & Billing → Team & Access** (`/team`).
2. Select the intended location and role in the access form.
3. Enter the new staff member's name and email in **Invite new staff**.
4. Create the seven-day invitation link and share it privately with that person. This action does **not** send an invitation email automatically.
5. Revoke unused links from the invitation list. Revoking an accepted invitation does not remove an already activated member; change their role through the team administration workflow.

Links are shown once. If a response is lost or the owner loses the link, refresh the invitation list, revoke the pending invitation and create a replacement. A duplicate pending invitation is rejected rather than silently creating another link.

## Staff workflow

1. Open the private `/join#<token>` link.
2. Sign in with the invited email, or create a staff account on that page.
3. Confirm the signup email sent by Supabase. Return to the invitation and accept it.
4. On another device/browser, confirm the email then reopen the original private invitation link. The email-confirmation redirect alone does not contain invitation credentials.
5. Open the workspace after acceptance.

The join page runs independently of the normal profile/organisation bootstrap. Signup sets a staff marker to prevent accidental creation of a new business through the normal `/auth/me` path when no profile exists. **This marker never grants access.** Activation depends on verified identity plus the invitation transaction.

Configure the deployed site's `/join` confirmation redirect in Supabase's redirect allowlist before real onboarding. Confirmation delivery and redirects require an actual inbox test; they were not exercised against a real email recipient. See [Supabase signup and confirmation options](https://supabase.com/docs/reference/javascript/auth-signup).

## Security and limitations

- Invitation tokens contain 32 random bytes, are transmitted in a URL fragment/client POST, and are stored server-side only as SHA-256 hashes. They are not included in server request URLs or returned by listing endpoints.
- Owner identity is checked both in the API and database. Clients cannot choose an organisation, accepting identity or role during acceptance.
- The API verifies the Auth user with Supabase, not with a decoded client JWT. See [Supabase `getUser`](https://supabase.com/docs/reference/javascript/auth-getuser).
- The database independently checks the Auth UUID, confirmed email, banned status, invitation expiry/revocation, active business, creator ownership and role availability.
- Profile creation, location-role assignment, role audit and invitation acceptance commit together. Acceptance retries do not duplicate grants or audit events.
- Existing accounts attached to another business are never moved automatically. Older directory records using the email with a different UUID require explicit reconciliation; activation fails closed.
- Email confirmation must remain enabled. A timestamp from a provider configured to auto-confirm arbitrary emails is not mailbox verification.
- Existing legacy email-based profile fallback and organisation-wide role merging still need a separate migration/permission review. Do not advertise fully location-restricted access or a completed identity audit yet.
- Automated invitation email delivery, staff suspension/removal, MFA and comprehensive recovery workflows are not included in this iteration.

## Verification

- Build and focused frontend lint pass.
- 166 isolated product/security/AR tests pass; coverage percentage was not measured.
- Six mocked browser contracts cover staff signup, session restoration without the invitation hash, rejected acceptance, successful activation, clearing the saved invitation and mobile layout. Auth/API calls are intercepted: these are not real-mailbox or live-JWT end-to-end tests.
- Supabase rollback fixtures exercise new test Auth identities, wrong/unconfirmed/banned identities, expiry, revocation, cross-business conflicts and acceptance replay. All fixture records roll back and no email APIs are called.
- All eleven product tables have RLS enabled; all fourteen privileged operational RPCs deny anonymous/authenticated execution and allow the service role only.

From `apps/api/` for isolated API tests and guarded database checks:

```sh
npm run test:products
node scripts/supabase-products.mjs --test-invitations-rollback --project=axhuylprunsmngrmknwp
```

The mocked browser results above are historical evidence, not current authorization to run browser automation. For this workspace the user performs browser/device/inbox checks manually; do not launch Playwright, Chromium, screen or cursor control without fresh explicit permission. Use the current [manual demo/release guide](CLIENT_DEMO_AND_RELEASE.md) and record actual results. Never repoint mocked tests at real recipients or disable certificate verification.

HUMAN REVIEW REQUIRED: deployed redirect allowlist, real inbox confirmation/SMTP delivery, legacy identity reconciliation and tenant/location permission acceptance before paid onboarding.
