/** Isolated core-table privileges/publication checks using historical restaurant policies; no Supabase connection. Codex, 2026-10-08. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-restaurant-core-');
const cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55445', PGDATABASE: 'postgres',
    PGUSER: userInfo().username, PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };
function command(binary, args, input) {
    const result = spawnSync(path.join(binaries, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout.trim();
}
const sql = input => command('psql', ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'], input);
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-restaurant-core-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
let assertions = 0;
function assertResult(input, expected, label) {
    if (sql(input) !== expected) throw Error(label);
    assertions++; console.log(`PASS: ${label}`);
}
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const tables = ['restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log'];
const actor = "SET request.jwt.claim.sub='30000000-0000-4000-8000-000000000001';";
/** An incompatible privilege/publication configuration must roll back the entire proposal. */
function refuses(proposal, code) {
    let diagnostic = 'Proposal unexpectedly succeeded';
    let denied = false; try { sql(proposal); } catch (error) { diagnostic = error.message; denied = diagnostic.includes(code); }
    if (!denied) throw Error(`Expected ${code}: ${diagnostic}`);
    assertions++; console.log(`PASS: ${code} refuses deployment`);
}
try {
    command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
    command('pg_ctl', ['-D', cluster, '-l', path.join(directory, 'postgres.log'), '-o', `-k ${socket} -p 55445 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`, '--wait', '--timeout=10', 'start']);
    sql(source('../apps/api/src/tests/restaurantCoreAccess.schema.sql'));
    sql(source('../database/migrations/008_restaurant_rls.sql')); sql(source('../database/migrations/009_realtime_fix.sql'));
    assertResult(`SET ROLE authenticated; ${actor} SELECT count(*) FROM public.restaurant_orders;`, '2', 'historical ID-only membership reads include a malformed foreign grant');
    assertResult(`SET ROLE authenticated; ${actor} UPDATE public.restaurant_orders SET status='paid' WHERE id='40000000-0000-4000-8000-000000000001'; SELECT status FROM public.restaurant_orders WHERE id='40000000-0000-4000-8000-000000000001';`, 'paid', 'historical direct browser order-state write bypass reproduced');
    assertResult(`SET ROLE anon; SELECT count(*) FROM public.restaurant_orders;`, '3', 'historical raw anonymous order read reproduced');
    const proposal = source('../database/proposals/restaurant_core_server_access.sql');
    sql('CREATE FUNCTION public.create_qr_order() RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT jsonb_build_object(\'fixture\',true) $$;');
    refuses(proposal,'CORE_RPC_PRIVILEGE_REVIEW_REQUIRED');
    sql('REVOKE ALL ON FUNCTION public.create_qr_order() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.create_qr_order() TO service_role;');
    sql('CREATE ROLE fixture_extra; GRANT SELECT ON public.restaurant_orders TO fixture_extra; GRANT fixture_extra TO authenticated;');
    refuses(proposal,'CORE_CLIENT_PRIVILEGE_REVIEW_REQUIRED');
    assertResult(`SELECT has_table_privilege('authenticated','public.restaurant_orders','UPDATE');`, 't', 'inherited grant failure rolls back prior revocations');
    assertResult(`SELECT count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime';`, '6', 'inherited grant failure preserves publication');
    sql('REVOKE fixture_extra FROM authenticated; REVOKE SELECT ON public.restaurant_orders FROM fixture_extra;');
    // Service-only column access through PUBLIC cannot be silently lost.
    sql('REVOKE SELECT ON public.restaurant_orders FROM service_role;');
    refuses(proposal,'CORE_SERVICE_PRIVILEGE_REVIEW_REQUIRED');
    assertResult(`SELECT has_column_privilege('service_role','public.restaurant_orders','customer_phone','SELECT');`, 't', 'service column privilege refusal rolls back its PUBLIC grant');
    sql('GRANT SELECT ON public.restaurant_orders TO service_role;');
    sql(proposal); sql(proposal);
    for (const table of tables) for (const role of ['anon','authenticated']) {
        assertResult(`SELECT NOT bool_or(has_table_privilege('${role}','public.${table}',p)) FROM pg_class c CROSS JOIN LATERAL aclexplode(acldefault('r',c.relowner)) AS acl(priv_grantor,priv_grantee,p,priv_grantable) WHERE c.oid='public.${table}'::regclass;`, 't', `${role} has no table privileges: ${table}`);
        assertResult(`SELECT NOT bool_or(has_any_column_privilege('${role}','public.${table}',p)) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) p;`, 't', `${role} has no column privileges: ${table}`);
        assertResult(`SET ROLE ${role}; ${actor} DO $$ DECLARE statement TEXT; BEGIN FOREACH statement IN ARRAY ARRAY[
            'SELECT id FROM public.${table}', 'INSERT INTO public.${table} DEFAULT VALUES',
            'UPDATE public.${table} SET id=id', 'DELETE FROM public.${table}', 'TRUNCATE public.${table}'
        ] LOOP BEGIN EXECUTE statement; RAISE EXCEPTION 'browser operation unexpectedly allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END LOOP; END $$; SELECT 'denied';`, 'denied', `${role} actual read/insert/update/delete/truncate denied: ${table}`);
    }
    assertResult(`SELECT count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime';`, '1', 'core tables leave raw realtime publication; unrelated event table retained');
    assertResult(`SELECT tablename FROM pg_publication_tables WHERE pubname='supabase_realtime';`, 'fixture_unrelated_events', 'unrelated publication membership preserved exactly');
    assertResult(`SET ROLE service_role; SELECT count(*) FROM public.restaurant_orders;`, '3', 'all retained tenant/location orders remain available to service');
    for (const table of tables) assertResult(`SET ROLE service_role; UPDATE public.${table} SET id=id; SELECT count(*)>0 FROM public.${table};`, 't', `service read/write retained: ${table}`);
    // A later accidental grant/permissive policy must not defeat the restrictive row denial.
    sql(`GRANT SELECT,INSERT,UPDATE,DELETE ON public.restaurant_orders TO anon,authenticated; CREATE POLICY "fixture permissive" ON public.restaurant_orders FOR ALL TO PUBLIC USING(true) WITH CHECK(true);`);
    for (const role of ['anon','authenticated']) assertResult(`SET ROLE ${role}; ${actor} SELECT count(*) FROM public.restaurant_orders; UPDATE public.restaurant_orders SET status='cancelled'; DELETE FROM public.restaurant_orders;`, '0', `${role} restrictive policy survives later grant/permissive policy`);
    assertResult(`SELECT count(*)||'|'||count(*) FILTER(WHERE status='paid') FROM public.restaurant_orders;`, '3|1', 'later browser writes affect no retained rows');
    sql(proposal);
    sql('DROP PUBLICATION supabase_realtime; CREATE PUBLICATION supabase_realtime FOR ALL TABLES;');
    refuses(proposal,'CORE_PUBLICATION_REVIEW_REQUIRED');
    sql('DROP PUBLICATION supabase_realtime; CREATE PUBLICATION supabase_realtime FOR TABLES IN SCHEMA public;');
    refuses(proposal,'CORE_PUBLICATION_REVIEW_REQUIRED');
    sql('DROP PUBLICATION supabase_realtime;'); sql(proposal);
    assertResult(`SELECT count(*) FROM public.restaurant_orders;`, '3', 'absent realtime publication is supported without rewriting data');
    sql('ALTER ROLE authenticated BYPASSRLS;'); refuses(proposal,'CORE_ROLE_REVIEW_REQUIRED'); sql('ALTER ROLE authenticated NOBYPASSRLS;');
    sql('ALTER TABLE public.order_status_log RENAME TO fixture_old_audit;'); refuses(proposal,'CORE_TABLE_REVIEW_REQUIRED'); sql('ALTER TABLE public.fixture_old_audit RENAME TO order_status_log;');
    console.log(`Core table proposal passed ${assertions} assertions. Remote ACL/publication deployment and existing channel acceptance NOT RUN.`);
} finally { cleanup(); }
