# FIXED-PILOT deployment manifest

Prepared 2026-10-18. Configuration and future operator checklist only; no remote deployment, migration, provider call or charge was performed. Read with [app deployments](APP_DEPLOYMENTS.md), [Vercel deployment](VERCEL_DEPLOYMENT.md) and [release gates](../implementation/RELEASE_GATES.md).

## Environment mapping

These are owner-supplied Vercel placeholders, not verified or provisioned domains.

| Setting | Hosted template | Local |
| --- | --- | --- |
| Workspace origin | `https://mess-workspace.vercel.app` | `http://localhost:5173` |
| Admin origin | `https://mess-admin.vercel.app` | `http://localhost:5174` |
| Workspace API base | `/api` | `http://localhost:3001/api` |
| Admin API base | `https://mess-workspace.vercel.app/api` | `http://localhost:3001/api` |
| Supabase URL, configuration reference only | `https://axhuylprunsmngrmknwp.supabase.co` | Browser suite uses no Supabase; DB tests create temporary PostgreSQL |

The referenced Supabase project is prohibited as an active test target. It is **not** an isolated staging database. Replace both browser and API Supabase values with an independently approved isolated staging project before any connected staging verification. Configure Preview and Production scopes separately; never copy production credentials into a testing preview. No staging origin has been provisioned: bind a pinned preview origin and replace the hosted origins below for that environment, rather than enabling wildcard Vercel origins.

## Application settings

| Vercel project | Root | Install | Build | Output |
| --- | --- | --- | --- | --- |
| Workspace + API | `.` | `npm ci --include=dev --ignore-scripts` | `npm run build --workspace @hospitalityos/workspace` | `apps/workspace/dist` |
| Admin | `apps/admin` | `npm ci --prefix ../.. --include=dev --ignore-scripts` | `npm run build` | `dist` |

Use Node 24.x and root lockfile. Admin needs source outside its app root for shared packages. Preserve root `vercel.json` API routing and admin SPA fallback. Environment values embedded by Vite require rebuilding. Keep private values exclusively on the Workspace/API server runtime, never in Admin or any `VITE_*` setting.

### Workspace public environment

```dotenv
VITE_SUPABASE_URL=https://axhuylprunsmngrmknwp.supabase.co
VITE_SUPABASE_ANON_KEY=<REDACTED_PUBLIC_ANON_KEY_FOR_SELECTED_PROJECT>
VITE_API_URL=/api
VITE_APP_STARTUP=platform
VITE_ENABLE_AR=false
```

### Admin public environment

```dotenv
VITE_SUPABASE_URL=https://axhuylprunsmngrmknwp.supabase.co
VITE_SUPABASE_ANON_KEY=<REDACTED_PUBLIC_ANON_KEY_FOR_SELECTED_PROJECT>
VITE_API_URL=https://mess-workspace.vercel.app/api
```

### API private environment

```dotenv
NODE_ENV=production
SUPABASE_URL=https://axhuylprunsmngrmknwp.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<REDACTED_SERVER_ONLY_SELECTED_PROJECT_KEY>
JWT_SESSION_SECRET=<REDACTED_STABLE_HIGH_ENTROPY_SECRET_AT_LEAST_32_BYTES>
FRONTEND_URL=https://mess-workspace.vercel.app
CORS_ORIGINS=https://mess-workspace.vercel.app,https://mess-admin.vercel.app
RAZORPAY_KEY_ID=rzp_test_<REDACTED_TEST_KEY_ID>
RAZORPAY_KEY_SECRET=<REDACTED_TEST_SECRET>
RAZORPAY_WEBHOOK_SECRET=<REDACTED_TEST_WEBHOOK_SECRET>
RAZORPAY_PLAN_MESS_STARTER=plan_test_starter
RAZORPAY_PLAN_MESS_PRO=plan_test_pro
MESS_PILOT_LIVE_CHECKOUT_ENABLED=false
PAYMENT_INBOX_REPLAY_SECRET=<REDACTED_HIGH_ENTROPY_SERVER_ONLY_SECRET>
```

The two plan IDs above are the exact requested placeholders, **not provider-verified IDs**. They must be replaced with actual test-account plan IDs before connected provider acceptance. Repository catalogue requires Starter `99900` paise and Pro/Growth `249900` paise, INR, monthly interval 1. Validate test-mode plan details against `packages/product-catalogue/products.json`; do not create plans or transactions as part of this local task. Leave other product plan IDs unset. `false` disables live checkout; a valid `rzp_test_` configuration can still permit test checkout. Do not place test keys on the production runtime without separately approving the resulting test checkout exposure; use these values only for isolated connected staging preparation, and leave payment credentials unset on production until authorized configuration is available.

`DATABASE_URL` and `SUPABASE_DB_CA_PATH` are optional private operator-tool settings; application hosting does not install migrations. No real credential or database connection string belongs in this manifest.

### Exact local substitutions

For a separately mocked local Workspace/Admin session set `VITE_API_URL=http://localhost:3001/api` in both browser apps; bind Admin to port 5174 explicitly. Use `FRONTEND_URL=http://localhost:5173` and:

```dotenv
CORS_ORIGINS=http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174
```

Local Supabase settings must reference local mocks/emulators, never the reference project above. The current 12-case public browser suite starts only the marketing site on `http://127.0.0.1:3100`; it starts neither API nor authenticated apps and requires no Supabase/payment credentials.

### Marketing build used by browser verification

Production static export requires an HTTPS app origin, even when building locally:

