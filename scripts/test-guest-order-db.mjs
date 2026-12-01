/** Disposable socket-only PostgreSQL privilege/RLS checks; no Supabase connection. Codex, 2026-10-08. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-guest-order-');
const cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55441', PGDATABASE: 'postgres',
    PGUSER: userInfo().username, PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };
function command(binary, args, input) {
    const result = spawnSync(path.join(binaries, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout.trim();
}
const sql = input => command('psql', ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'], input);
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-guest-order-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
function assertResult(input, expected, label) {
    if (sql(input) !== expected) throw Error(label);
    console.log(`PASS: ${label}`);
}
try {
    command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
    command('pg_ctl', ['-D', cluster, '-l', path.join(directory, 'postgres.log'), '-o', `-k ${socket} -p 55441 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`, '--wait', '--timeout=10', 'start']);
    sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
        CREATE TABLE public.restaurant_orders(id uuid PRIMARY KEY, status text, customer_phone text);
        CREATE TABLE public.kitchen_order_tickets(id uuid); CREATE TABLE public.table_sessions(id uuid); CREATE TABLE public.order_status_log(id uuid);
        CREATE PUBLICATION supabase_realtime;
        GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
        GRANT ALL ON public.restaurant_orders TO anon, authenticated, service_role;
        GRANT SELECT(customer_phone), UPDATE(status), INSERT(status), REFERENCES(id) ON public.restaurant_orders TO PUBLIC, anon;
        ALTER TABLE public.restaurant_orders ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "retained staff read" ON public.restaurant_orders FOR SELECT TO authenticated USING(true);
        CREATE POLICY "unexpected public read" ON public.restaurant_orders FOR SELECT TO PUBLIC USING(true);
        CREATE POLICY "unexpected anon write" ON public.restaurant_orders FOR ALL TO anon USING(true) WITH CHECK(true);
        INSERT INTO public.restaurant_orders VALUES('10000000-0000-4000-8000-000000000001','pending','TEST ONLY private');`);
    sql(readFileSync(new URL('../database/migrations/009_realtime_fix.sql', import.meta.url), 'utf8'));
    assertResult('SET ROLE anon; SELECT count(*) FROM public.restaurant_orders;', '1', 'historical 009 anonymous exposure reproduced');
    const proposal = readFileSync(new URL('../database/proposals/guest_order_access.sql', import.meta.url), 'utf8');
    sql(proposal); sql(proposal);
    assertResult(`SELECT count(*) FROM pg_policy WHERE polrelid='public.restaurant_orders'::regclass AND polname='anon_can_read_order_by_id';`, '0', 'unsafe installed policy removed; proposal repeat is safe');
    for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
        assertResult(`SELECT has_table_privilege('anon','public.restaurant_orders','${privilege}');`, 'f', `anon table ${privilege} revoked`);
    }
    for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) {
        assertResult(`SELECT has_any_column_privilege('anon','public.restaurant_orders','${privilege}');`, 'f', `anon column ${privilege} revoked including PUBLIC inheritance`);
    }
    assertResult(`SET ROLE anon; DO $$ BEGIN PERFORM status FROM public.restaurant_orders; RAISE EXCEPTION 'anonymous read unexpectedly passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$; SELECT 'denied';`, 'denied', 'actual anon SELECT denied');
    assertResult('SET ROLE authenticated; SELECT count(*) FROM public.restaurant_orders;', '1', 'explicit staff read and policy preserved');
    assertResult(`SET ROLE service_role; UPDATE public.restaurant_orders SET status='ready'; SELECT status FROM public.restaurant_orders;`, 'ready', 'service read/write preserved');
    assertResult(`SELECT count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime';`, '2', 'existing order/KOT publication preserved');
    sql('GRANT SELECT,INSERT,UPDATE,DELETE ON public.restaurant_orders TO anon;');
    assertResult('SET ROLE anon; SELECT count(*) FROM public.restaurant_orders;', '0', 'restrictive denial survives unexpected permissive policies and a later grant');
    assertResult(`SET ROLE anon; DO $$ BEGIN INSERT INTO public.restaurant_orders VALUES('20000000-0000-4000-8000-000000000002','pending',NULL); RAISE EXCEPTION 'anonymous insert unexpectedly passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$; SELECT 'denied';`, 'denied', 'restrictive policy rejects actual anonymous insertion');
    assertResult(`SET ROLE anon; UPDATE public.restaurant_orders SET status='cancelled'; DELETE FROM public.restaurant_orders; RESET ROLE; SELECT count(*)||'|'||min(status) FROM public.restaurant_orders;`, '1|ready', 'anonymous update/delete affect no rows and retained data survives');
    console.log('Guest-order DB proposal checks passed. Remote installation, PostgREST, RPC and realtime acceptance NOT RUN.');
} finally { cleanup(); }
