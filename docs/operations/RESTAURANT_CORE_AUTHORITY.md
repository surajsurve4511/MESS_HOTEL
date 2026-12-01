# Restaurant core tables and staff feed authority

Codex, 8 October 2026. Partial IMP-02 implementation for IAM-03, NFR-01 and INT-05. Read [execution progress](../implementation/PROGRESS.md), [legacy RPC restrictions](LEGACY_RPC_AUTHORITY.md), [HTTP contract](../api/restaurant-feeds.openapi.json) and [fingerprinted evidence](../testing/restaurant-core-authority.evidence.json). Full ACC-05, Dine sales and paid production remain unaccepted.

**Rollout update, 9 October:** The four restaurant SQL corrections are now installed together as immutable migration 032. [Current rollout and recovery status](BUSINESS_INTEGRITY_FIXES.md) and [hosted evidence](../testing/restaurant-integrity-rollout.evidence.json) supersede the historical uninstalled/NOT RUN deployment statements below. Earlier suite counts and proposal descriptions describe their original revisions. Compatible hosted API/client deployment, business-function/application-HTTP and manual acceptance remain unverified.

## Staff feeds implemented in source

Orders and kitchen pages now read their existing authenticated APIs, with ten seconds between completed reads. They no longer subscribe to raw Supabase row changes. Requests carry the current API bearer credential, an abort signal and `cache: no-store`; both API feeds also set `Cache-Control: no-store`. The server reloads persisted location authority on each request. Unassigned/foreign/consumer grants cannot read the selected location, and all-location order reads intersect current grants. This retains the existing API's coarse operating-role checks; complete fine-grained action policy is still required.

The feed controller permits one in-flight read, coalesces manual refreshes, cancels scheduled work and aborts on disposal. Even transports that ignore abort cannot adopt a disposed response. Adoption also checks current actor/business/location/grants and actual credential. Location/actor/grant changes remount the two legacy workspaces, clearing their local forms/catalog/payment modal state. Filter/credential changes hide the old feed immediately; pending state cannot relabel old private rows with a new scope key. Row UUIDs, location and duplicates are validated before adoption; other legacy display fields retain their existing contracts.

Verification failure clears the feed, refresh time and actions, and shows an explicit Retry error rather than a false empty kitchen/order list. Permission/product/not-found denial stops automatic reads until explicit retry; temporary failure can recover. Successful background refresh keeps a same-scope snapshot visible. Status says **Polling**, not Live; initial refresh time is unknown until a successful response. KDS refresh has an accessible label. Raw event-driven sound/browser notifications were removed with the subscriptions; no durable notification/outbox or realtime latency claim is introduced. The dashboard received only a malformed-array guard for the updated adapter; its complete cache/actor/metric acceptance remains open.

## Five-table forward SQL proposal, not installed

The [unnumbered proposal](../../database/proposals/restaurant_core_server_access.sql) covers exactly:

| Table | Direct browser access after reviewed installation | Current application access |
| --- | --- | --- |
| `restaurant_orders` | anon/authenticated table and column access revoked; restrictive row denial | Authorized API orders/guest status |
| `restaurant_order_items` | Same | Authorized order API/transactions |
| `kitchen_order_tickets` | Same | Authorized KDS API |
| `table_sessions` | Same | Current capability/session API |
| `order_status_log` | Same | Scoped API/history; full audit retention acceptance remains open |

The historical 008 policies allow browser writes using location IDs alone. Its helper does not validate operating role or current business ownership; 009 also permits anonymous whole-order reads. The isolated test reproduces a malformed foreign grant read and a direct authenticated order-state write. UI navigation and API guards cannot protect a separate direct table path.

The proposal revokes PUBLIC/anon/authenticated table/column rights, adds restrictive denial despite legacy permissive policies and removes these five tables from the `supabase_realtime` publication. It checks effective client privileges, including inherited grants. Table privilege names are derived from the installed PostgreSQL version, so newer privileges such as MAINTAIN are included when supported. Exact effective service table/column privileges are compared before/after; the transaction refuses any unintended service access loss. Browser ownership/BYPASSRLS, missing/nonordinary tables, unreviewed broad/schema publications or remaining inherited rights require review rather than a guessed repair. Unrelated publications/memberships, retained records, function bodies and financial terms are unchanged.

