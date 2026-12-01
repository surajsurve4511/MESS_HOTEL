/** Isolated PostgreSQL location lifecycle and safe restore tests. Antigravity, 2026-11-23.
 * IMP-05 / PLT-07 / PLT-08 / PLT-09 / ACC-03 / ACC-07.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-location-'), cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55464',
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

const id = n => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const orgA = id(1), ownerA = id(2), staffA = id(3);
const orgB = id(4), ownerB = id(5);
const siteA = id(10), siteB = id(11);
const key1 = id(50), key2 = id(51), key3 = id(52);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55464 -h ''`, 'start']);

  // Base roles and schema
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.organizations(id UUID PRIMARY KEY, name TEXT NOT NULL, owner_id UUID, approval_status TEXT DEFAULT 'active');
    CREATE TABLE public.profiles(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT, email TEXT);
    CREATE TABLE public.messes(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT, is_active BOOLEAN DEFAULT true, timezone TEXT DEFAULT 'Asia/Kolkata');
    CREATE TABLE public.roles(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), is_system BOOLEAN DEFAULT false, name TEXT NOT NULL, permissions JSONB DEFAULT '{}');
    CREATE TABLE public.user_mess_roles(user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE, mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE, role_id UUID REFERENCES public.roles(id) ON DELETE CASCADE, granted_by UUID, PRIMARY KEY(user_id, mess_id, role_id));
    CREATE TABLE public.staff_invitations(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID, mess_id UUID, status TEXT DEFAULT 'pending', expires_at TIMESTAMPTZ DEFAULT clock_timestamp() + interval '1 day');
    CREATE TABLE public.subscribers(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, status TEXT DEFAULT 'active', billing_mode TEXT DEFAULT 'fixed_period_v1', balance_credits INT DEFAULT 0);
    CREATE TABLE public.member_fixed_contracts(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subscriber_id UUID REFERENCES public.subscribers(id), ends_on DATE DEFAULT (CURRENT_DATE + 30));
    CREATE TABLE public.member_contract_cancellations(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), contract_id UUID REFERENCES public.member_fixed_contracts(id), effective_on DATE);
    CREATE TABLE public.invoices(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, amount_due INT);
    CREATE TABLE public.payments(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id UUID, amount INT);
    CREATE TABLE public.pos_orders(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, status TEXT, payment_method TEXT, total_amount INT);
    CREATE TABLE public.pos_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID, subtotal INT);
    CREATE TABLE public.restaurant_orders(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, status TEXT, payment_status TEXT, subtotal INT);
    CREATE TABLE public.restaurant_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID, subtotal INT);
    CREATE TABLE public.subscription_plans(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID);
    CREATE TABLE public.subscriber_attendance(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID);
    CREATE TABLE public.table_sessions(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, is_active BOOLEAN DEFAULT true, expires_at TIMESTAMPTZ DEFAULT clock_timestamp() + interval '1 day');
    CREATE TABLE public.hotel_rooms(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID, mess_id UUID);
    CREATE TABLE public.hotel_stays(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID, room_id UUID REFERENCES public.hotel_rooms(id), status TEXT DEFAULT 'active', guest_token_hash TEXT);
    CREATE TABLE public.stay_folio_payments(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID, stay_id UUID, amount_paise INT);
    CREATE TABLE public.service_orders(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID, mess_id UUID, stay_id UUID, status TEXT DEFAULT 'delivered', total_paise INT DEFAULT 0);
    CREATE TABLE public.service_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID);
    CREATE TABLE public.table_reservations(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, status TEXT);
    CREATE TABLE public.dispatch_orders(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID, to_mess_id UUID, status TEXT);
    CREATE TABLE public.mess_inventory(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, current_stock INT DEFAULT 0);
    CREATE TABLE public.mess_meal_sessions(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, closed_at TIMESTAMPTZ, closes_at TIMESTAMPTZ);
    CREATE OR REPLACE FUNCTION public.reject_receipt_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'RECEIPT_MUTATION_FORBIDDEN'; END; $$;
  `);

  // Load migrations 022, 023, 037, 042, 047
  sql(migration('022_location_closure_checklist.sql'));
  sql(migration('023_location_closing.sql'));
  sql(migration('037_fixed_statement_archive.sql'));
  sql(migration('042_fixed_pilot_location_compatibility.sql'));
  sql(migration('047_location_restore_lifecycle.sql'));

  // Seed test data
  sql(`
    INSERT INTO public.organizations(id, name, owner_id) VALUES ('${orgA}', 'Org A', '${ownerA}');
    INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${ownerA}', '${orgA}', 'Owner A', 'ownerA@test.local');
    INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${staffA}', '${orgA}', 'Staff A', 'staffA@test.local');
    INSERT INTO public.messes(id, org_id, name, is_active) VALUES ('${siteA}', '${orgA}', 'Site A', true);

    INSERT INTO public.organizations(id, name, owner_id) VALUES ('${orgB}', 'Org B', '${ownerB}');
    INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${ownerB}', '${orgB}', 'Owner B', 'ownerB@test.local');
    INSERT INTO public.messes(id, org_id, name, is_active) VALUES ('${siteB}', '${orgB}', 'Site B', true);

    -- Add stay and table session before closing
    INSERT INTO public.hotel_rooms(id, org_id, mess_id) VALUES ('${id(400)}', '${orgA}', '${siteA}');
    INSERT INTO public.hotel_stays(id, org_id, room_id, status, guest_token_hash) VALUES ('${id(401)}', '${orgA}', '${id(400)}', 'checked_out', 'original_guest_hash');
    INSERT INTO public.table_sessions(id, mess_id, is_active, expires_at) VALUES ('${id(402)}', '${siteA}', true, clock_timestamp() - interval '1 hour');
  `);

  console.log('\nTesting Location Closure Checklist & Obligations:');
  // Initial check: active location
  asserts(`SELECT lifecycle_state FROM public.messes WHERE id='${siteA}';`, 'active', 'location starts in active state');

  // Add an active member contract while still active to create an obligation blocker
  sql(`
    INSERT INTO public.subscribers(id, mess_id, status, billing_mode, balance_credits) VALUES ('${id(100)}', '${siteA}', 'active', 'fixed_period_v1', 0);
    INSERT INTO public.member_fixed_contracts(id, subscriber_id, ends_on) VALUES ('${id(101)}', '${id(100)}', CURRENT_DATE + 30);
  `);

  // Non-owner cannot start closing
  rejects(`SELECT public.begin_location_closing('${orgA}', '${staffA}', '${siteA}', '${key1}', 'Closing down branch');`, 'OWNER_REQUIRED');

  // Owner starts closing
  asserts(`SELECT (public.begin_location_closing('${orgA}', '${ownerA}', '${siteA}', '${key1}', 'Closing down branch')->>'state')::TEXT;`, 'closing', 'location moves to closing state');

  // Verify lifecycle event recorded
  asserts(`SELECT count(*) FROM public.location_lifecycle_events WHERE mess_id='${siteA}' AND from_state='active' AND to_state='closing';`, '1', 'lifecycle closing event recorded');

  // In closing state, attempting to add a new subscriber triggers guard_location_commitment and fails
  rejects(`INSERT INTO public.subscribers(id, mess_id, status) VALUES ('${id(102)}', '${siteA}', 'active');`, 'LOCATION_CLOSING');

  // Verify closeout checklist detects obligation
  asserts(`SELECT (public.fixed_location_closeout('${orgA}', '${ownerA}', '${siteA}')->>'canArchive')::TEXT;`, 'false', 'active member contract blocks archive');

  // Attempting to archive while obligations remain fails
  rejects(`SELECT public.archive_fixed_location('${orgA}', '${ownerA}', '${siteA}', '${key2}', 'Attempt archive with blocker');`, 'ARCHIVE_OBLIGATIONS_REMAIN');

  // Now resolve the blocker by cancelling the member contract
  sql(`
    INSERT INTO public.member_contract_cancellations(contract_id, effective_on) VALUES ('${id(101)}', CURRENT_DATE);
    UPDATE public.subscribers SET status='cancelled' WHERE id='${id(100)}';
  `);

  // Also verify staff closeout
  sql(`
    INSERT INTO public.roles(id, org_id, name) VALUES ('${id(200)}', '${orgA}', 'Waiter');
    INSERT INTO public.user_mess_roles(user_id, mess_id, role_id, granted_by) VALUES ('${staffA}', '${siteA}', '${id(200)}', '${ownerA}');
    INSERT INTO public.staff_invitations(mess_id, status) VALUES ('${siteA}', 'pending');
  `);

  // Staff assignment now blocks archive
  asserts(`SELECT (public.fixed_location_closeout('${orgA}', '${ownerA}', '${siteA}')->>'canArchive')::TEXT;`, 'false', 'staff assignment blocks archive');

  // Owner resolves staff access
  asserts(`SELECT (public.resolve_fixed_location_access('${orgA}', '${ownerA}', '${siteA}', '${id(300)}', 'Release staff')->>'locationId')::TEXT;`, siteA, 'resolve staff access succeeds');
  asserts(`SELECT count(*) FROM public.user_mess_roles WHERE mess_id='${siteA}' AND user_id='${staffA}';`, '0', 'staff role revoked');
  asserts(`SELECT count(*) FROM public.staff_invitations WHERE mess_id='${siteA}' AND status='pending';`, '0', 'pending invitations revoked');

  // Now checklist permits archive
  asserts(`SELECT (public.fixed_location_closeout('${orgA}', '${ownerA}', '${siteA}')->>'canArchive')::TEXT;`, 'true', 'obligations resolved allows archive');

  console.log('\nTesting Atomic Location Archive:');
  // Archive location
  asserts(`SELECT (public.archive_fixed_location('${orgA}', '${ownerA}', '${siteA}', '${key2}', 'Final location closure')->>'state')::TEXT;`, 'archived', 'location archived successfully');
  asserts(`SELECT lifecycle_state FROM public.messes WHERE id='${siteA}';`, 'archived', 'messes.lifecycle_state is archived');
  asserts(`SELECT is_active FROM public.messes WHERE id='${siteA}';`, 'f', 'messes.is_active is false');
  asserts(`SELECT is_active FROM public.table_sessions WHERE id='${id(402)}';`, 'f', 'table session invalidated');
  asserts(`SELECT guest_token_hash <> 'original_guest_hash' FROM public.hotel_stays WHERE id='${id(401)}';`, 't', 'guest token hash rotated on archive');

  // Idempotent archive replay returns replayed: true
  asserts(`SELECT (public.archive_fixed_location('${orgA}', '${ownerA}', '${siteA}', '${key2}', 'Final location closure')->>'replayed')::TEXT;`, 'true', 'archive retry returns replayed receipt');

  // Direct modification of archived location is rejected
  rejects(`UPDATE public.messes SET is_active=true WHERE id='${siteA}';`, 'ARCHIVED_LOCATION_CANNOT_CHANGE');
  rejects(`UPDATE public.messes SET lifecycle_state='active' WHERE id='${siteA}';`, 'ARCHIVED_LOCATION_CANNOT_CHANGE');

  console.log('\nTesting Location Safe Restore:');
  // Non-owner cannot restore
  rejects(`SELECT public.restore_archived_location('${orgA}', '${staffA}', '${siteA}', '${key3}', 'Reopen branch');`, 'OWNER_REQUIRED');

  // Non-archived location cannot be restored
  rejects(`SELECT public.restore_archived_location('${orgB}', '${ownerB}', '${siteB}', '${key3}', 'Reopen branch');`, 'LOCATION_NOT_ARCHIVED');

  // Invalid input parameters
  rejects(`SELECT public.restore_archived_location('${orgA}', '${ownerA}', '${siteA}', NULL, 'Reopen branch');`, 'RESTORE_INPUT_INVALID');
  rejects(`SELECT public.restore_archived_location('${orgA}', '${ownerA}', '${siteA}', '${key3}', 'tiny');`, 'RESTORE_INPUT_INVALID');

  // Owner restores archived location
  asserts(`SELECT (public.restore_archived_location('${orgA}', '${ownerA}', '${siteA}', '${key3}', 'Reopening branch availability after renovation')->>'state')::TEXT;`, 'active', 'location restored to active state');
  asserts(`SELECT lifecycle_state FROM public.messes WHERE id='${siteA}';`, 'active', 'messes.lifecycle_state is active');
  asserts(`SELECT is_active FROM public.messes WHERE id='${siteA}';`, 't', 'messes.is_active is true');
  asserts(`SELECT closing_at IS NULL AND closing_by IS NULL AND closing_event_id IS NULL FROM public.messes WHERE id='${siteA}';`, 't', 'closing markers cleared');

  // Invariant: restore did NOT resurrect cancelled contracts or staff roles
  asserts(`SELECT count(*) FROM public.subscribers WHERE mess_id='${siteA}' AND status='active';`, '0', 'restore did not resurrect cancelled member contracts');
  asserts(`SELECT count(*) FROM public.user_mess_roles WHERE mess_id='${siteA}';`, '0', 'restore did not resurrect revoked staff roles');
  asserts(`SELECT count(*) FROM public.table_sessions WHERE mess_id='${siteA}' AND is_active=true;`, '0', 'restore did not resurrect table sessions');

  // Idempotent restore replay
  asserts(`SELECT (public.restore_archived_location('${orgA}', '${ownerA}', '${siteA}', '${key3}', 'Reopening branch availability after renovation')->>'replayed')::TEXT;`, 'true', 'restore retry returns replayed receipt');

  // Idempotency conflict on different reason
  rejects(`SELECT public.restore_archived_location('${orgA}', '${ownerA}', '${siteA}', '${key3}', 'Conflicting reason for restore');`, 'IDEMPOTENCY_CONFLICT');

  // Lifecycle event recorded for reopen
  asserts(`SELECT count(*) FROM public.location_lifecycle_events WHERE mess_id='${siteA}' AND from_state='archived' AND to_state='active';`, '1', 'reopening lifecycle event recorded');

  console.log(`\nLocation lifecycle and safe restore DB checks passed: ${checks} assertions.`);
} finally {
  try { command('pg_ctl', ['-D', cluster, 'stop', '-m', 'immediate']); } catch {}
  rmSync(directory, { recursive: true, force: true });
}
