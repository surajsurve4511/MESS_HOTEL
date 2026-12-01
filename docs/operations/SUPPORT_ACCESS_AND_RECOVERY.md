# Support Access, Privileged MFA and Safe Recovery Procedures

Antigravity, 23 November 2026. IMP-03 implementation slice for IAM-05, ADM-04, ADM-05, SEC-05, and ACC-29. Read the [execution record](../implementation/PROGRESS.md), [privileged admin access](PRIVILEGED_ADMIN_ACCESS.md), and [business owner security](BUSINESS_OWNER_SECURITY.md). This is partial API/SQL evidence, not complete hosted or paid-production acceptance.

## 1. Bounded Support Access Architecture

In accordance with ADM-04 and ADM-05, platform operators cannot silently browse tenant data or impersonate users. Any customer data access requires:
- An authorized **ticket reference** (e.g. `SUP-12345`, 3–64 characters).
- An explicit, auditable **purpose** (10–500 characters).
- A strictly bounded **duration** (5 to 240 minutes maximum, defaulting to 60 minutes).
- An explicit whitelist of **allowed actions** (e.g. `['read:orders', 'read:diagnostics']`).
- **Default-deny for exports**: Data export is disabled by default (`can_export = false`).
- **Default-deny for financial mutations**: Refunds, collections, and credit notes are disabled by default (`can_mutate_financial = false`).

### Database Model (Migration 046)
- `public.support_access_grants`: Stores active and historical grants with actor, organization, ticket, purpose, actions, flags, and expiration.
- `public.support_access_audit`: Append-only audit trail recording every support action attempt, path, actor, organization, and outcome (`granted`, `denied_expired`, `denied_revoked`, `denied_unauthorized_action`, `denied_export`, `denied_financial`, `denied_tenant_mismatch`, `denied_actor_mismatch`).
- `create_support_grant`: Creates bounded grant; requires `is_super_admin = true`.
- `revoke_support_grant`: Explicit early revocation by operator or the tenant business owner.
- `verify_support_access`: Revalidates grant on every operation, verifies actor and tenant bindings, enforces default denials, and records an append-only audit event.

### HTTP Middleware (`requireSupportScope`)
- Mounted on sensitive endpoints.
- If `x-support-grant-id` header is present, calls `verify_support_access`.
- Fails closed on expired, revoked, mismatched, or unauthorized grants with specific 403 error codes.
- Does not log tokens, passwords, or personal data.

---

## 2. Safe Recovery Procedures

### Password and Authenticator Recovery
1. **No Admin Impersonation**: Platform operators cannot log in as an owner or generate arbitrary session tokens for a merchant.
2. **Owner-Safe Reset**:
   - Password reset links are bound to the verified Supabase identity, single-use, and expire in 15 minutes.
   - Using a recovery link clears existing sessions and requires establishing a fresh password.
3. **MFA Loss Recovery**:
   - If an owner loses their TOTP device, unverified recovery is prohibited.
   - Recovery requires:
     1. Verified email confirmation to prove identity possession.
     2. A fresh authenticator enrollment challenge.
     3. An explicit reauthentication timestamp before sensitive financial or team controls become accessible.
   - Platform admin intervention cannot bypass owner MFA; it can only initiate an audited recovery verification dispatch to the owner's registered email.

---

## 3. Verification

- **API Unit Suite** ([supportAccess.unit.test.js](../../apps/api/src/tests/supportAccess.unit.test.js)): **15 tests** covering grant creation, validation, duration bounds, revocation, audit trail, expired grant rejection, tenant switching rejection, and export/financial default-denials.
- **Native PostgreSQL Suite** ([test-support-access-db.mjs](../../scripts/test-support-access-db.mjs) / `npm run test:support-access-db`): **35 assertions** covering real SQL constraint checks, audit recording for granted and denied outcomes, tenant owner revocation, expiration, and RLS/privilege denial.

---

## 4. Manual Verification Scenario

1. As platform admin, create a support grant for Business B with ticket `TICK-88001`, purpose `Verify order printing queue issue`, duration `30`, and allowed actions `['read:orders']`.
2. Inspect response: `canExport` and `canMutateFinancial` are `false`, `expiresAt` is exactly 30 minutes in the future.
3. Attempt to fetch an order export with `x-support-grant-id` header → expect `SUPPORT_EXPORT_DENIED` (403).
4. Attempt to query an order for Business A using the grant for Business B → expect `SUPPORT_TENANT_MISMATCH` (403).
5. Fetch an order for Business B → succeeds (200). Inspect audit log: `outcome = granted`.
6. Business B owner logs in and calls `/admin/support-grants/:id/revoke` → succeeds.
7. Attempt order read again with the revoked grant → expect `SUPPORT_GRANT_REVOKED` (403).
