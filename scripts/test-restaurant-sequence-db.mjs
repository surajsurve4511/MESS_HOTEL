/** QR sequence-width regressions in disposable PostgreSQL. Codex, 2026-10-12. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-sequence-width-');
const cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55451', PGDATABASE: 'postgres',
    PGUSER: userInfo().username, PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };
/** Execute only the isolated cluster's fixed binaries and scrubbed connection environment. */
function command(binary, args, input) {
    const result = spawnSync(path.join(binaries, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout.trim();
}
const sql = input => command('psql', ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'], input);
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
let checks = 0;
function equal(actual, expected, label) {
    if (actual !== expected) throw Error(`${label}: expected ${expected}, received ${actual}`);
    checks += 1; console.log(`PASS: ${label}`);
}
function rejects(input, expected, label) {
    let message = ''; try { sql(input); } catch (error) { message = error.message; }
    equal(message.includes(expected), true, label);
}
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-sequence-width-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
const site = '10000000-0000-4000-8000-000000000001', table = '20000000-0000-4000-8000-000000000001';
const dish = '30000000-0000-4000-8000-000000000001', actor = '50000000-0000-4000-8000-000000000001';
const session = '60000000-0000-4000-8000-000000000001';
const items = `'[{"dishId":"${dish}","quantity":1}]'::jsonb`;
const qr = key => `SELECT public.create_qr_order('${site}','${table}',${items},'TEST ONLY',NULL,'${key}')`;
try {
    command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
    command('pg_ctl', ['-D', cluster, '-l', path.join(directory, 'postgres.log'), '-o', `-k ${socket} -p 55451 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`, '--wait', '--timeout=10', 'start']);
    sql(source('../apps/api/src/tests/legacyRestaurantRpc.schema.sql'));
    sql(source('../database/migrations/003a_schema_changes.sql'));
    sql(source('../apps/api/src/tests/staffAcceptance.schema.sql'));
    sql(source('../database/proposals/restaurant_business_integrity.sql'));
    sql('ALTER TABLE public.restaurant_orders ADD CONSTRAINT fixture_unique_order_number UNIQUE(order_number);');
    // Prove the installed body collides with an earlier number at the boundary.
    sql("SELECT setval('public.restaurant_order_seq',1000,false);");
    const retained = sql(`${qr('retained-1000')}->>'order_number';`);
    sql("SELECT setval('public.restaurant_order_seq',10000,false);");
    rejects(qr('old-width-collision') + ';', 'duplicate key value violates unique constraint', 'baseline truncation reproduces a duplicate order number');
    const before = sql("SELECT last_value||'|'||(SELECT count(*) FROM public.restaurant_orders) FROM public.restaurant_order_seq;");
    const proposal = source('../database/proposals/restaurant_sequence_width.sql'); sql(proposal); sql(proposal);
    equal(sql("SELECT last_value||'|'||(SELECT count(*) FROM public.restaurant_orders) FROM public.restaurant_order_seq;"), before, 'forward proposal and retry preserve existing rows and sequence position');
    equal(sql("SELECT order_number FROM public.restaurant_orders WHERE idempotency_key='retained-1000';"), retained, 'existing receipt number remains unchanged');
    sql("SELECT setval('public.restaurant_order_seq',9999,false);");
    const numbers = [9999, 10000, 10001].map(value => sql(`${qr('width-' + value)}->>'order_number';`));
    for (let i = 0; i < numbers.length; i += 1) equal(numbers[i].split('-').at(-1), String(9999 + i), `order sequence ${9999 + i} retains every digit`);
    equal(new Set(numbers).size, 3, '9999, 10000 and 10001 remain distinct');
    sql("SELECT setval('public.restaurant_order_seq',99999,false);");
    equal(sql(`${qr('width-99999')}->>'order_number';`).split('-').at(-1), '99999', 'five-digit boundary remains intact');
    equal(sql(`${qr('width-100000')}->>'order_number';`).split('-').at(-1), '100000', 'six-digit boundary remains intact');
    sql("SELECT setval('public.restaurant_order_seq',2147483648,false);");
    equal(sql(`${qr('width-bigint')}->>'order_number';`).split('-').at(-1), '2147483648', 'order sequence does not overflow a 32-bit local variable');
    sql("SELECT setval('public.restaurant_order_seq',1,false);");
    equal(sql(`${qr('width-0001')}->>'order_number';`).split('-').at(-1), '0001', 'small order numbers retain four-digit padding');
    const sessionCall = `SELECT public.create_session_qr_order('${session}',${items},'TEST ONLY',NULL,'session-width',true)`;
    sql("SELECT setval('public.restaurant_order_seq',10002,false);");
    equal(sql(`${sessionCall}->>'order_number';`).split('-').at(-1), '10002', 'session-owned acceptance uses the corrected QR formatter');
    equal(sql(`${sessionCall}->>'deduplicated';`), 'true', 'session replay returns its original order');
    equal(sql('SELECT last_value FROM public.restaurant_order_seq;'), '10002', 'replay does not consume another sequence number');
    sql("SELECT setval('public.restaurant_kot_seq',10000,false);UPDATE public.restaurant_orders SET status='confirmed' WHERE idempotency_key='session-width';");
    const accepted = sql("SELECT id FROM public.restaurant_orders WHERE idempotency_key='session-width';");
    equal(sql(`SELECT public.restaurant_add_items('${accepted}','${site}','${actor}',${items})->>'kot_number';`), '10000', 'numeric KOT sequence already retains its fifth digit');
    for (const role of ['anon', 'authenticated']) equal(sql(`SELECT has_function_privilege('${role}','public.create_qr_order(uuid,uuid,jsonb,text,text,text)','EXECUTE');`), 'f', `${role} remains denied direct QR mutation`);
    equal(sql("SELECT has_function_privilege('service_role','public.create_qr_order(uuid,uuid,jsonb,text,text,text)','EXECUTE');"), 't', 'server execution remains enabled');
    equal(sql("SELECT prosecdef AND proconfig @> ARRAY['search_path=pg_catalog'] FROM pg_proc WHERE oid='public.create_qr_order(uuid,uuid,jsonb,text,text,text)'::regprocedure;"), 't', 'replacement retains definer search-path confinement');
    console.log(`Restaurant sequence focused native checks passed: ${checks} assertions; proposal remains uninstalled.`);
} finally { cleanup(); }
