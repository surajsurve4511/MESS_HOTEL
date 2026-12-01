/** Disposable PostgreSQL legacy RPC privilege and sequence checks; no Supabase connection. Codex, 2026-10-08. */
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-business-integrity-');
const cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55447', PGDATABASE: 'postgres',
    PGUSER: userInfo().username, PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };
function command(binary, args, input) {
    const result = spawnSync(path.join(binaries, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout.trim();
}
const sql = input => command('psql', ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'], input);
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-business-integrity-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
function assertResult(input, expected, label) {
    if (sql(input) !== expected) throw Error(label);
    console.log(`PASS: ${label}`);
}
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const psqlArgs = ['-X','--no-password','--quiet','--tuples-only','--no-align','--set=ON_ERROR_STOP=1'];
function concurrentSql(input) {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(binaries, 'psql'), psqlArgs, { env: environment });
        let output = ''; let error = '';
        child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { error += chunk; });
        child.once('error', reject); child.once('exit', code => code === 0 ? resolve(output.trim()) : reject(new Error(error || 'Concurrent SQL failed')));
        child.stdin.end(input);
    });
}

/** Hold a real write transaction until the competing SQL session has been started. */
function holdTransaction(input) {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(binaries, 'psql'), psqlArgs, { env: environment });
        let output = ''; let diagnostic = ''; let ready = false;
        const timeout = setTimeout(() => child.stdin.end('ROLLBACK;'), 10000);
        const finished = new Promise((done, failed) => {
            child.once('error', failed);
            child.once('exit', code => { clearTimeout(timeout); code === 0 ? done(output) : failed(new Error(diagnostic || 'Held transaction failed')); });
        });
        finished.catch(reject);
        child.stderr.on('data', chunk => { diagnostic += chunk; });
        child.stdout.on('data', chunk => {
            output += chunk;
            if (!ready && output.includes('LOCK_HELD')) { ready = true; resolve({ release: () => child.stdin.end('COMMIT;'), finished }); }
        });
        child.stdin.write(`BEGIN;${input}SELECT 'LOCK_HELD';\n`);
    });
}