```dotenv
NEXT_PUBLIC_APP_URL=https://mess-workspace.vercel.app
NEXT_PUBLIC_SUPPORT_EMAIL=survecompany@gmail.com
NEXT_TELEMETRY_DISABLED=1
```

`next dev` browser acceptance instead uses `NEXT_PUBLIC_APP_URL=http://localhost:5173` and does not click through to it. A production build rejecting localhost is expected configuration validation, not a login failure. Marketing's separate Vercel project uses root `apps/website`, `npm ci --prefix ../.. --include=dev --ignore-scripts`, build `npm run build`, output `out`.

## CORS and Supabase Auth settings

Hosted CORS allowlist is exactly `https://mess-workspace.vercel.app,https://mess-admin.vercel.app`, with no trailing slashes, paths, wildcard origins or local origins in hosted scopes. Admin requests the Workspace API explicitly; marketing needs no authenticated CORS grant.

In the future approved target project's Auth URL Configuration:

```text
SITE_URL=https://mess-workspace.vercel.app
Redirect allowlist:
https://mess-workspace.vercel.app/login
https://mess-workspace.vercel.app/join
https://mess-workspace.vercel.app/reset-password
```

Current Workspace registration, staff signup and recovery use these exact paths. Admin currently uses password/MFA, not these email redirect flows; no invented admin redirect is required. For an independently isolated local emulator use Site URL `http://localhost:5173` and allow `http://localhost:5173/login`, `http://localhost:5173/join`, `http://localhost:5173/reset-password`. Add 127.0.0.1 variants only if using that hostname. Do not change the live project's Auth settings for these tests. On a future isolated staging project set Site URL to its actual pinned Workspace preview origin and use the same three paths; keep production Site URL stable.

## Ordered SQL rollout — future authorized operation only

Verify installed baseline through 034 and approved backup/restore evidence before applying these files once, in order, to an approved isolated staging target:

1. `database/migrations/035_fixed_meal_sessions.sql`
2. `database/migrations/036_member_refunds.sql`
3. `database/migrations/037_fixed_statement_archive.sql`
4. `database/migrations/038_payment_event_inbox.sql`
5. `database/migrations/039_fixed_pilot_resilience.sql`

Do not apply `database/proposals/member_refunds.sql` separately; 036 includes it. Keep 001–034 immutable. 039 replaces selected baseline functions and supersedes 035's shared read lock with an MVCC location read. These are individually transactional files, not rerunnable migration commands. Record applied filenames/hashes in the deployment ledger. Do not blindly reapply earlier files to a partially upgraded database.

Deploy schema before compatible API/client code. Never point old frontend write paths at the upgraded database as a rollback shortcut. The destructive backwards rollback in the temporary-cluster harness proves local parity only; it is not a production rollback procedure. Production recovery must preserve issued receipts, liabilities and events via compatible app rollback or an approved forward repair.

## Worker and verification checklist

- [ ] Pin reviewed source commit and migration SHA-256 values; include presently untracked sources in the reviewed artifact.
- [ ] Record approved isolated staging project and exact preview origins; replace configuration-only project reference and placeholders before any connected staging run.
- [ ] Configure secrets privately, verify historically exposed credentials were rotated, and separate Preview/Production scopes.
- [ ] Rehearse ordered migrations and recovery in isolated staging; record installed schema ledger and local rollback evidence.
- [ ] Deploy Workspace/API and Admin at matching compatible revisions; inspect build/function logs and `/api/health` without secrets.
- [ ] Verify direct navigation, Admin cross-origin API calls, no-store responses, login/MFA, confirmation, recovery and staff invitation redirects with isolated identities.
- [ ] Schedule `POST /api/saas-billing/webhook-replay` every minute with server-only `Authorization: Bearer <PAYMENT_INBOX_REPLAY_SECRET>`; do not store its token in a browser or URL. On serverless hosting this scheduler is required; an in-process timer is insufficient.
- [ ] Observe inbox retry/DLQ alerts, scheduler authorization/failure, cutoff sweep, checkout claim expiry and operator reconciliation; a scheduler URL alone is not evidence of execution.
- [ ] Run `npm run test:browser` locally and review [browser evidence](../testing/FIXED_PILOT_BROWSER_ACCEPTANCE.md). Passing public scenarios does not certify authenticated or provider workflows.
- [ ] Record isolated test-mode provider verification separately after real test plan IDs are supplied. No live monetary transaction is authorized here.
- [ ] Obtain scoped release signoff under Gates 1–7 before any production rollout or live-checkout enablement. Keep `MESS_PILOT_LIVE_CHECKOUT_ENABLED=false`.

## Local migration fingerprints

These identify the current working files, not a remotely installed or committed release.

| File | SHA-256 |
| --- | --- |
| `035_fixed_meal_sessions.sql` | `7a71bf4a9a6f4fa271f308cec6d5bc9c361345b101006d7e841a91360278f03a` |
| `036_member_refunds.sql` | `fe38337add2b4107b3b778d37ed018a361bcb8318cc51edd31f75202a0a84cbc` |
| `037_fixed_statement_archive.sql` | `796f839859ba1bc1a93147a5f02a0cc0a1d4bf3290956870ffd04f9ba2cdd357` |
| `038_payment_event_inbox.sql` | `6fbb2f74aae397f54bc5eeb88a7663dfb5f0a5d9d395df549dc20b90bd044f52` |
| `039_fixed_pilot_resilience.sql` | `76cddfcbfc84ee796a1a896eb612a3f3a5289e3700572f8a62010389d127638e` |
