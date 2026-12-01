/** Disposable PostgreSQL legacy RPC privilege and sequence checks; no Supabase connection. Codex, 2026-10-08. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-legacy-rpc-');
const cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55443', PGDATABASE: 'postgres',
    PGUSER: userInfo().username, PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };
function command(binary, args, input) {
    const result = spawnSync(path.join(binaries, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout.trim();
}
const sql = input => command('psql', ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'], input);
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-legacy-rpc-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
function assertResult(input, expected, label) {
    if (sql(input) !== expected) throw Error(label);
    console.log(`PASS: ${label}`);
}
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const createSignature = 'public.create_qr_order(uuid,uuid,jsonb,text,text,text)';
const orderArgs = `'10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','[{"dishId":"30000000-0000-4000-8000-000000000001","quantity":1}]'::jsonb`;
const functions = [
    [createSignature, `public.create_qr_order(${orderArgs},'TEST ONLY',NULL,NULL)`],
    ['public.nextval_text(text)', "public.nextval_text('restaurant_order_seq')"],
    ['public.reset_daily_sequences()', 'public.reset_daily_sequences()'],
];
/** Preflight rejection must happen inside the proposal transaction, before any alterations. */
function assertReviewRequired(proposal) {
    let rejected = false;
    try { sql(proposal); } catch (error) { rejected = error.message.includes('LEGACY_RPC_SIGNATURE_REVIEW_REQUIRED'); }
    if (!rejected) throw Error('Unexpected signature did not fail closed');
    console.log('PASS: unexpected signature inventory rejects proposal atomically');
}
try {
    command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
    command('pg_ctl', ['-D', cluster, '-l', path.join(directory, 'postgres.log'), '-o', `-k ${socket} -p 55443 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`, '--wait', '--timeout=10', 'start']);
    sql(source('../apps/api/src/tests/legacyRestaurantRpc.schema.sql'));
    for (const migration of ['003a_schema_changes', '003b_functions', '004b_rpc_defer_kot']) sql(source(`../database/migrations/${migration}.sql`));
    assertResult(`SET ROLE anon; SELECT public.create_qr_order(${orderArgs},'TEST ONLY',NULL,'TEST ONLY exposed')->>'status';`, 'pending', 'historical anonymous DEFINER order creation bypass reproduced');
    assertResult(`SET ROLE authenticated; SELECT (public.create_qr_order('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000002','[]',NULL,NULL,'TEST ONLY exposed')->>'deduplicated')::boolean;`, 't', 'historical global replay before table validation reproduced');
    assertResult("SET ROLE anon; SELECT public.nextval_text('public.private_financial_seq');", '700', 'historical arbitrary privileged sequence advance reproduced');
    // Default PUBLIC execution and explicit client grants must both disappear.
    for (const [signature] of functions) sql(`GRANT EXECUTE ON FUNCTION ${signature} TO anon, authenticated;`);
    const proposal = source('../database/proposals/legacy_restaurant_rpc_access.sql');
    sql('CREATE ROLE fixture_extra_executor; GRANT fixture_extra_executor TO anon; GRANT EXECUTE ON FUNCTION public.nextval_text(text) TO fixture_extra_executor;');
    let inheritedRejected = false;
    try { sql(proposal); } catch (error) { inheritedRejected = error.message.includes('LEGACY_RPC_CLIENT_PRIVILEGE_REVIEW_REQUIRED'); }
    if (!inheritedRejected) throw Error('Inherited execution unexpectedly permitted deployment');
    console.log('PASS: inherited browser execution refuses deployment');
    assertResult("SELECT proconfig IS NULL FROM pg_catalog.pg_proc WHERE oid='public.nextval_text(text)'::regprocedure;", 't', 'inherited-role rejection rolls back function replacement');
    sql('REVOKE fixture_extra_executor FROM anon; REVOKE EXECUTE ON FUNCTION public.nextval_text(text) FROM fixture_extra_executor;');
    sql(proposal); sql(proposal);
    for (const role of ['anon', 'authenticated']) for (const [signature, call] of functions) {
        assertResult(`SELECT has_function_privilege('${role}','${signature}','EXECUTE');`, 'f', `${role} execution revoked: ${signature}`);
        assertResult(`SET ROLE ${role}; DO $$ BEGIN PERFORM ${call}; RAISE EXCEPTION 'client unexpectedly executed RPC'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$; SELECT 'denied';`, 'denied', `${role} actual call denied: ${signature}`);
    }
    for (const [signature] of functions) assertResult(`SELECT has_function_privilege('service_role','${signature}','EXECUTE');`, 't', `service execution retained: ${signature}`);
    assertResult(`SELECT count(*) FROM public.restaurant_orders;`, '1', 'proposal/repetition does not create or rewrite retained orders');
    assertResult(`SELECT count(*) FROM pg_catalog.pg_proc WHERE oid IN ('${createSignature}'::regprocedure,'public.nextval_text(text)'::regprocedure,'public.reset_daily_sequences()'::regprocedure) AND proconfig @> ARRAY['search_path=pg_catalog'];`, '3', 'all targeted DEFINER search paths are fixed');
    assertResult(`SET ROLE service_role; SET search_path=pg_temp,public; SELECT public.create_qr_order(${orderArgs},'TEST ONLY service',NULL,'TEST ONLY allowed')->>'status';`, 'pending', 'legitimate service order creation survives hostile caller search path');
    assertResult(`SELECT (count(*)=2 AND min(subtotal)=100 AND max(total_amount)=105 AND bool_and(status='pending'))::int FROM public.restaurant_orders;`, '1', 'existing pending flow and server price/tax behavior are preserved');
    for (const sequence of ['restaurant_order_seq','public.restaurant_order_seq','restaurant_kot_seq','public.restaurant_kot_seq']) {
        assertResult(`SET ROLE service_role; SELECT public.nextval_text('${sequence}') > 0;`, 't', `approved sequence path retained: ${sequence}`);
    }
    assertResult(`SET ROLE service_role; CREATE TEMP SEQUENCE restaurant_order_seq START 900; SET search_path=pg_temp,public; SELECT public.nextval_text('restaurant_order_seq'); SELECT last_value||'|'||is_called FROM pg_temp.restaurant_order_seq;`, '5\n900|false', 'temporary sequence cannot shadow fixed public numbering');
    for (const sequence of ["'private_financial_seq'", "'public.private_financial_seq'", "'pg_temp.restaurant_order_seq'", "'unknown'", "''", 'NULL', "'restaurant_order_seq; SELECT 1'"]) {
        assertResult(`SET ROLE service_role; DO $$ BEGIN PERFORM public.nextval_text(${sequence}); RAISE EXCEPTION 'arbitrary sequence unexpectedly allowed'; EXCEPTION WHEN invalid_parameter_value THEN IF SQLERRM <> 'SEQUENCE_NOT_ALLOWED' THEN RAISE; END IF; END $$; SELECT 'denied';`, 'denied', `unapproved sequence rejected: ${sequence}`);
    }
    assertResult('SELECT last_value FROM public.private_financial_seq;', '700', 'private numbering unchanged by rejected calls');
    // A future overload is not automatically secured by altering one historical signature.
    sql('CREATE FUNCTION public.nextval_text(integer) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;'); assertReviewRequired(proposal);
    sql('DROP FUNCTION public.nextval_text(integer);');
    sql('ALTER FUNCTION public.nextval_text(text) RENAME TO fixture_old_nextval; CREATE FUNCTION public.nextval_text(integer) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;'); assertReviewRequired(proposal);
    sql('DROP FUNCTION public.nextval_text(integer); ALTER FUNCTION public.fixture_old_nextval(text) RENAME TO nextval_text;');
    assertResult(`SELECT count(*) FROM public.restaurant_orders;`, '2', 'negative signature rehearsals preserve previously committed fixture orders');
    console.log('Legacy RPC proposal checks passed. Remote installation, HTTP RPC, full actor/state and realtime acceptance NOT RUN.');
} finally { cleanup(); }
