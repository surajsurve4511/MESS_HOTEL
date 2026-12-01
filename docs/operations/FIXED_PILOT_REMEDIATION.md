# Fixed-pilot prioritized remediation

The requested Tasks 1–10 are implemented locally. Migrations 001–034 are unchanged. Install 035–038 and then 039; the baseline cancellation, credit-note, checkout and payment-application function repairs live in `039_fixed_pilot_resilience.sql`.

- Migration 035 introduces shared read authorization; migration 039 removes the location row lock for read-only authority so dashboard reads can coexist with redemption. Write authority retains its location lock. Participation request keys acquire the organization-scoped advisory transaction lock.
- Closeout, refunds, cancellations, credit notes and member summaries resolve the location timezone with the Kolkata fallback.
- Webhook failures use exponential backoff with 75–100% jitter, capped at one day, and enter `dead_letter` on attempt ten. Dead letters cannot be claimed. Failure updates require the current unexpired lease.
- Claimed events run chronologically within each subscription group, with groups running concurrently. Paid period extensions are applied independently of state-event timestamps, protecting older verified charges across batches and workers. Webhook identity conflicts return 409 and invalid inputs return 400.
- Checkout claims expire after fifteen minutes. Provider mappings and claim fencing remain intact. A gateway timeout retains its claim until expiry rather than immediately clearing an uncertain external create.
- Post-commit schema validation failures in sessions, refunds and fixed contracts return the committed data with `warning: COMMITTED_RECEIPT_SCHEMA_MISMATCH` and emit a redacted critical `POST_COMMIT_VALIDATION_FAILED` alert. Receipt identity/terms mismatches and read validation failures remain fail closed.

## Verification

- `node scripts/test-fixed-pilot-rollback-db.mjs`: passes forward application through 039, functional assertions, rollback, zero catalog differences, restored baseline function definitions, and reapplication.
- `npm run test:fixed-pilot-db`: passes temporary PostgreSQL functional and concurrency suites.
- API unit tests: 43 files / 1164 tests pass.
- Workspace unit tests: 34 files / 432 tests pass.

Regression assertions cover date-line timezone boundaries (effective and future cancellations, credits and refunds), dead-letter exclusion, retry fencing/backoff, fresh/expired checkout claims, older paid charges, subscription-group ordering and committed schema warnings.

## Read concurrency follow-up

Migration 039 replaces the prescribed `FOR SHARE` read lock with an MVCC location lookup, because PostgreSQL shared row locks still conflict with redemption's `FOR UPDATE`. Organization and subscription authority checks remain in place, as do transactional location locks on write paths. Concurrent tests hold a dashboard read transaction open while completing redemption with a 500 ms lock timeout, both before cutoff and after the preparation snapshot has been frozen. Cancellation and staff-revocation races remain covered.

A read that first persists a due preparation snapshot still performs a write and therefore holds that session row lock until commit. Normal reads of already-frozen snapshots do not take that lock. Venue-wide write serialization (FLAW-02) remains outside this change.

Subscription ordering is within each claimed batch in one process; it does not establish global event ordering across workers or retries. The independent paid-period update protects purchased entitlement in those cases.