Privilege and policy semantics are documented in [PostgreSQL GRANT](https://www.postgresql.org/docs/16/sql-grant.html) and [REVOKE](https://www.postgresql.org/docs/16/sql-revoke.html). Explicit table/column operations are followed by effective-privilege verification. Native table denial and publication removal do not establish provider event/privacy behavior: [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) has separate event limitations and hosted behavior must be tested.

The proposal **refuses application while any legacy order/sequence function named `create_qr_order`, `nextval_text` or `reset_daily_sequences` remains executable by either browser role**, including overloads. Table denial alone cannot secure a SECURITY DEFINER bypass. Apply/rehearse the [legacy RPC proposal](../../database/proposals/legacy_restaurant_rpc_access.sql) first. The [earlier anonymous-read proposal](../../database/proposals/guest_order_access.sql) is complementary; the core proposal extends direct table denial to authenticated clients and related records.

**All three proposals remain unnumbered and uninstalled. No remote preflight, deployment or live-data operation occurred. Live ACLs/publications remain unchanged.** This is a forward draft with local evidence, not a claim that the hosted database is secured.

## Verification and coordinated rollout

New suites provide **15 API**, **31 controller/row-state**, **8 actual context/credential** and **5 transport** tests. Full API passed **736 tests/26 files**; workspace passed **208 tests/18 files**. Controllers/HTTP fixtures are synthetic, with no real browser or provider. Bounded workspace typecheck and focused hook lint are recorded in the evidence.

`npm run test:restaurant-core-db` starts a small socket-only temporary PostgreSQL cluster with remote connection environment excluded. **55 assertions** run actual historical 008/009 SQL, reproduce weak reads/writes, verify real anon/authenticated read/insert/update/delete/truncate denial across all five tables, preserve service operation and retained data, remove core publication membership while retaining an unrelated stream, and verify restrictive denial after accidental grants. It also proves RPC/inherited privilege/service access refusal, publication layout refusal, missing publication support, and role/table review gates. Fixtures model policy column dependencies; they are not a complete production schema. Initial sandbox startup failed; approved native runs caught an incorrect column-privilege argument type, corrected before the final passing run. Cleanup removed only its generated fixture cluster.

Rollout must be coordinated:

1. Inspect actual installed history, core tables/owners/partitions, all effective role/table/column/function/default privileges, views/aliases and publication memberships. Identify external subscribers; the supplied prototype must not be assigned an assumed migration number.
2. Deploy the compatible API/staff/guest polling clients first. Test current user/location/filter changes and denied/error states in staging. Stale clients relying on raw rows must be refreshed through a recorded rollout.
3. Rehearse the legacy RPC restrictions and core proposal in the actual schema transactionally, with synthetic approved businesses, legitimate ordering/KDS/service workflows and direct negative PostgREST/GraphQL/RPC tests. Restore/closeout and unrelated replication must still function. Do not reset sequences or mutate customer records as a rehearsal.
4. Obtain scoped application authority, assign available forward migration numbers and use the guarded project tool. Verify effective privileges, all five publication exclusions and legitimate service operations after installation. Retained customer/financial records must not change.
5. Exercise already-open anonymous/staff channels before and after revocation and deployment; record queued events, reconnect behavior and actual provider state. Do not claim immediate channel revocation from the local publication catalog alone. Recovery is a correction forward or temporary feature disablement, not restoration of broad client grants/raw private events.

**NOT RUN:** hosted catalog/actual-schema rehearsal/installation, real PostgREST/GraphQL/RPC denial, existing realtime-channel/in-flight event revocation, browser/mobile/keyboard/slow-switch journeys, provider/printer acceptance or production build/load test. No measured realtime/SLA or whole-device memory guarantee follows from this work.

Remaining parent work includes the other 13 legacy restaurant/config/finance/checklist tables and shared tables, every view/RPC/job/export alias, independent service actor checks, privileged merchant MFA, retained directory/sole-owner/accepted-transfer protection, complete dashboard/catalog cache scope, full schemas/pagination/financial order/session atomicity, private seating issuance and any future authorized revision-based realtime/outbox implementation. Dine remains a preview, and the fixed-period Mess pilot still needs its own scoped stopping evidence.

Follow-on source now enforces existing action policies on seven core mutations and supplies current action hints; see [restaurant mutation authority](RESTAURANT_ACTION_AUTHORITY.md). Its newer evidence supersedes source fingerprints only for changed files; the database proposal and its recorded 55 native assertions are unchanged. Full action/channel/financial acceptance remains open.
