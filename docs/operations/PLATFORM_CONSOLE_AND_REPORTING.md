# Platform-Owner Operations Console & Subscription Reporting Guide

**Scope:** IMP-11 · **Requirements:** ADM-01, ADM-02, ADM-03, ADM-04, ADM-06, ADM-07 · **Acceptance Scenarios:** ACC-28, ACC-29 · **Decisions:** DEC-03, DEC-05, DEC-06, DEC-12

---

## 1. Overview & Core Invariants

The Platform-Owner Operations Console provides super administrators with full-dataset visibility, audited tenant access lifecycle management, honest operations telemetry, and transparent subscription reporting without fabricated metrics or client-side truncation.

### Key Invariants

1. **Full-Dataset Scoped Aggregation (>200 Tenants, ADM-01 / ACC-28):**
   - The platform directory evaluates total counts, status filters, and search terms across the entire database dataset in a single materialized SQL snapshot (`admin_business_directory`).
   - Tenant listings scale beyond 200 clients with deterministic pagination (`ORDER BY created_at DESC, id DESC LIMIT p_limit OFFSET (p_page-1)*p_limit`). Totals reflect the actual eligible dataset, not merely the current page slice.

2. **Audited Access Transitions (ADM-02 / DEC-06):**
   - Approvals, rejections, suspensions, and restorations require super administrator identity, audited reasons, and idempotency request keys (`transition_business_access`).
   - **Non-Fabrication Invariant:** Approving or restoring a merchant account never fabricates captured subscription payments or extends an expired subscription period.

3. **Truthful Telemetry & Integration Health (ADM-03 / ADM-06):**
   - Health reporting strictly distinguishes configured provider secrets from verified working integrations. Having a Razorpay API key or webhook secret configured reports `unverified` until actual transaction events are successfully captured and processed.
   - Telemetry tracks unhandled inbox events, failed jobs, and the age of the oldest unresolved issue (`oldestUnresolvedIssueAgeMinutes`).
   - **No False Green:** Database outages or unresolved backlogs immediately trigger `outage` or `degraded` incident statuses rather than displaying false operational health.

4. **Time-Bounded Courtesy & Troubleshooting Grants (ADM-04 / ACC-28):**
   - Courtesy access is granted exclusively through reasoned, time-bounded allocations (1 to 30 days) via `grant_courtesy_access`.
   - Courtesy grants are append-only and immutable (`guard_courtesy_grant_immutability`).
   - Courtesy access updates subscription state with `is_courtesy = true` and `courtesy_grant_id`, but generates **zero** payment rows and is **strictly excluded** from paid conversion and Monthly Recurring Revenue (MRR).

5. **Authoritative Subscription Reporting with Denominators (ADM-07 / ACC-28):**
   - Platform reporting (`admin_platform_reporting`) provides executive metrics across all approved merchants:
     - **Activation Rate:** Active non-test organizations with at least one active location over total approved non-test organizations.
     - **Paid Conversion Rate:** Active non-test organizations with at least one paid subscription over total approved non-test organizations.
     - **Paid MRR:** Sum of monthly fees for active paid subscriptions, strictly excluding test/demo accounts (`is_test = true`, `demo` in name/tag) and courtesy grants.
     - **Overdue Collections:** Total count and amount of past-due unpaid invoices.
     - **Cancellations:** Active subscriptions marked to cancel at cycle end.
     - **Support Effort:** Active support grants count and cumulative duration in hours.
   - Every metric explicitly exposes its numerator and denominator (`{ numerator, denominator, ratePercentage }`).

---

## 2. API Surface

All platform owner console routes reside under `/admin` and require recent MFA assurance (`requireRecentMfa`) and platform super administrator privileges (`is_super_admin = true`):

| Method | Endpoint | Authority | Description |
|---|---|---|---|
| `GET` | `/admin/security-status` | Super Admin + MFA | Returns verified session timestamps |
| `GET` | `/admin/billing-status` | Super Admin + MFA | Gateway mode and plan configuration counts |
| `GET` | `/admin/telemetry` | Super Admin + MFA | Operations health, webhook backlog, oldest issue age, backup evidence |
| `GET` | `/admin/reporting` | Super Admin + MFA | Full-dataset subscription, MRR, conversion, and support metrics |
| `GET` | `/admin/organizations` | Super Admin + MFA | Server-paginated directory search with full-dataset status counts |
| `POST` | `/admin/organizations/:id/approve` | Super Admin + MFA | Audited business approval |
| `POST` | `/admin/organizations/:id/reject` | Super Admin + MFA | Audited application rejection |
| `POST` | `/admin/organizations/:id/suspend` | Super Admin + MFA | Audited security suspension |
| `POST` | `/admin/organizations/:id/restore` | Super Admin + MFA | Audited access restoration |
| `GET` | `/admin/organizations/:id/access-history` | Super Admin + MFA | Bounded audit log of business access transitions |
| `POST` | `/admin/organizations/:id/courtesy-grant` | Super Admin + MFA | Issues reasoned, time-bounded courtesy access |
| `GET` | `/admin/courtesy-grants` | Super Admin + MFA | Lists recent courtesy grants |
| `POST` | `/admin/courtesy-grants/:id/revoke` | Super Admin + MFA | Revokes active courtesy access |
| `POST` | `/admin/support-grants` | Super Admin + MFA | Time-bounded scoped customer support grant |
| `GET` | `/admin/support-grants` | Super Admin + MFA | Lists support access grants |
| `POST` | `/admin/support-grants/:id/revoke` | Super Admin + MFA | Revokes active support grant |
| `GET` | `/admin/support-grants/:id/audit` | Super Admin + MFA | Audit log of actions executed under support grant |

---

## 3. Database Migration & Schema (Migration 053)

Migration `database/migrations/053_platform_telemetry_reporting_and_courtesy_grants.sql`:

- `public.organizations`: added `is_test BOOLEAN NOT NULL DEFAULT false`.
- `public.courtesy_grants`: table recording `(id, org_id, product_id, plan_id, granted_by, purpose, duration_days, starts_at, expires_at, revoked_at, created_at)`.
- `guard_courtesy_grant_immutability()`: trigger disallowing deletion (`RECEIPT_IMMUTABLE`) and field modifications.
- `public.product_subscriptions`: added `is_courtesy BOOLEAN NOT NULL DEFAULT false` and `courtesy_grant_id UUID`.
- `grant_courtesy_access(...)`: atomic RPC issuing courtesy access and updating subscription.
- `revoke_courtesy_access(...)`: atomic RPC revoking courtesy grant and completing subscription.
- `admin_platform_reporting(...)`: authoritative reporting procedure returning full-dataset metrics with denominators.
- `admin_business_directory(...)`: updated directory procedure returning `is_test` badge.

---

## 4. Verification Evidence

- **Unit Suite:** `apps/api/src/tests/admin.unit.test.js` (52 passed tests).
- **PostgreSQL Suite:** `scripts/test-platform-console-db.mjs` (30 native PostgreSQL assertions covering scale beyond 200 clients, transitions, courtesy grant immutability, reporting denominators, and super-admin authorization).
- **Frontend Build:** `apps/admin` builds cleanly with zero TypeScript errors.
