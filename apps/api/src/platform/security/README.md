# Persisted operating authority

Codex, 8 October 2026. `locationAuthority.js` loads genuine business ownership and business-owned or explicitly declared system location grants once per request. `security.js` role/policy middleware is only a preflight; each handler must authorize its actual stored resource location through `lib/authz.js` or a transaction with equivalent checks. Never merge roles/permissions across locations or use platform-admin status as merchant ownership.

Read the [authority matrix and remaining limits](../../../../../docs/operations/OPERATING_AUTHORITY.md). The loader fails closed on unavailable organization/grant reads; the next HTTP request rereads authority after revocation. Real database/RPC/realtime enforcement, sole-owner transfer, full staff action rules and business-sensitive MFA remain separately required. API tests use synthetic mocked persistence, not live roles or provider accounts.

`recentMfa.js` now guards every team request plus fixed-contract cancellation and credit-note attempts after current merchant-owner verification. See [business security coverage and limits](../../../../../docs/operations/BUSINESS_OWNER_SECURITY.md) and [HTTP contract](../../../../../docs/api/owner-security.openapi.json). This preserves the platform policy; it is not complete owner-sensitive action, database, support or recovery acceptance.
