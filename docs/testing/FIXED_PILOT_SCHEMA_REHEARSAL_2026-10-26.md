# Fixed-pilot installed-schema rehearsal

Rehearsed on 26 October 2026 against source commit `9cd99d46ca859431749253279a1d9e028b5152c3`. This is local compatibility evidence, not installation or production acceptance.

## Scope and results

The configured Supabase project's PostgreSQL 17.6 schema was exported through a read-only connection. Only schema definitions for `public`, `auth`, and `extensions` were copied; no customer rows were exported. The export was restored into a temporary, Unix-socket-only PostgreSQL 18 database. Owner assignments were omitted. Referenced role names were recreated locally, and local pgcrypto/uuid-ossp extensions were installed before restore. The extensions schema creation was adjusted in the local restore copy to avoid duplicate creation. No migration files were edited.

| Check | Result |
| --- | --- |
| Existing synthetic native fixed-pilot harness | Passed, including redemption/cancellation concurrency and revoked-staff checks |
| Installed schema restore | Passed with the local adaptations above |
| Migrations 035, 036, 037, 038, 039 in sequence | All applied successfully locally |
| Original fixedPilot.rollback.sql on copied schema | Failed: synthetic staff invitation omits required org_id and other fields |
| Same assertions with complete synthetic invitation | Passed |
| Pause/resume after migrations 035–039 | Failed: LOCATION_LIFECYCLE_REQUIRED |
| Restore pre-rehearsal lifecycle function, then pause/resume and pilot assertions | Passed |

The invitation-only test adaptation supplied org_id, created_by, role_id, synthetic email/name, and a synthetic 64-character token hash. It changed no application function or database constraint. The subsequent compatibility change brings this fixture into the repository and makes both native pilot harnesses use the actual invitation table definition from migration 020.

## Confirmed installation blocker

Migration 037 replaces `public.protect_location_lifecycle()` with a version that rejects changes to `is_active`. The installed function already contains the later migration 041 behavior. Applying the missing migrations in numeric order therefore regresses existing pause/resume support.

Restoring the exact captured pre-installation function after migration 039 resolved the regression in the local rehearsal and retained passing archive/closeout assertions. This establishes a candidate ordering repair, not blanket approval to reapply migration 041: that file also replaces `get_my_profile_context()`, whose installed body was previously observed to differ from the repository version.

## Installation preparation

1. Repeat on PostgreSQL 17 to match the hosted major version, with complete synthetic fixtures and explicit function privilege/owner comparisons.
2. Apply candidate migration 042 after 035–039 in the isolated rehearsal. It preserves pause/resume and audited archive, rejects archived-location reactivation/history changes, and leaves the installed profile-context function untouched. Verify it against the current hosted schema before installation.
3. Rehearse against an approved isolated data copy or representative fixtures for existing financial/history rows; this schema-only run cannot establish preservation of real rows.
4. Capture a restorable backup and compatible API/client revisions, verify current schema fingerprints immediately before installation, and prepare the complete installation transaction/recovery procedure for review.
5. Install only after the concrete rollout is authorized, then verify catalog privileges and the hosted business journeys. Scheduler, provider/device acceptance and release signoff remain separate gates.

No live SQL writes, migrations, deployments, provider calls or customer transactions occurred. The temporary PostgreSQL server was stopped. Private schema/diagnostic artifacts remain under `/tmp/mess-rehearsal-ecYs9j`; they are not committed and may disappear after reboot.

## Candidate compatibility migration (local verification)

[Migration 042](../../database/migrations/042_fixed_pilot_location_compatibility.sql) replaces only `protect_location_lifecycle()` inside a transaction and requires the archive table and existing trigger function. Existing migrations remain unchanged. It preserves the trigger's OID, owner and ACL; no new execute privileges are granted. Unlike 041, it also rejects changes to an archived location's active flag and closing-event metadata. The receipt-backed archive path requires the original closing metadata to remain unchanged.

Both native harnesses now apply 042 after 039, apply it twice to verify retry behavior, compare all unrelated public function definitions/owners/ACLs, and run [lifecycle behavior assertions](../../apps/api/src/tests/locationCompatibility.rollback.sql) alongside the full pilot assertions. Coverage includes active/closing pause/resume, tenant transfer denial, unaudited closing/archive denial, audited archive, archived-location reactivation/history denial and retained closing-event identity. The rollback harness also verifies its existing baseline catalog comparisons and forward reapplication. These checks run against disposable synthetic PostgreSQL 18 databases; the new candidate has not yet been rerun against a fresh hosted-schema export or PostgreSQL 17.

Commands: `node scripts/test-fixed-pilot-db.mjs` and `node scripts/test-fixed-pilot-rollback-db.mjs`. The compatibility helper is `scripts/fixed-pilot-location-compatibility.mjs`. The original temporary schema artifacts are no longer available in the current session; this report retains the observed earlier results without claiming a fresh actual-schema run.

For the already-installed 040/041 environment, the candidate order is **035 → 036 → 037 → 038 → 039 → 042**. Do not reapply 040/041 or edit installed migration files. Quiesce writes throughout the reviewed maintenance window because 037 temporarily restores the old pause restriction before 042 repairs it. If a migration fails, keep affected workflows unavailable and diagnose the partially applied sequence; each historical migration commits independently. A production recovery procedure must preserve issued records and should use a reviewed forward repair, not the synthetic harness's destructive rollback SQL. Live installation remains pending.
