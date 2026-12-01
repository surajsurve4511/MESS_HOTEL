# Durable Jobs, Event Outbox, Idempotency, and API Error Sanitization

**Scope:** IMP-12 · **Requirements:** OPS-11, INT-01, INT-02, INT-03, NFR-04 · **Acceptance Scenarios:** ACC-25, ACC-27, ACC-30, ACC-31 · **Decisions:** DEC-07, DEC-12

---

## 1. Overview & Core Invariants

HospitalityOS implements transactional outbox event delivery, durable distributed job leases, deterministic request idempotency, and sanitized API error contracts to ensure system resilience, zero duplicate effects, and security against information leakage.

### Key Invariants

1. **Transactional Outbox Decoupling (OPS-11 / NFR-04):**
   - Business mutations (e.g. order acceptance, payment capture, contract creation, kitchen dispatch) commit their core database state and insert an outbox event into `public.event_outbox` within the **same atomic database transaction**.
   - External side effects (thermal printing, SMS notifications, email dispatches, webhook relays) execute asynchronously in workers decoupled from the business transaction.
   - **Non-Rollback Invariant:** An external dispatch failure or printer timeout **never** rolls back or recreates a valid committed sale.

2. **Durable Worker Leases with SKIP LOCKED (INT-03 / ACC-31):**
   - Background event outbox processing (`claim_event_outbox`) and scheduled tasks (`acquire_job_lease`) use PostgreSQL `FOR UPDATE SKIP LOCKED` and lease tokens.
   - Multiple concurrent workers cannot claim the same event or execute the same scheduled task simultaneously.
   - If a worker crashes or drops connectivity before completion, its lease expires automatically (`lease_until <= clock_timestamp()`), making the event eligible for recovery without duplicate business effects.

3. **Stale Lease Fencing (Kill-Worker Replay Immunity, INT-03 / NFR-04):**
   - When completing an event (`complete_event_outbox`) or releasing a scheduled job (`release_job_lease`), the worker must supply its active `leaseToken`.
   - Stale workers (e.g. paused by GC, network split, or SIGKILL recovery) whose lease timed out and was reassigned are fenced and rejected with `INVALID_OR_EXPIRED_LEASE`.

4. **Bounded Retries & Dead Letter Queue (INT-03 / ACC-31):**
   - Failing outbox events back off exponentially (`fail_event_outbox`).
   - After reaching maximum attempts (default 5), the event transitions to `dead_letter` status, alerting operators.
   - Platform super administrators can manually inspect and retry dead-lettered events via `operator_retry_dead_letter_event` (`POST /api/admin/outbox/:id/retry`).

5. **Deterministic Request Idempotency (INT-01 / INT-02):**
   - Mutating API endpoints accept `Idempotency-Key` or `X-Request-Id`.
   - The system computes a canonical, recursively key-sorted SHA-256 payload hash (`computePayloadHash`).
   - Replayed requests with matching payload hashes return the original cached response with `X-Idempotency-Replay: true`.
   - Concurrent requests with identical keys return `409 Conflict` (`CONCURRENT_REQUEST`).
   - Requests reusing an existing idempotency key with conflicting payloads are rejected with `422 Unprocessable Entity` (`IDEMPOTENCY_PAYLOAD_MISMATCH`).

6. **Error Sanitization & Secret Scrubbing (INT-01 / INT-02 / ACC-30):**
   - API error responses follow a standardized envelope: `{ error, code, correlationId, timestamp, details? }`.
   - Errors expose **zero** SQL queries, table/column names, PostgreSQL error codes (e.g. 42P01, 23505), passwords, bearer tokens, or unrelated tenant information.
   - Database and business errors map deterministically to stable machine-readable codes (`CONFLICT`, `VALIDATION_FAILED`, `IDEMPOTENCY_PAYLOAD_MISMATCH`, `INTERNAL_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `INVALID_OR_EXPIRED_LEASE`).

---

## 2. API Surface

| Method | Endpoint | Authority | Description |
|---|---|---|---|
| `GET` | `/api/admin/jobs` | Super Admin | Lists scheduled jobs and outbox queue telemetry counts |
| `GET` | `/api/admin/outbox` | Super Admin | Lists outbox events with optional status filter (`pending`, `leased`, `failed`, `dead_letter`) |
| `POST` | `/api/admin/outbox/:id/retry` | Super Admin | Resets a dead-lettered outbox event to `pending` with attempts = 0 |
| `POST` | `/api/admin/jobs/:jobName/retry` | Super Admin | Resets a failed or dead-lettered scheduled job to `idle` |

---

## 3. Database Functions & Tables (Migration 054)

- `public.event_outbox`: Append-only transactional event buffer with lease tokens, retry counters, and reconciliation references.
- `public.scheduled_jobs`: Job registry for periodic sweeps (`meal_cutoff_sweep`, `subscription_expiry_sweep`, `reconciliation_sweep`, `event_outbox_sweep`).
- `public.api_idempotency_keys`: Scoped request idempotency log with canonical hashes and cached responses.

### Authoritative Stored Procedures:
- `publish_outbox_event(...)`: Race-safe, idempotent event publication.
- `claim_event_outbox(batch_size, lease_seconds, worker_id)`: Atomic `SKIP LOCKED` batch lease acquisition.
- `complete_event_outbox(id, lease, reconciliation_ref)`: Fenced completion verifying lease token.
- `fail_event_outbox(id, lease, error, backoff_seconds)`: Bounded backoff and dead-lettering.
- `operator_retry_dead_letter_event(id, operator_id)`: Audited operator retry.
- `acquire_job_lease(job_name, lease_seconds, worker_id)`: Atomic scheduled job lease locking.
- `release_job_lease(job_name, lease, success, error)`: Release with success/fail status and interval rescheduling.
- `check_or_record_idempotency(org_id, user_id, key, path, hash)`: Atomic key registration and replay lookup.
- `complete_idempotency(org_id, key, status, body)`: Caches response payload upon request completion.

---

## 4. Verification Evidence

- **Unit Test Suite:** `apps/api/src/tests/durableJobs.unit.test.js` (15 passing tests).
- **PostgreSQL Native Suite:** `scripts/test-durable-jobs-db.mjs` (44 assertions covering lease concurrency, crash recovery, expired lease reclamation, kill-worker fencing, payload hash determinism, and OPS-11 decoupling).
- **OpenAPI Specification:** `docs/api/durable-jobs.openapi.json`.
