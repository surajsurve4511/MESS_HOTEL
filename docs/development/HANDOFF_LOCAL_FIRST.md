# AI handoff: local-first MESS development

Historical handoff from 27 October 2026. **Current continuation:** the local API startup problem has been corrected, real MFA and dated test entitlements are configured, and browser tests now preserve one dedicated Chrome tab across reruns. Read `LOCAL_FIRST.md` and `../testing/BROWSER_WORKFLOWS.md` for the updated state. The remaining paragraphs below describe the earlier handoff snapshot. This note describes the current workspace state and the remaining work. Read it together with `AGENTS.md` (if present), `docs/development/LOCAL_FIRST.md`, and `docs/testing/BROWSER_WORKFLOWS.md`.

## Goal and working method

The owner chose to finish and verify the product against local PostgreSQL before deploying to Supabase. Use the owner's existing native PostgreSQL installation; do not introduce Docker. Keep Supabase-compatible Auth and REST/RPC contracts so the eventual deployment path is preserved. Do not silently replace Supabase with a second custom backend.

Continue in small, reviewable stages:

1. Inspect the repository and current state before changing anything. Read the relevant code, migrations, scripts, and existing local-first docs.
2. Protect user data: inspect/read first, make a verified backup, restore to a separately named rehearsal DB, and rehearse migrations there before modifying `messmaster`.
3. Preserve real constraints, authentication, RLS, and provider behavior. Do not use fake auth, stub provider tables, bypass business rules, or make tests pass by skipping failing workflows.
4. Keep passwords, JWTs, API keys, sessions, and connection strings in ignored, owner-readable local files only. Never print them, commit them, or put them in browser-visible `VITE_` variables (except the public local anon key as required by the app).
5. Verify each change with an appropriate targeted command and report what was actually run. Do not describe the software as fully tested until the coverage and execution evidence support that claim.
6. Keep the original database intact until the rehearsal and acceptance work justifies a deliberate upgrade. No hosted deployment has been authorized or performed in this local-first phase.

## Project overview

MESS is a hospitality / mess-management web application in a JavaScript monorepo:

- `apps/workspace`: authenticated business workspace (React/Vite).
- `apps/admin`: administrative UI.
- `apps/website`: public website.
- `apps/api`: Express API and backend workflows.
- `packages/*`: shared packages.
- `database/migrations`: SQL schema and policy changes.
- Supabase is currently an application dependency for Auth, PostgREST/RPC, Storage, and Realtime. The app is not compatible with a bare PostgreSQL URL by itself.
- Playwright suites: public browser tests in `tests/browser`; business workflows in `tests/business`; configs at `playwright.config.ts` and `playwright.business.config.ts`.

Useful existing docs: `docs/business/README.md`, `docs/testing/README.md`, `docs/testing/BROWSER_WORKFLOWS.md`, and `docs/development/LOCAL_FIRST.md`.

## Local configuration and data safety

- `.env.postgres.local` is the private PostgreSQL connection config. The owner entered the password there. It is ignored and has owner-only permissions. Read its keys if needed; never print its contents or ask the owner to paste credentials into chat.
- `.env.browser.local` contains the test account login configuration. It is private/ignored. The hosted test account is not automatically a local Auth account; a local identity must be created through the local Auth service.
- `.playwright/` stores local browser sessions/context and is private/ignored.
- `.local-db/` is private/ignored and contains the DB dump, rehearsal metadata, native service binaries/configuration, and generated secrets. Do not commit it or print `service-secrets.json` / `runtime.env`.
- `.gitignore` was changed to ignore local DB artifacts. Check it before adding any new local config.

Existing PostgreSQL 18 is on port 5432. The discovered databases included `messmaster`, `cyber_guardian`, `gate`, `postgres`, `smart_farm_db`, and `sthira_yog`. Only `messmaster` is the project database. A PostgreSQL 16 installation on port 5433 was also found stopped. Do not alter unrelated databases.

The original `messmaster` remains unchanged. A custom-format backup was made at `.local-db/2026-10-27T10-36-33.068Z/messmaster.dump`; a separate `messmaster_rehearsal_<timestamp>` database was restored and migrated. Consult the actual ignored manifests for its generated database name instead of guessing. There are 47 migration records through migration 042 in `.local-db/migration-rehearsal.json`.

## Changes already present in the working tree

All of these are uncommitted user-workspace changes; inspect `git status` and preserve them. Do not reset/clean the tree.

- Business Playwright suite and execution docs: `tests/business/`, `playwright.business.config.ts`, `docs/testing/BROWSER_WORKFLOWS.md`, `docs/testing/BROWSER_EXECUTION_2026-10-27.md`, plus session helper/test.
- Local PostgreSQL scripts: `scripts/inspect-local-postgres.mjs`, `scripts/local-db-backup.mjs`, `scripts/local-db-rehearsal.mjs`, `scripts/local-db-migrate.mjs`, `scripts/local-db-finalize-rehearsal.mjs`.
- Native provider setup/launch scripts: `scripts/local-services-config.mjs`, `scripts/local-services-init.mjs`, `scripts/local-services-start.mjs`, and `scripts/local-app-start.mjs`.
- Local transition notes: `docs/development/LOCAL_FIRST.md` and this handoff.
- Existing migration/business compatibility work is also uncommitted, including migration `042_fixed_pilot_location_compatibility.sql` and related SQL/test changes. Do not discard it; review its status and rationale before editing.
- `package.json` has inspect/backup/rehearsal/migration commands, but does not yet expose convenient service-init/start and app-start commands.

