# Transactional onboarding and closure discovery

Prepared by Codex, 2 October 2026. Implements new-owner transaction handling for PLT-02 and discovery/protection work toward PLT-07/PLT-08/PLT-09. Full archival and the whole foundation release are not complete.

## Installed behaviour

Migrations 021/022 were tested against the configured Supabase schema with synthetic rollback fixtures, then installed together without resetting existing data. Verification confirmed receipt-table RLS, service-only RPC execution and revoked browser DELETE privileges on organizations, profiles and locations. Existing accounts, role assignments, product subscriptions and financial records were not deleted or reassigned.

The API no longer uses sequential signup inserts. A missing profile calls `bootstrap_owner_workspace` with the already verified Auth identity ID, not browser-supplied actor/organization details. The database locks that identity, verifies confirmation/account status and saved signup metadata, then creates business, profile, six canonical system roles, owner grant, pending legacy subscription and bootstrap receipt in one transaction. It creates no locations and grants no trial/paid/platform-admin access.

The privileged function uses an empty search path, qualified table references and revoked public/client execution, following [Supabase's database-function security guidance](https://supabase.com/docs/guides/database/functions). Application-specific behaviour is defined by this migration and its tests, not inferred from that guidance.

A failed write rolls back all those inserts. A retry after a lost response reads the same committed profile/business. Staff invitation signups cannot become owners, and existing memberships are not promoted or reattached. Existing owners' role aliases are preserved rather than rewritten.

Legacy conflicts are not automatically claimed by matching a business name/tag/email. Operator review is required; automatic reassignment risks identity hijacking. The scoped preflight found zero ownerless/profileless organizations before installation, but this is not certification of all historical data quality.

Normal `/api/auth/account` deletion now returns `409 ACCOUNT_DELETION_DISABLED` instead of cascade-deleting the owner's organization. Settings disables permanent deletion. Eligible privacy/retention requests still need a reviewed workflow; this is not completion of NFR-10.

## Closure checklist

Owners open **Business locations → Closure checklist**. `GET /api/v1/locations/{id}/closure-checklist` verifies owner/business/location scope and returns a complete validated snapshot. The legacy `/api/messes/{id}/closure-checklist` alias has identical guards. Pending owners may inspect setup; staff and suspended businesses cannot use this owner-only route.

Fourteen counters cover current members/credits, unmatched invoice receipts, open POS/tabs/restaurant orders, table sessions, stays/folios/service orders, reservations, dispatches and inventory. Counts overlap and are not a summed customer total. Unknown legacy statuses/balances are treated conservatively. An invoice labelled paid still appears when its issued amount and recorded receipts do not match. Checked-out folios with unmatched balances remain visible.

`canArchive` is always **false**. Zero counters cannot authorize archive: these legacy models do not represent every SRS contract, entitlement/refund ledger or closeout policy. Missing tables, incomplete contracts or failed reads produce an error, not zeros. Nothing is resolved, deleted, refunded or transferred automatically.

The [OpenAPI contract](../api/foundation.openapi.json) covers the scoped location-foundation endpoints, alongside shared Zod/TypeScript response validation. It does not claim every legacy route is versioned or hardened.

## Verification and manual acceptance

`npm run test:unit` runs mocked API and Node-rendered workspace tests without opening a browser. `npm run test:foundation-db` is separate: a small private temporary PostgreSQL cluster with TCP disabled exercises schema-shaped synthetic fixtures, failed-write rollback/retry, two concurrent signup attempts and the actual SQL JSON contract, then stops/removes only that cluster. It never reads private Supabase connection configuration.

Supabase rollback validation exercised actual schema compatibility, two-tenant/owner/staff denial, identity and duplicate-tag rejection, failed-write recovery and RPC/direct-delete privileges. Concurrency was tested locally, not through destructive parallel pilot-database tests. Device/email workflows still need manual acceptance; coverage percentage is not claimed.

Restart with `npm run dev`. A fresh synthetic confirmed owner should receive one pending business, no sample locations, normal approval and explicit trial steps. Reload/relogin must not duplicate the business. Existing owners can open and refresh a location's checklist. Settings permanent deletion must be disabled. There is deliberately no Archive action; do not erase ledger/member records to make counters zero.

## Rollout/recovery and remaining work

The guarded operator script supports `--preflight-foundation`, `--validate-foundation`, `--upgrade-foundation --keep-existing-data` and `--verify-foundation` with the explicit configured project. Apply refuses already/partly installed functions. Missing RPCs fail closed, with no sequential provisioning fallback. Forward recovery is an additive reviewed correction, not dropping receipts/customer data or reseeding users. Backup/restore readiness remains a separate NFR-07 release gate.

The subsequent [location-closing phase](LOCATION_CLOSING.md) adds active → closing and serialized guards for existing commitment models. Remaining work includes complete contract/refund/transfer handling, archival, history/export access, guest-link revocation and archival races. Full legacy API/RLS permission audits and progressive billing-contact/trial-readiness gates remain open. No real-time cross-tab synchronization is claimed.
Current account-flow update, 8 October 2026: [migration 029 and explicit resumable setup](RESUMABLE_ACCOUNT_SETUP.md) replace automatic provisioning on GET `/me`. The original migration 021 bootstrap remains the transactional primitive; its historical checks below still describe that primitive. New signup must finish the explicit setup step before the pending business appears in the admin panel.
