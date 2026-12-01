# Local-first development transition

The owner requested on 27 October 2026 that development and verification complete locally before Supabase deployment. Use the existing native PostgreSQL 18 installation on port 5432. Do not substitute Docker or alter hosted services.

## Completed preparation

- Existing database: `messmaster`, 35 public tables from initial development.
- Private connection configuration: `.env.postgres.local`, mode 0600; password is never emitted by helper scripts.
- A custom-format archive was created under ignored `.local-db/` and its catalogue verified.
- The archive was successfully restored into a separately named `messmaster_rehearsal_<timestamp>` database. The original `messmaster` is unchanged.
- Genuine native Supabase Auth and provider roles resolved the initial dependency failure. The rehearsal now contains 47 recorded migrations through 042.
- Native Auth, PostgREST, the local gateway, API and workspace are running against the rehearsal database. The API binds to loopback.
- The test owner has a real local Auth identity, a verified TOTP authenticator and valid dated product entitlements. Private test configuration remains ignored.

The migration rehearsal is complete through 042; the current 39-case authenticated browser suite passed on the rehearsal database (one tab, zero password sign-ins during the final run). Broader application acceptance remains in progress. The original `messmaster` has not been upgraded. Storage and Realtime remain unprovisioned, so the full local provider stack is incomplete.

## Architecture dependency

The current browser and API use Supabase Auth, PostgREST/RPC, storage and realtime. A plain `pg` connection is not a drop-in replacement. Later migrations require `auth.users`, `auth.uid()` and provider roles. Do not install test stubs or bypass authentication to get browser tests passing.

The owner selected real compatible services running natively alongside the existing PostgreSQL, with independent local secrets and loopback endpoints. Auth and REST/RPC have been provisioned. Continue this architecture; complete the remaining provider services and their runtime verification.

## Work sequence

1. Select and provision the local service architecture.
2. Complete the migration dependency inventory and rehearsal, including legacy data compatibility.
3. Verify backup/restore and preservation invariants, then upgrade the working local database with migration checksums and transaction boundaries.
4. Create a local-only test owner/business and role fixtures; hosted credentials/sessions are not local identities.
5. Start local API/workspace with local-only environment files; assert API, auth and database health before tests.
6. Run SQL/API/browser workflows; fix failures and implement missing coverage. Track each requirement and untested provider/device dependency explicitly.
7. Only after local acceptance, prepare reviewed Supabase migration/deployment artifacts. No hosted deployment has been performed in this transition.

The business suite has 39 authenticated cases plus 11 opt-in signed-out checks, not exhaustive coverage. The normal run keeps one dedicated Chrome tab open and preserves its session between fixes/reruns. See `docs/testing/BROWSER_WORKFLOWS.md`. Its previous hosted run is historical evidence only.

## Current evidence and next work

The [saved local acceptance report](../testing/LOCAL_BROWSER_ACCEPTANCE_2026-10-27.md) records the 39-case pass and review fixes. Follow the [remaining business workflows and production checklist](../implementation/PRODUCTION_READINESS.md); production remains unaccepted. Keep the same signed-in Chrome tab across fixes and reruns.