## Local services: implemented versus missing

Native Supabase Auth (`.local-db/services/auth/auth`) and PostgREST (`.local-db/services/rest/postgrest`) binaries were downloaded from official release assets and their hashes checked. Auth was initialized using its genuine migrations on the rehearsal DB. The local launcher starts these on loopback ports 9999 and 54322 and exposes a small gateway on 54321. It generates a private `.local-db/runtime.env` for the application. This is real Auth/PostgREST against local PostgreSQL, not mocked API behavior.

Storage and Realtime have **not** been provisioned. The gateway returns 503 for unsupported service paths. Since the application uses both, media, subscriptions, and any workflows that depend on them are not yet locally compatible. Investigate supported native service distributions/configuration and exercise actual workflows; do not treat 503 as success or silently skip affected features. Also inventory any other Supabase services used by the code.

## Immediate known blocker

The last attempt to start the local app failed before the API listened. `.local-db/api.log` shows `apps/api/src/platform/security/corsOrigins.js` rejects `CORS_ORIGINS=http://127.0.0.1:5173` with `Hosted CORS_ORIGINS require non-local HTTPS origins`. This is an app configuration/validation mismatch for local development. Inspect the CORS validation and its intended environment handling, then make a narrowly scoped, secure local-development configuration that allows only loopback HTTP origins in local mode while keeping hosted validation strict. The workspace Vite server did start at `http://127.0.0.1:5173`, but the API was not available. Local service processes were not running when the handoff was prepared; check current process/port state before starting anything.

The local app launcher passes `NODE_ENV=production` to the API and `NODE_ENV=development` to Vite. Its Vite mode is `localtest`. Verify this combination intentionally loads local endpoints without loading hosted `.env` credentials. Never solve the CORS blocker by broad wildcard CORS or by putting hosted secrets into the local runtime.

## Scripts and browser workflow

Current package commands include:

```sh
npm run db:local:inspect
npm run db:local:backup
npm run db:local:rehearsal
npm run db:local:migrate:rehearsal
npm run test:business:list
npm run test:business
npm run test:business:login
npm run test:browser:visible
```

Read each script before use. DB operations may need local PostgreSQL access. The business browser suite currently discovers 50 tests, including 8 multi-step transaction journeys; it is not exhaustive coverage. Its previous hosted run had 32 passes and 18 failures; failures included application API routes returning 404. See `docs/testing/BROWSER_EXECUTION_2026-10-27.md`. Do not mistake that hosted result for local verification.

When the API/gateway/workspace are healthy, configure business Playwright to use `http://127.0.0.1:5173`, authenticate a **local** test user via the local Auth service, and point it only at the rehearsal database. Verify the business/location belongs to that local test identity. Existing hosted cookies/session data will not authenticate locally. Avoid production/client business writes. Run visible Chrome when requested; use the existing installed Chrome and no personal browser profile.

Existing test families include native DB suites (`test:native-db`), fixed pilot DB tests, public browser tests, and business browser tests. Keep SQL/API tests in the acceptance set: browser tests alone cannot prove RLS, atomicity, rollback, or concurrency.

## Remaining work, in order

1. Fix the local CORS/API startup mismatch described above; verify local API, workspace, Auth health, PostgREST health, and DB connectivity. Record exact commands/results without exposing secrets.
2. Make service lifecycle repeatable (start, health check, shutdown) and add documented npm commands. Ensure failures are surfaced and processes do not orphan.
3. Provision local Realtime and Storage compatibly, or establish a documented implementation plan for them. Inventory all app Supabase endpoints and test behavior against each genuine local provider.
4. Create a local-only test Auth user/business/location/role fixture using supported application flows or proper setup scripts. Do not reuse hosted session tokens. Ensure teardown/reset is safe and does not delete financial history unexpectedly.
5. Reconcile the old schema/data with every migration through current head. Audit migration ordering, checksum behavior, legacy row compatibility, RLS, grants, Auth foreign keys, functions, and sequences. Run existing native DB suites against the rehearsal DB and fix real failures.
6. Add/run local browser journeys by feature: identity, business/location/team, plans/members, billing/receipts, meals, restaurant/POS, inventory, room service, admin, public site, and integrations. Include invalid input, authorization denial, duplicate/replay, concurrency, rollback, and persistence/reload cases where applicable. Track what is verified and what requires external sandboxes/devices.
7. Update the coverage matrix and execution records with reproducible local results. Do not claim “complete” until meaningful feature coverage is run, failures are fixed or explicitly accepted, and limitations are listed.
8. Only after rehearsal and local acceptance, make a deliberate plan to update the working `messmaster` from verified migrations/backups. Preserve recoverability and avoid unrelated DBs.
9. Prepare Supabase deployment artifacts after local work is complete. Review migrations/policies for hosted compatibility; deployment itself is a later explicit stage and has not happened.

## Handoff verification caveat

This handoff was prepared after inspecting the working tree, docs, launch scripts, and sanitized API log. No tests were run while preparing it. The API CORS failure is the last observed app startup result; the next AI must recheck current state because processes/configuration can change.
