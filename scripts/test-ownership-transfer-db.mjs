/** Isolated PostgreSQL ownership transfer and role revocation tests; no hosted data. Antigravity, 2026-11-23. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-ownership-'), cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55462',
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

function check(input, want, label) {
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

const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const orgA = id(1), ownerA = id(2), staffA1 = id(3), staffA2 = id(4), foreignStaff = id(5);
const orgB = id(6), ownerB = id(7);
const siteA1 = id(10), siteA2 = id(11), siteB = id(12);
const roleManager = id(20), roleChef = id(21), roleMember = id(22);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55462 -h ''`, 'start']);

  // Base schema
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.organizations(id UUID PRIMARY KEY, name TEXT NOT NULL, owner_id UUID, updated_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE public.profiles(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT, email TEXT);
    CREATE TABLE public.messes(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT);
    CREATE TABLE public.roles(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), is_system BOOLEAN DEFAULT false, name TEXT NOT NULL, permissions JSONB DEFAULT '{}');
    CREATE TABLE public.user_mess_roles(user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE, mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE, role_id UUID REFERENCES public.roles(id) ON DELETE CASCADE, granted_by UUID, PRIMARY KEY(user_id, mess_id, role_id));
  `);

  // Load migration 019 (team_role_events and assign_team_role)
  sql(migration('019_team_roles.sql'));

  // Load migration 045 (ownership transfer, revocation, profile trigger)
  sql(migration('045_ownership_transfer_and_revocation.sql'));

  // Seed baseline data
  sql(`
    INSERT INTO public.organizations(id, name, owner_id) VALUES
      ('${orgA}', 'Business A', '${ownerA}'),
      ('${orgB}', 'Business B', '${ownerB}');

    INSERT INTO public.profiles(id, org_id, name, email) VALUES
      ('${ownerA}', '${orgA}', 'Owner A', 'ownerA@example.invalid'),
      ('${staffA1}', '${orgA}', 'Staff A1', 'staffA1@example.invalid'),
      ('${staffA2}', '${orgA}', 'Staff A2', 'staffA2@example.invalid'),
      ('${ownerB}', '${orgB}', 'Owner B', 'ownerB@example.invalid'),
      ('${foreignStaff}', '${orgB}', 'Staff B', 'staffB@example.invalid');

    INSERT INTO public.messes(id, org_id, name) VALUES
      ('${siteA1}', '${orgA}', 'Location A1'),
      ('${siteA2}', '${orgA}', 'Location A2'),
      ('${siteB}', '${orgB}', 'Location B');

    INSERT INTO public.roles(id, org_id, is_system, name, permissions) VALUES
      ('${roleManager}', '${orgA}', false, 'manager', '{"all": true}'),
      ('${roleChef}', '${orgA}', false, 'chef', '{"orders:manage": true}'),
      ('${roleMember}', NULL, true, 'member', '{}');

    -- staffA1 has an active manager role at siteA1
    INSERT INTO public.user_mess_roles(user_id, mess_id, role_id, granted_by) VALUES
      ('${staffA1}', '${siteA1}', '${roleManager}', '${ownerA}');
  `);

  console.log('Testing Sole-Owner Profile Protection:');
  // 1. Attempting to delete owner's profile must fail with OWNER_PROFILE_PROTECTED
  rejects(`DELETE FROM public.profiles WHERE id='${ownerA}';`, 'OWNER_PROFILE_PROTECTED');

  // 2. Deleting a non-owner profile succeeds
  sql(`DELETE FROM public.profiles WHERE id='${staffA2}';`);
  check(`SELECT count(*) FROM public.profiles WHERE id='${staffA2}';`, '0', 'non-owner profile deleted cleanly');

  // Re-insert staffA2 for further tests
  sql(`INSERT INTO public.profiles(id, org_id, name, email) VALUES ('${staffA2}', '${orgA}', 'Staff A2', 'staffA2@example.invalid');`);

  console.log('\nTesting Ownership Transfer:');
  // 3. Non-owner cannot transfer ownership
  rejects(`SELECT public.transfer_business_ownership('${orgA}', '${staffA1}', '${staffA2}');`, 'OWNER_REQUIRED');

  // 4. Owner cannot transfer to self
  rejects(`SELECT public.transfer_business_ownership('${orgA}', '${ownerA}', '${ownerA}');`, 'TRANSFER_TO_SELF');

  // 5. Transfer to member in different org fails
  rejects(`SELECT public.transfer_business_ownership('${orgA}', '${ownerA}', '${foreignStaff}');`, 'MEMBER_NOT_FOUND');

  // 6. Transfer to member with no active operating role fails
  rejects(`SELECT public.transfer_business_ownership('${orgA}', '${ownerA}', '${staffA2}');`, 'TRANSFER_REQUIRES_ACTIVE_ROLE');

  // 7. Transfer to member with only subscriber/member role fails
  sql(`INSERT INTO public.user_mess_roles(user_id, mess_id, role_id, granted_by) VALUES ('${staffA2}', '${siteA1}', '${roleMember}', '${ownerA}');`);
  rejects(`SELECT public.transfer_business_ownership('${orgA}', '${ownerA}', '${staffA2}');`, 'TRANSFER_REQUIRES_ACTIVE_ROLE');
  sql(`DELETE FROM public.user_mess_roles WHERE user_id='${staffA2}';`);

  // 8. Successful transfer to staffA1 (has manager role at siteA1)
  check(
    `SELECT (public.transfer_business_ownership('${orgA}', '${ownerA}', '${staffA1}')->>'transferred')::BOOLEAN;`,
    't',
    'transfer_business_ownership succeeds'
  );

  // 9. Verify org owner_id is now staffA1
  check(`SELECT owner_id FROM public.organizations WHERE id='${orgA}';`, staffA1, 'owner_id updated to new owner');

  // 10. Verify audit event was logged
  check(
    `SELECT count(*) FROM public.team_role_events WHERE org_id='${orgA}' AND actor_id='${ownerA}' AND subject_id='${staffA1}';`,
    '1',
    'audit event recorded for transfer'
  );

  // 11. Former owner can now have their profile deleted (no longer sole-owner)
  // But new owner CANNOT have profile deleted
  rejects(`DELETE FROM public.profiles WHERE id='${staffA1}';`, 'OWNER_PROFILE_PROTECTED');

  // 12. Former owner calling transfer now fails with OWNER_REQUIRED
  rejects(`SELECT public.transfer_business_ownership('${orgA}', '${ownerA}', '${staffA2}');`, 'OWNER_REQUIRED');

  console.log('\nTesting Role Revocation:');
  // 13. Non-owner cannot revoke roles
  rejects(`SELECT public.revoke_team_role('${orgA}', '${ownerA}', '${staffA2}', '${siteA1}');`, 'OWNER_REQUIRED');

  // Give staffA2 a chef role at siteA1 and siteA2
  sql(`
    INSERT INTO public.user_mess_roles(user_id, mess_id, role_id, granted_by) VALUES
      ('${staffA2}', '${siteA1}', '${roleChef}', '${staffA1}'),
      ('${staffA2}', '${siteA2}', '${roleChef}', '${staffA1}');
  `);

  // 14. Cannot revoke roles from the current owner
  rejects(`SELECT public.revoke_team_role('${orgA}', '${staffA1}', '${staffA1}', '${siteA1}');`, 'OWNER_ROLE_PROTECTED');

  // 15. Revoke staffA2's role at siteA1 by current owner staffA1
  check(
    `SELECT (public.revoke_team_role('${orgA}', '${staffA1}', '${staffA2}', '${siteA1}')->>'revoked')::BOOLEAN;`,
    't',
    'revoke_team_role succeeds'
  );

  // 16. Verify siteA1 role is gone, but siteA2 role is intact
  check(
    `SELECT count(*) FROM public.user_mess_roles WHERE user_id='${staffA2}' AND mess_id='${siteA1}';`,
    '0',
    'siteA1 role removed'
  );
  check(
    `SELECT count(*) FROM public.user_mess_roles WHERE user_id='${staffA2}' AND mess_id='${siteA2}';`,
    '1',
    'siteA2 role retained'
  );

  // 17. Repeating revoke returns unchanged
  check(
    `SELECT (public.revoke_team_role('${orgA}', '${staffA1}', '${staffA2}', '${siteA1}')->>'unchanged')::BOOLEAN;`,
    't',
    'repeat revoke returns unchanged'
  );

  console.log('\nTesting Permission Hardening:');
  // 18. anon cannot call transfer or revoke
  rejects(
    `SET ROLE anon; SELECT public.transfer_business_ownership('${orgA}', '${staffA1}', '${staffA2}');`,
    'permission denied'
  );
  sql('RESET ROLE;');
  rejects(
    `SET ROLE anon; SELECT public.revoke_team_role('${orgA}', '${staffA1}', '${staffA2}', '${siteA1}');`,
    'permission denied'
  );
  sql('RESET ROLE;');

  // 19. authenticated cannot call transfer or revoke
  rejects(
    `SET ROLE authenticated; SELECT public.transfer_business_ownership('${orgA}', '${staffA1}', '${staffA2}');`,
    'permission denied'
  );
  sql('RESET ROLE;');
  rejects(
    `SET ROLE authenticated; SELECT public.revoke_team_role('${orgA}', '${staffA1}', '${staffA2}', '${siteA1}');`,
    'permission denied'
  );
  sql('RESET ROLE;');

  console.log(`\nOwnership transfer and revocation DB checks passed: ${checks} assertions.`);
} finally {
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-m', 'immediate', 'stop']);
  rmSync(directory, { recursive: true, force: true });
}
