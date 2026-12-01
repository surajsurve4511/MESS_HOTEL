# Project: HospitalityOS / MessMaster FIXED-PILOT Audit & Technical Verification

## Architecture
- **Database**: PostgreSQL (schema migrations in `database/migrations/001_*.sql` through `038_*.sql`). Migrations 001–034 represent base system state; 035–038 represent recent FIXED-PILOT additions.
- **Backend API**: Express.js in `apps/api/src` with product domains (`products/mess/`) and platform services (`platform/subscriptions/`, `platform/locations/`, `platform/security/`).
- **Frontend / Clients**: Next.js / Vite SPA in `apps/admin/`.
- **Test Infrastructure**: Standalone Node.js test harness in `scripts/test-fixed-pilot-db.mjs` executing native PostgreSQL ephemeral clusters via UNIX domain sockets without live Supabase credentials. Unit tests run via Vitest in `apps/api/src/tests/fixedPilot.unit.test.js`.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Migration 035 Forward/Rollback & Schema Objects | Daily meal sessions, redemptions, attendance trigger, column defaults | M1 | 035_fixed_meal_sessions.sql, Survey 1 |
| 2 | Migration 036 Forward/Rollback & Schema Objects | Member refunds, invoice refund blocking, checklist update | M1 | 036_member_refunds.sql, Survey 1 |
| 3 | Migration 037 Forward/Rollback & Schema Objects | Consolidated member statement & safe location archival | M1 | 037_fixed_statement_archive.sql, Survey 1 |
| 4 | Migration 038 Forward/Rollback & Schema Objects | Payment event inbox & webhook leasing functions | M1 | 038_payment_event_inbox.sql, Survey 1 |
| 5 | Operational Claims Verification | Compare implementation against claims in FIXED_PILOT_COMPLETION.md | M1 | FIXED_PILOT_COMPLETION.md, Survey 1 & 2 |
| 6 | Concurrency & Race Conditions | Meal redemption row-level locking vs multi-gate concurrency bottlenecks | M1 | redeem_fixed_member_meal, Survey 2 |
| 7 | Timezone & Date Boundaries | Hardcoded 'Asia/Kolkata' vs messes.timezone='UTC' 5.5h discrepancy | M1 | 037, 036, 027, 028, members.routes.js, Survey 2 |
| 8 | Multi-Tenant Parameter Scoping | Verify org_id and mess_id scoping across RPCs and endpoints | M1 | Express middleware, JWT org_id, Survey 2 |
| 9 | Webhook Leasing & Poison Pill Vulnerability | Missing DLQ / max attempts cap, flat 60s retry without exponential backoff | M1 | 038, webhookWorker.js, Survey 3 |
| 10 | Unordered In-Process Batch Concurrency | Promise.all parallel webhook execution for same subscription | M1 | webhookWorker.js:12, Survey 3 |
| 11 | Unhandled Partial Failure States | Client gets error while DB state partially committed or un-reconciled | M1 | Express routes, webhook replay, Survey 2 & 3 |
| 12 | Comprehensive Audit Register | Document verified strengths and confirmed defects with file/line/repro/severity | M1 | All findings, Audit Register |
| 13 | Prioritized Next Engineering Tasks Specification | Concrete step-by-step technical plan for AI engineer | M1 | All findings, Action Plan |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | FIXED-PILOT Verification, Flaw Discovery & Audit Register | Comprehensive dynamic/static verification of migrations 035-038 & backward rollback on disposable PG; adversarial flaw discovery across concurrency, timezone, multitenancy, webhooks; audit register & next tasks specification | Survey complete | IN_PROGRESS |

## Code Layout
- `database/migrations/`: Migrations 001 to 038. Migrations 001–034 are immutable. 035–038 are the new FIXED-PILOT migrations.
- `apps/api/src/products/mess/`: MessMaster product routes (`sessions.routes.js`, `statements.routes.js`, `refunds.js`, `members.routes.js`).
- `apps/api/src/platform/locations/`: Location archival logic (`locationArchive.js`).
- `apps/api/src/platform/subscriptions/`: Webhook routes & worker (`billing.routes.js`, `webhookWorker.js`, `paymentSecurity.js`).
- `scripts/`: Test harnesses (`test-fixed-pilot-db.mjs`, `test-foundation-db.mjs`, `test-legacy-invoices-db.mjs`).
- `docs/operations/`: Operational documentation (`FIXED_PILOT_COMPLETION.md`).
- `.agents/`: Agent metadata and reports only.
