/** Isolated PostgreSQL data transfer and safe import/export tests. Antigravity, 2026-11-24.
 * IMP-06 / PLT-10 / INT-06 / ACC-08 / ACC-30 / DEC-13.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-transfer-'), cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55465',
  PGDATABASE: 'postgres', PGUSER: userInfo().username, PGPASSWORD: '',
  PGSSLMODE: 'disable', PGOPTIONS: '-c statement_timeout=10000 -c lock_timeout=5000'
};

function command(name, args, input) {
  const r = spawnSync(path.join(binaries, name), args, { env, input, encoding: 'utf8', timeout: 20000 });
  if (r.error || r.status !== 0) throw Error(r.stderr || r.error?.message || 'Native command failed');
  return r.stdout.trim();
}

const args = ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'];
const sql = input => command('psql', args, input);
let checks = 0;

function asserts(input, want, label) {
  const got = sql(input);
  if (got !== want) throw Error(`${label}: expected '${want}', got '${got}'`);
  checks++;
  console.log(`PASS: ${label}`);
}

function rejects(input, code) {
  try {
    sql(input);
  } catch (e) {
    if (e.message.includes(code)) {
      checks++;
      console.log(`PASS: ${code}`);
      return;
    }
    throw e;
  }
  throw Error(`Expected ${code}`);
}

const id = n => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const orgA = id(1), ownerA = id(2), staffA = id(3);
const orgB = id(4), ownerB = id(5);
const siteA = id(10), siteInactive = id(11);
const batch1 = id(20), batch2 = id(21);
const key1 = id(50), key2 = id(51);
const exportJob1 = id(60);
const token1 = id(70), tokenExpired = id(71);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55465 -h ''`, 'start']);

  // Base schema
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.organizations(id UUID PRIMARY KEY, name TEXT NOT NULL, owner_id UUID, approval_status TEXT DEFAULT 'active');
    CREATE TABLE public.profiles(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT, email TEXT, phone TEXT);
    CREATE TABLE public.messes(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT, is_active BOOLEAN DEFAULT true, lifecycle_state TEXT DEFAULT 'active');
    CREATE TABLE public.subscribers(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID REFERENCES public.messes(id), profile_id UUID REFERENCES public.profiles(id), status TEXT DEFAULT 'active', billing_mode TEXT DEFAULT 'fixed_period_v1', balance_credits INT DEFAULT 0);
    CREATE TABLE public.invoices(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID REFERENCES public.messes(id), subscriber_id UUID REFERENCES public.subscribers(id), amount_due INT, status TEXT);
  `);

  // Install migration 048
  sql(migration('048_data_imports_and_exports.sql'));

  // Seed test data
  sql(`
    INSERT INTO public.organizations(id, name, owner_id) VALUES ('${orgA}', 'Org A', '${ownerA}');
    INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${ownerA}', '${orgA}', 'Owner A', 'ownerA@test.local');
    INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${staffA}', '${orgA}', 'Staff A', 'staffA@test.local');
    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state) VALUES ('${siteA}', '${orgA}', 'Site A', true, 'active');
    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state) VALUES ('${siteInactive}', '${orgA}', 'Site Inactive', false, 'archived');

    INSERT INTO public.organizations(id, name, owner_id) VALUES ('${orgB}', 'Org B', '${ownerB}');
    INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${ownerB}', '${orgB}', 'Owner B', 'ownerB@test.local');

    -- Pre-existing subscriber for duplicate testing
    INSERT INTO public.profiles(id, org_id, name, phone, email) VALUES ('${id(100)}', '${orgA}', 'Existing User', '9876543210', 'existing@test.local');
    INSERT INTO public.subscribers(id, mess_id, profile_id, status) VALUES ('${id(101)}', '${siteA}', '${id(100)}', 'active');
  `);

  console.log('\nTesting Data Import Preview Staging:');
  sql(`
    INSERT INTO public.data_import_batches(id, org_id, mess_id, actor_id, request_key, batch_type, status, provenance, total_rows, valid_rows, invalid_rows, duplicate_rows)
    VALUES ('${batch1}', '${orgA}', '${siteA}', '${ownerA}', '${key1}', 'members', 'previewed', 'Q4 Roster', 3, 1, 1, 1);

    -- Row 1: Valid new member with opening balance
    INSERT INTO public.data_import_rows(batch_id, row_index, raw_data, normalized_data, validation_status)
    VALUES ('${batch1}', 1, '{"name":"New Member","phone":"9876543211","opening_balance":"500"}'::jsonb,
            '{"name":"New Member","phone":"9876543211","email":null,"opening_balance_paise":50000}'::jsonb, 'valid');

    -- Row 2: Invalid row
    INSERT INTO public.data_import_rows(batch_id, row_index, raw_data, normalized_data, validation_status, errors)
    VALUES ('${batch1}', 2, '{"name":"","phone":"123"}'::jsonb, null, 'invalid', '["Name is required"]'::jsonb);

    -- Row 3: Duplicate row
    INSERT INTO public.data_import_rows(batch_id, row_index, raw_data, normalized_data, validation_status, duplicate_of_id)
    VALUES ('${batch1}', 3, '{"name":"Existing User","phone":"9876543210"}'::jsonb,
            '{"name":"Existing User","phone":"9876543210","email":null,"opening_balance_paise":0}'::jsonb, 'duplicate', '${id(101)}');
  `);

  asserts(`SELECT count(*) FROM public.data_import_batches WHERE id='${batch1}';`, '1', 'batch created in previewed state');
  asserts(`SELECT count(*) FROM public.data_import_rows WHERE batch_id='${batch1}';`, '3', '3 rows staged for preview');
  asserts(`SELECT count(*) FROM public.subscribers WHERE mess_id='${siteA}';`, '1', 'no new subscribers created during preview');

  console.log('\nTesting Data Import Commit Authority & Validation:');
  // Non-owner cannot commit
  rejects(`SELECT public.commit_member_import_batch('${orgA}', '${staffA}', '${siteA}', '${batch1}', '${key1}', '2026-11-01');`, 'OWNER_REQUIRED');

  // Inactive or archived location cannot be committed to
  rejects(`SELECT public.commit_member_import_batch('${orgA}', '${ownerA}', '${siteInactive}', '${batch1}', '${key1}', '2026-11-01');`, 'LOCATION_NOT_ACTIVE');

  // Missing parameters
  rejects(`SELECT public.commit_member_import_batch('${orgA}', '${ownerA}', '${siteA}', '${batch1}', NULL, '2026-11-01');`, 'COMMIT_INPUT_INVALID');
  rejects(`SELECT public.commit_member_import_batch('${orgA}', '${ownerA}', '${siteA}', '${batch1}', '${key1}', NULL);`, 'COMMIT_INPUT_INVALID');

  console.log('\nTesting Atomic Data Import Commit (DEC-13 Cutover):');
  // Owner commits with approved cutover date and duplicate resolution = skip
  asserts(
    `SELECT (public.commit_member_import_batch('${orgA}', '${ownerA}', '${siteA}', '${batch1}', '${key1}', '2026-11-01', '{"3":"skip"}'::jsonb)->>'status')::TEXT;`,
    'committed',
    'commit succeeds with approved cutover'
  );

  // Verify subscribers count increased by 1 (valid row only)
  asserts(`SELECT count(*) FROM public.subscribers WHERE mess_id='${siteA}';`, '2', 'exactly one new subscriber added');

  // Verify subscriber was created with fixed_period_v1 billing mode
  asserts(`SELECT billing_mode FROM public.subscribers WHERE mess_id='${siteA}' AND profile_id <> '${id(100)}';`, 'fixed_period_v1', 'new member has fixed_period_v1 billing mode');

  // Verify opening balance invoice created under DEC-13
  asserts(`SELECT amount_due FROM public.invoices WHERE mess_id='${siteA}';`, '50000', 'opening balance invoice created with 50000 paise (Rs 500)');

  // Verify row statuses
  asserts(`SELECT validation_status FROM public.data_import_rows WHERE batch_id='${batch1}' AND row_index=1;`, 'committed', 'valid row marked committed');
  asserts(`SELECT validation_status FROM public.data_import_rows WHERE batch_id='${batch1}' AND row_index=2;`, 'invalid', 'invalid row remained skipped');
  asserts(`SELECT validation_status FROM public.data_import_rows WHERE batch_id='${batch1}' AND row_index=3;`, 'rejected', 'duplicate row marked rejected per resolution');

  // Verify batch status and counts
  asserts(`SELECT status FROM public.data_import_batches WHERE id='${batch1}';`, 'committed', 'batch status is committed');
  asserts(`SELECT committed_rows FROM public.data_import_batches WHERE id='${batch1}';`, '1', 'batch committed_rows is 1');
  asserts(`SELECT cutover_date::TEXT FROM public.data_import_batches WHERE id='${batch1}';`, '2026-11-01', 'cutover date recorded');

  console.log('\nTesting Idempotency & Replay (ACC-08):');
  // Replaying the commit with the same key returns replayed: true
  asserts(
    `SELECT (public.commit_member_import_batch('${orgA}', '${ownerA}', '${siteA}', '${batch1}', '${key1}', '2026-11-01', '{"3":"skip"}'::jsonb)->>'replayed')::TEXT;`,
    'true',
    'idempotent replay returns replayed: true'
  );

  // Assert counts remained unchanged on replay
  asserts(`SELECT count(*) FROM public.subscribers WHERE mess_id='${siteA}';`, '2', 'subscriber count unchanged after replay');
  asserts(`SELECT count(*) FROM public.invoices WHERE mess_id='${siteA}';`, '1', 'invoice count unchanged after replay');

  // Conflicting request key on different batch fails
  rejects(
    `SELECT public.commit_member_import_batch('${orgA}', '${ownerA}', '${siteA}', '${batch2}', '${key1}', '2026-11-01');`,
    'IDEMPOTENCY_CONFLICT'
  );

  console.log('\nTesting Data Export Jobs & Audit (INT-06 / ACC-30):');
  // Seed export job
  sql(`
    INSERT INTO public.data_export_jobs(id, org_id, mess_id, actor_id, export_type, status, download_token, expires_at)
    VALUES ('${exportJob1}', '${orgA}', '${siteA}', '${ownerA}', 'members', 'pending', '${token1}', clock_timestamp() + interval '1 hour');

    INSERT INTO public.data_export_jobs(id, org_id, mess_id, actor_id, export_type, status, download_token, expires_at)
    VALUES ('${id(61)}', '${orgA}', '${siteA}', '${ownerA}', 'dues', 'pending', '${tokenExpired}', clock_timestamp() - interval '1 second');
  `);

  // Record valid download
  asserts(
    `SELECT (public.record_export_download('${token1}', '192.168.1.10', 'Mozilla/5.0')->>'jobId')::TEXT;`,
    exportJob1,
    'record_export_download succeeds for valid token'
  );

  // Verify job updated to completed
  asserts(`SELECT status FROM public.data_export_jobs WHERE id='${exportJob1}';`, 'completed', 'export job marked completed');

  // Verify audit log entry
  asserts(`SELECT count(*) FROM public.data_export_audit WHERE export_job_id='${exportJob1}' AND action='downloaded';`, '1', 'download audited in data_export_audit');

  // Direct modification of audit log is rejected by trigger
  rejects(`UPDATE public.data_export_audit SET action='denied' WHERE export_job_id='${exportJob1}';`, 'DATA_EXPORT_AUDIT_IMMUTABLE');
  rejects(`DELETE FROM public.data_export_audit WHERE export_job_id='${exportJob1}';`, 'DATA_EXPORT_AUDIT_IMMUTABLE');

  // Expired download token rejected
  rejects(`SELECT public.record_export_download('${tokenExpired}', '192.168.1.10', 'Mozilla/5.0');`, 'DOWNLOAD_TOKEN_EXPIRED');

  // Non-existent token rejected
  rejects(`SELECT public.record_export_download('${id(999)}', '192.168.1.10', 'Mozilla/5.0');`, 'DOWNLOAD_TOKEN_INVALID');

  console.log(`\nData transfers and safe import/export DB checks passed: ${checks} assertions.`);
} finally {
  command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']);
  rmSync(directory, { recursive: true, force: true });
}
