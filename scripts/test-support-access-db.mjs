/** Isolated PostgreSQL support access, bounded grants, and audit tests. Antigravity, 2026-11-23.
 * IMP-03 / ADM-04 / ADM-05 / ACC-29.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-support-'), cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55463',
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
const orgA = id(1), ownerA = id(2);
const orgB = id(3), ownerB = id(4);
const adminUser = id(5), normalStaff = id(6), otherAdmin = id(7);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55463 -h ''`, 'start']);

  // Base schema
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.organizations(id UUID PRIMARY KEY, name TEXT NOT NULL, owner_id UUID, updated_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE public.profiles(id UUID PRIMARY KEY, org_id UUID REFERENCES public.organizations(id), name TEXT, email TEXT, is_super_admin BOOLEAN DEFAULT false);
  `);

  // Load migration 046
  sql(migration('046_support_access_and_audit.sql'));

  // Seed baseline data
  sql(`
    INSERT INTO public.organizations(id, name, owner_id) VALUES
      ('${orgA}', 'Business A', '${ownerA}'),
      ('${orgB}', 'Business B', '${ownerB}');

    INSERT INTO public.profiles(id, org_id, name, email, is_super_admin) VALUES
      ('${ownerA}', '${orgA}', 'Owner A', 'ownerA@example.invalid', false),
      ('${ownerB}', '${orgB}', 'Owner B', 'ownerB@example.invalid', false),
      ('${adminUser}', '${orgA}', 'Platform Admin 1', 'admin1@hospitalityos.invalid', true),
      ('${otherAdmin}', '${orgA}', 'Platform Admin 2', 'admin2@hospitalityos.invalid', true),
      ('${normalStaff}', '${orgA}', 'Staff Member', 'staff@example.invalid', false);
  `);

  console.log('Testing Support Grant Creation:');
  // 1. Non-admin cannot create support grant
  rejects(
    `SELECT public.create_support_grant('${normalStaff}', '${orgB}', 'TICK-1', 'Need to investigate', ARRAY['read:orders'], 60);`,
    'PLATFORM_ADMIN_REQUIRED'
  );

  // 2. Non-existent org fails
  rejects(
    `SELECT public.create_support_grant('${adminUser}', '${id(99)}', 'TICK-1', 'Need to investigate', ARRAY['read:orders'], 60);`,
    'ORGANIZATION_NOT_FOUND'
  );

  // 3. Short ticket fails (< 3 chars)
  rejects(
    `SELECT public.create_support_grant('${adminUser}', '${orgB}', 'NO', 'Need to investigate issue', ARRAY['read:orders'], 60);`,
    'SUPPORT_TICKET_INVALID'
  );

  // 4. Short purpose fails (< 10 chars)
  rejects(
    `SELECT public.create_support_grant('${adminUser}', '${orgB}', 'TICK-123', 'short', ARRAY['read:orders'], 60);`,
    'SUPPORT_PURPOSE_INVALID'
  );

  // 5. Invalid duration fails (< 5 or > 240)
  rejects(
    `SELECT public.create_support_grant('${adminUser}', '${orgB}', 'TICK-123', 'Need to investigate issue', ARRAY['read:orders'], 4);`,
    'SUPPORT_DURATION_INVALID'
  );
  rejects(
    `SELECT public.create_support_grant('${adminUser}', '${orgB}', 'TICK-123', 'Need to investigate issue', ARRAY['read:orders'], 300);`,
    'SUPPORT_DURATION_INVALID'
  );

  // 6. Valid support grant creation succeeds with default-deny for exports & financial
  const grantResult = JSON.parse(sql(`
    SELECT public.create_support_grant(
      '${adminUser}', '${orgB}', 'TICK-4567', 'Investigate room-service order mismatch',
      ARRAY['read:orders', 'read:rooms'], 60, false, false
    )::TEXT;
  `));
  const grantId = grantResult.grantId;
  check(`SELECT count(*) FROM public.support_access_grants WHERE id='${grantId}';`, '1', 'support grant inserted');
  check(`SELECT can_export::TEXT FROM public.support_access_grants WHERE id='${grantId}';`, 'false', 'default-deny export stored');
  check(`SELECT can_mutate_financial::TEXT FROM public.support_access_grants WHERE id='${grantId}';`, 'false', 'default-deny financial stored');

  console.log('\nTesting Support Access Verification & Default Denials:');
  // 7. Actor mismatch: other admin tries to use grant
  check(
    `SELECT (public.verify_support_access('${grantId}', '${otherAdmin}', '${orgB}', 'read:orders', '/api/orders', false, false)->>'code')::TEXT;`,
    'SUPPORT_ACTOR_MISMATCH',
    'actor mismatch returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'denied_actor_mismatch', 'actor mismatch audited');

  // 8. Tenant mismatch: trying to access orgA with grant created for orgB
  check(
    `SELECT (public.verify_support_access('${grantId}', '${adminUser}', '${orgA}', 'read:orders', '/api/orders', false, false)->>'code')::TEXT;`,
    'SUPPORT_TENANT_MISMATCH',
    'tenant mismatch returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'denied_tenant_mismatch', 'tenant mismatch audited');

  // 9. Unauthorized action: action not in allowed_actions
  check(
    `SELECT (public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'delete:orders', '/api/orders', false, false)->>'code')::TEXT;`,
    'SUPPORT_ACTION_UNAUTHORIZED',
    'unauthorized action returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'denied_unauthorized_action', 'unauthorized action audited');

  // 10. Export denied when can_export is false
  check(
    `SELECT (public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders/export', true, false)->>'code')::TEXT;`,
    'SUPPORT_EXPORT_DENIED',
    'export denial returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'denied_export', 'export denial audited');

  // 11. Financial mutation denied when can_mutate_financial is false
  check(
    `SELECT (public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders/refund', false, true)->>'code')::TEXT;`,
    'SUPPORT_FINANCIAL_DENIED',
    'financial mutation denial returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'denied_financial', 'financial denial audited');

  // 12. Valid authorized read succeeds and records granted audit
  check(
    `SELECT (public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders', false, false)->>'authorized')::BOOLEAN;`,
    't',
    'support access verified'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'granted', 'authorized action audited');

  console.log('\nTesting Revocation & Expiration:');
  // 13. Unauthorized user cannot revoke
  rejects(
    `SELECT public.revoke_support_grant('${normalStaff}', '${grantId}');`,
    'REVOKE_DENIED'
  );

  // 14. Target org owner can revoke support grant
  check(
    `SELECT (public.revoke_support_grant('${ownerB}', '${grantId}')->>'revoked')::BOOLEAN;`,
    't',
    'tenant owner can revoke support grant'
  );

  // 15. After revocation, verify_support_access is denied
  check(
    `SELECT (public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders', false, false)->>'code')::TEXT;`,
    'SUPPORT_GRANT_REVOKED',
    'revocation returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId}' ORDER BY created_at DESC LIMIT 1;`, 'denied_revoked', 'revoked denial audited');

  // 16. Expiration check: create a fresh grant and artificially expire it
  const grantResult2 = JSON.parse(sql(`
    SELECT public.create_support_grant(
      '${adminUser}', '${orgB}', 'TICK-9999', 'Temporary troubleshooting session',
      ARRAY['read:orders'], 10, false, false
    )::TEXT;
  `));
  const grantId2 = grantResult2.grantId;
  sql(`UPDATE public.support_access_grants SET expires_at=now() - interval '1 second' WHERE id='${grantId2}';`);

  check(
    `SELECT (public.verify_support_access('${grantId2}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders', false, false)->>'code')::TEXT;`,
    'SUPPORT_GRANT_EXPIRED',
    'expiration returns code'
  );
  check(`SELECT outcome FROM public.support_access_audit WHERE grant_id='${grantId2}' ORDER BY created_at DESC LIMIT 1;`, 'denied_expired', 'expired denial audited');

  console.log('\nTesting Permission Hardening (RLS & Grant Denial):');
  // 17. anon cannot call RPCs
  rejects(
    `SET ROLE anon; SELECT public.create_support_grant('${adminUser}', '${orgB}', 'TICK-1234', 'Testing', ARRAY['read:orders'], 60);`,
    'permission denied'
  );
  sql('RESET ROLE;');
  rejects(
    `SET ROLE anon; SELECT public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders', false, false);`,
    'permission denied'
  );
  sql('RESET ROLE;');

  // 18. authenticated cannot call RPCs directly
  rejects(
    `SET ROLE authenticated; SELECT public.create_support_grant('${adminUser}', '${orgB}', 'TICK-1234', 'Testing', ARRAY['read:orders'], 60);`,
    'permission denied'
  );
  sql('RESET ROLE;');
  rejects(
    `SET ROLE authenticated; SELECT public.verify_support_access('${grantId}', '${adminUser}', '${orgB}', 'read:orders', '/api/orders', false, false);`,
    'permission denied'
  );
  sql('RESET ROLE;');

  // 19. Direct table access denied for anon & authenticated
  rejects(`SET ROLE anon; SELECT * FROM public.support_access_grants;`, 'permission denied');
  sql('RESET ROLE;');
  rejects(`SET ROLE authenticated; SELECT * FROM public.support_access_grants;`, 'permission denied');
  sql('RESET ROLE;');
  rejects(`SET ROLE anon; SELECT * FROM public.support_access_audit;`, 'permission denied');
  sql('RESET ROLE;');
  rejects(`SET ROLE authenticated; SELECT * FROM public.support_access_audit;`, 'permission denied');
  sql('RESET ROLE;');

  console.log(`\nSupport access and audit DB checks passed: ${checks} assertions.`);
} finally {
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-m', 'immediate', 'stop']);
  rmSync(directory, { recursive: true, force: true });
}