const site='10000000-0000-4000-8000-000000000001',table='20000000-0000-4000-8000-000000000001',dish='30000000-0000-4000-8000-000000000001',org='40000000-0000-4000-8000-000000000001',actor='50000000-0000-4000-8000-000000000001',session='60000000-0000-4000-8000-000000000001';
const items=`'[{"dishId":"${dish}","quantity":1}]'::jsonb`;
function rejected(input,message,label){let ok=false;try{sql(input);}catch(e){ok=e.message.includes(message);}if(!ok)throw Error(label);console.log('PASS: '+label);}
try {
 command('initdb',['-D',cluster,'--auth=trust','--no-locale','--encoding=UTF8']);
 command('pg_ctl',['-D',cluster,'-l',path.join(directory,'postgres.log'),'-o',`-k ${socket} -p 55447 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`,'--wait','--timeout=10','start']);
 sql(source('../apps/api/src/tests/legacyRestaurantRpc.schema.sql'));
 sql(source('../database/migrations/003a_schema_changes.sql'));
 sql(`CREATE TABLE public.organizations(id UUID PRIMARY KEY,owner_id UUID);
 CREATE TABLE public.messes(id UUID PRIMARY KEY,org_id UUID);
 CREATE TABLE public.profiles(id UUID PRIMARY KEY,org_id UUID);
 CREATE TABLE public.roles(id UUID PRIMARY KEY,org_id UUID,is_system BOOLEAN,name TEXT,permissions JSONB);
 CREATE TABLE public.user_mess_roles(user_id UUID,mess_id UUID,role_id UUID);
 CREATE TABLE public.dish_variants(id UUID DEFAULT gen_random_uuid(),dish_id UUID,name TEXT,price NUMERIC);
 CREATE TABLE public.modifier_groups(id UUID PRIMARY KEY,org_id UUID,min_select INTEGER,max_select INTEGER,is_required BOOLEAN,selection_type TEXT);
 CREATE TABLE public.modifier_options(id UUID PRIMARY KEY,group_id UUID,name TEXT,price_add NUMERIC);
 CREATE TABLE public.dish_modifier_groups(dish_id UUID,group_id UUID);
 CREATE TABLE public.table_sessions(id UUID PRIMARY KEY,table_id UUID,mess_id UUID,is_active BOOLEAN,closed_at TIMESTAMPTZ,expires_at TIMESTAMPTZ,order_count INTEGER DEFAULT 0,max_orders INTEGER DEFAULT 20);
 CREATE TABLE public.kitchen_order_tickets(id UUID DEFAULT gen_random_uuid(),mess_id UUID,order_id UUID,kot_number INTEGER,station TEXT,status TEXT,items JSONB,acknowledged_at TIMESTAMPTZ,ready_at TIMESTAMPTZ);
 ALTER TABLE public.dishes ADD COLUMN org_id UUID;
 ALTER TABLE public.restaurant_orders ADD COLUMN payment_method TEXT,ADD COLUMN payment_splits JSONB,ADD COLUMN tip_amount NUMERIC,ADD COLUMN paid_at TIMESTAMPTZ;
 ALTER TABLE public.restaurant_order_items ADD COLUMN kot_number INTEGER,ADD COLUMN sent_to_kitchen_at TIMESTAMPTZ,ADD COLUMN ready_at TIMESTAMPTZ;
 INSERT INTO public.organizations VALUES('${org}','${actor}');INSERT INTO public.messes VALUES('${site}','${org}');INSERT INTO public.profiles VALUES('${actor}','${org}');
 UPDATE public.dishes SET org_id='${org}';
 INSERT INTO public.dish_variants(dish_id,name,price) VALUES('${dish}','Large',150);
 INSERT INTO public.modifier_groups VALUES('70000000-0000-4000-8000-000000000001','${org}',0,1,false,'single');
 INSERT INTO public.modifier_options VALUES('80000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','Extra',20);
 INSERT INTO public.dish_modifier_groups VALUES('${dish}','70000000-0000-4000-8000-000000000001');
 INSERT INTO public.table_sessions(id,table_id,mess_id,is_active,expires_at) VALUES('${session}','${table}','${site}',true,now()+interval '4 hours');`);
 const proposal=source('../database/proposals/restaurant_business_integrity.sql');sql(proposal);sql(proposal);
 assertResult("SELECT (strpos(pg_get_constraintdef(oid),'partially_ready')>0 AND strpos(pg_get_constraintdef(oid),'bill_requested')>0 AND strpos(pg_get_constraintdef(oid),'rejected')>0 AND strpos(pg_get_constraintdef(oid),'active')>0)::int FROM pg_constraint WHERE conname='ro_status_check';",'1','status constraint accepts current lifecycle and retains legacy active');
 const customized=`'[{"dishId":"${dish}","quantity":2,"variantName":"Large","modifiers":[{"optionId":"80000000-0000-4000-8000-000000000001","priceDelta":0}]}]'::jsonb`;
 const order=sql(`SET ROLE service_role;SELECT public.create_qr_order('${site}','${table}',${customized},'TEST ONLY',NULL,'review-price')->>'order_id';`);
 assertResult(`SELECT subtotal||'|'||total_amount FROM public.restaurant_orders WHERE id='${order}';`,'340.00|357.00','QR variant/extras priced from catalogue, with quantity and tax');
 assertResult(`SELECT unit_price||'|'||subtotal FROM public.restaurant_order_items WHERE order_id='${order}';`,'170.00|340.00','QR lines reconcile to order snapshot');
 rejected(`SELECT public.restaurant_price_items('${site}','[{"dishId":"${dish}","quantity":1,"variantName":"Invalid"}]');`,'INVALID_VARIANT','unknown variant rejected');
 rejected(`SELECT public.restaurant_price_items('${site}','[{"dishId":"${dish}","quantity":1,"modifiers":[{"name":"Extra"},{"name":"Extra"}]}]');`,'INVALID_MODIFIER','duplicate modifier rejected');
 sql(`UPDATE public.restaurant_orders SET status='served',session_id='${session}' WHERE id='${order}';`);
 const add=`SELECT public.restaurant_add_items('${order}','${site}','${actor}',${items});`;
 sql(add);
 assertResult(`SELECT subtotal||'|'||total_amount FROM public.restaurant_orders WHERE id='${order}';`,'440.00|462.00','atomic add reconciles line/ticket/totals');
 assertResult(`SELECT items->0->>'dishName' FROM public.kitchen_order_tickets WHERE order_id='${order}';`,'TEST ONLY dish','ticket preserves the KDS display contract');
 // True contention: both calls must survive without losing one addition.
 const first=await holdTransaction(add);const second=concurrentSql(add);first.release();await first.finished;await second;
 assertResult(`SELECT subtotal||'|'||total_amount FROM public.restaurant_orders WHERE id='${order}';`,'640.00|672.00','simultaneous additions serialize without lost totals');
 // Payment wins: no food or tickets can be committed after settlement.
 const payer=await holdTransaction(`UPDATE public.restaurant_orders SET status='paid',payment_status='paid',payment_method='card',paid_at=now() WHERE id='${order}';`);
 const late=concurrentSql(add).then(()=>false,e=>e.message.includes('ORDER_ITEMS_CLOSED'));payer.release();await payer.finished;if(!await late)throw Error('Late add accepted');
 assertResult(`SELECT count(*) FROM public.restaurant_order_items WHERE order_id='${order}';`,'4','payment/add contention leaves no unpaid extra line');
 assertResult(`SELECT is_active||'|'||closure_reason FROM public.table_sessions WHERE id='${session}';`,'false|settled','settlement closes only its bound capability atomically');
 rejected(`UPDATE public.restaurant_orders SET payment_method='cash' WHERE id='${order}';`,'SETTLED_ORDER_IMMUTABLE','settled receipt cannot be silently rewritten');
 sql(`UPDATE public.restaurant_tables SET status='occupied',current_order_id='90000000-0000-4000-8000-000000000001';INSERT INTO public.table_sessions(id,table_id,mess_id,is_active,expires_at) VALUES('60000000-0000-4000-8000-000000000002','${table}','${site}',true,now()+interval '4 hours');UPDATE public.restaurant_orders SET status='completed' WHERE id='${order}';`);
 assertResult(`SELECT status||'|'||current_order_id FROM public.restaurant_tables WHERE id='${table}';`,'occupied|90000000-0000-4000-8000-000000000001','old completion preserves new table occupant');
 assertResult(`SELECT is_active FROM public.table_sessions WHERE id='60000000-0000-4000-8000-000000000002';`,'t','old completion preserves new session');
 const open=sql(`SELECT public.create_qr_order('${site}','${table}',${items},'TEST ONLY',NULL,'review-kitchen')->>'order_id';`);
 sql(`UPDATE public.restaurant_orders SET status='preparing' WHERE id='${open}';`);
 sql(`SELECT public.restaurant_add_items('${open}','${site}','${actor}',${items});`);
 const ticket=sql(`SELECT id FROM public.kitchen_order_tickets WHERE order_id='${open}';`);
 sql(`SELECT public.restaurant_update_kot('${ticket}','${site}','${actor}','new','preparing');`);
 const voider=await holdTransaction(`UPDATE public.restaurant_orders SET status='voided' WHERE id='${open}';`);
 const kitchen=concurrentSql(`SELECT public.restaurant_update_kot('${ticket}','${site}','${actor}','preparing','ready');`).then(()=>false,e=>e.message.includes('KOT_PARENT_CLOSED'));
 voider.release();await voider.finished;if(!await kitchen)throw Error('Kitchen ignored concurrent void');
 assertResult(`SELECT status FROM public.kitchen_order_tickets WHERE id='${ticket}';`,'preparing','void/kitchen contention cannot resurrect or advance ticket');
 rejected(`SELECT public.restaurant_add_items('${open}','${site}','90000000-0000-4000-8000-000000000001',${items});`,'RESTAURANT_ACTION_DENIED','unbound actor denied');
 for(const role of ['anon','authenticated'])assertResult(`SELECT has_function_privilege('${role}','public.restaurant_add_items(uuid,uuid,uuid,jsonb)','EXECUTE');`,'f',role+' cannot invoke definer mutation');

 // Failed kitchen insert rolls the entire addition back, including already-inserted lines.
 sql(`UPDATE public.restaurant_orders SET status='preparing' WHERE id='${open}';ALTER TABLE public.kitchen_order_tickets ADD CONSTRAINT fixture_reject_ticket CHECK(false) NOT VALID;`);
 const prior=sql(`SELECT subtotal||'|'||(SELECT count(*) FROM public.restaurant_order_items WHERE order_id='${open}') FROM public.restaurant_orders WHERE id='${open}';`);
 rejected(`SELECT public.restaurant_add_items('${open}','${site}','${actor}',${items});`,'fixture_reject_ticket','ticket failure aborts item addition');
 assertResult(`SELECT subtotal||'|'||(SELECT count(*) FROM public.restaurant_order_items WHERE order_id='${open}') FROM public.restaurant_orders WHERE id='${open}';`,prior,'failed addition preserves original lines and totals');
 sql('ALTER TABLE public.kitchen_order_tickets DROP CONSTRAINT fixture_reject_ticket;');
 // The next foundation slice: one durable session-owned acceptance with payload-bound retry.
 const sid='60000000-0000-4000-8000-000000000002';
 const accept=`SELECT public.create_session_qr_order('${sid}',${items},'TEST ONLY',NULL,'session-retry',true);`;
 const accepted=await holdTransaction(accept);const retry=concurrentSql(accept);accepted.release();await accepted.finished;await retry;
 assertResult(`SELECT count(*)||'|'||min(session_id::text) FROM public.restaurant_orders WHERE idempotency_key='session-retry';`,'1|'+sid,'concurrent guest retry creates one session-linked order');
 assertResult(`SELECT order_count FROM public.table_sessions WHERE id='${sid}';`,'1','concurrent retry increments session quota once');
 rejected(`SELECT public.create_session_qr_order('${sid}',${items},'CHANGED',NULL,'session-retry',true);`,'ORDER_REPLAY_CONFLICT','same key with changed payload rejects');
 sql(`UPDATE public.table_sessions SET max_orders=1 WHERE id='${sid}';`);
 assertResult(`SELECT public.create_session_qr_order('${sid}',${items},'TEST ONLY',NULL,'session-retry',false)->>'deduplicated';`,'true','accepted retry survives quota and cooldown');
 rejected(`SELECT public.create_session_qr_order('${sid}',${items},'TEST ONLY',NULL,'new-at-quota',true);`,'SESSION_ORDER_LIMIT','quota blocks new acceptance');
 sql(`UPDATE public.table_sessions SET max_orders=20 WHERE id='${sid}';ALTER TABLE public.table_sessions ADD CONSTRAINT fixture_reject_count CHECK(order_count<2) NOT VALID;`);
 rejected(`SELECT public.create_session_qr_order('${sid}',${items},'TEST ONLY',NULL,'count-fails',true);`,'fixture_reject_count','quota write failure aborts guest acceptance');
 assertResult("SELECT count(*) FROM public.restaurant_orders WHERE idempotency_key='count-fails';",'0','failed quota update leaves no inaccessible order');
 sql('ALTER TABLE public.table_sessions DROP CONSTRAINT fixture_reject_count;');
 rejected(`SET ROLE anon;SELECT public.create_session_qr_order('${sid}',${items},'TEST ONLY',NULL,'bypass',true);`,'permission denied','anonymous direct transaction call denied');
 console.log('Business integrity focused native checks passed; hosted rollout/manual journeys NOT RUN.');
} finally {cleanup();}
