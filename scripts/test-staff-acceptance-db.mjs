/** Atomic staff acceptance in disposable native PostgreSQL; no hosted connection. Codex, 2026-10-12. */
import { spawnSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-staff-acceptance-');
const cluster = path.join(directory, 'cluster'), socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55449', PGDATABASE: 'postgres',
    PGUSER: userInfo().username, PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };
function command(binary, args, input) {
    const result = spawnSync(path.join(binaries, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout.trim();
}
const sql = input => command('psql', ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'], input);
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-staff-acceptance-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
function assertResult(input, expected, label) {
    if (sql(input) !== expected) throw Error(label);
    checks++;
    console.log(`PASS: ${label}`);
}
let checks = 0;
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const psqlArgs = ['-X','--no-password','--quiet','--tuples-only','--no-align','--set=ON_ERROR_STOP=1'];
function concurrentSql(input) {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(binaries, 'psql'), psqlArgs, { env: { ...environment, PGAPPNAME: 'staff-acceptance-competitor' } });
        let output = ''; let error = '';
        child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { error += chunk; });
        child.once('error', reject); child.once('exit', code => code === 0 ? resolve(output.trim()) : reject(new Error(error || 'Concurrent SQL failed')));
        child.stdin.end(input);
    });
}

/** Observe actual contention before releasing the winning transaction. */
async function waitForBlockedCompetitor(event) {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
        if (sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name='staff-acceptance-competitor' AND wait_event_type='Lock'${event ? ` AND wait_event='${event}'` : ''};`) === '1') {
            checks++; console.log('PASS: competing staff transaction waits on the held lock'); return;
        }
        await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw Error('Competing staff transaction did not reach the expected database lock');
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

const site='10000000-0000-4000-8000-000000000001',table='20000000-0000-4000-8000-000000000001',dish='30000000-0000-4000-8000-000000000001',actor='50000000-0000-4000-8000-000000000001';
const items=[{dishId:dish,quantity:2,variantName:'Large',modifiers:[{optionId:'80000000-0000-4000-8000-000000000001',priceDelta:0}]}];
const request={orderType:'takeaway',items};
const fresh=(value=request)=>({...value,requestId:randomUUID()});
const create=(value=fresh(),who=actor,location=site)=>`SELECT public.restaurant_create_staff_order('${location}','${who}','${JSON.stringify(value)}'::jsonb)`;
const cancel=(key,who=actor,location=site)=>`SELECT public.restaurant_cancel_staff_order_request('${location}','${who}','${key}'::uuid)`;
const confirm=(id,who=actor)=>`SELECT public.restaurant_confirm_order('${id}','${site}','${who}')`;
const counts=()=>sql('SELECT (SELECT count(*) FROM public.restaurant_orders)||\'|\'||(SELECT count(*) FROM public.restaurant_order_items)||\'|\'||(SELECT count(*) FROM public.kitchen_order_tickets)||\'|\'||(SELECT count(*) FROM public.order_status_log)||\'|\'||(SELECT count(*) FROM public.restaurant_staff_order_requests);');
function equal(actual,expected,label){assert.deepEqual(actual,expected,label);checks++;console.log('PASS: '+label);}
function rejected(input,message,label){let ok=false;try{sql(input);}catch(e){ok=e.message.includes(message);}if(!ok)throw Error(label);checks++;console.log('PASS: '+label);}
function expectCounts(expected,label){if(counts()!==expected)throw Error(label);checks++;console.log('PASS: '+label);}
const pending=key=>sql(`SELECT public.create_qr_order('${site}','${table}','${JSON.stringify(items)}','TEST ONLY',NULL,'${key}')->>'order_id';`);
try {
 command('initdb',['-D',cluster,'--auth=trust','--no-locale','--encoding=UTF8']);
 command('pg_ctl',['-D',cluster,'-l',path.join(directory,'postgres.log'),'-o',`-k ${socket} -p 55449 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`,'--wait','--timeout=10','start']);
 sql(source('../apps/api/src/tests/legacyRestaurantRpc.schema.sql'));
 sql(source('../database/migrations/003a_schema_changes.sql'));
 sql(source('../apps/api/src/tests/staffAcceptance.schema.sql'));
 sql(source('../database/proposals/restaurant_business_integrity.sql'));
 sql(source('../database/proposals/restaurant_sequence_width.sql'));
 const proposal=source('../database/proposals/restaurant_staff_acceptance.sql');sql(proposal);sql(proposal);
 for (const name of ['restaurant_create_staff_order','restaurant_confirm_order','restaurant_cancel_staff_order_request'])
  assertResult(`SELECT prosecdef AND proconfig=ARRAY['search_path=pg_catalog'] FROM pg_proc WHERE proname='${name}';`,'t',name+' retains a fixed definer search path');
 const created=sql(`${create()}->>'order_id';`);
 assertResult(`SELECT status||'|'||subtotal||'|'||total_amount FROM public.restaurant_orders WHERE id='${created}';`,'confirmed|340.00|357.00','staff acceptance prices variants and modifiers from catalogue');
 assertResult(`SELECT count(*)||'|'||min(status)||'|'||min(unit_price)||'|'||min(subtotal) FROM public.restaurant_order_items WHERE order_id='${created}';`,'1|sent_to_kitchen|170.00|340.00','staff lines reconcile and dispatch with accepted order');
 assertResult(`SELECT count(*)||'|'||min(items->0->>'dishName') FROM public.kitchen_order_tickets WHERE order_id='${created}';`,'1|TEST ONLY dish','staff acceptance commits one readable kitchen ticket');
 assertResult(`SELECT from_status||'|'||to_status||'|'||changed_by FROM public.order_status_log WHERE order_id='${created}';`,'pending|confirmed|'+actor,'staff acceptance audit records actual actor and transition');
 const initial=counts();
 rejected(create(fresh({...request,items:[{dishId:dish,quantity:'2x'}]})),'INVALID_QUANTITY','malformed quantity cannot truncate into accepted food');
 rejected(create(fresh(),'90000000-0000-4000-8000-000000000001'),'RESTAURANT_ACTION_DENIED','unbound actor cannot create');
 rejected(create(fresh({...request,orderType:'arbitrary'})),'INVALID_ORDER_TYPE','unsupported fulfilment type rejected');
 rejected(create(fresh({...request,orderType:'dine_in'})),'INVALID_ORDER_TABLE','dine-in requires a table');
 expectCounts(initial,'rejected input and authority checks leave all commitments unchanged');
 for(const role of ['anon','authenticated']) {
  rejected(`SET ROLE ${role};${create()};`,'permission denied',role+' cannot directly accept staff orders');
  rejected(`SET ROLE ${role};${confirm(created)};`,'permission denied',role+' cannot directly confirm orders');
 }
 assertResult(`SET ROLE service_role;${confirm(created)}->>'deduplicated';`,'true','service-role retry returns verified existing dispatch');

 for(const [target,label] of [['restaurant_order_items','line'],['kitchen_order_tickets','kitchen ticket'],['order_status_log','audit'],['restaurant_staff_order_requests','request receipt']]) {
  sql(`ALTER TABLE public.${target} ADD CONSTRAINT fixture_reject_acceptance CHECK(false) NOT VALID;`);
  const retryable=fresh();const before=counts();rejected(create(retryable),'fixture_reject_acceptance',label+' insertion failure aborts acceptance');
  expectCounts(before,label+' failure leaves no orphan order, items, KOT, audit or receipt');
  sql(`ALTER TABLE public.${target} DROP CONSTRAINT fixture_reject_acceptance;`);
  assertResult(`${create(retryable)}->>'deduplicated';`,'false',label+' failure permits the same request key to retry successfully');
  expectCounts(before.split('|').map(value=>Number(value)+1).join('|'),label+' failure retry creates exactly one complete acceptance');
 }
 sql("ALTER TABLE public.restaurant_tables ADD CONSTRAINT fixture_table_update CHECK(status<>'occupied') NOT VALID;");
 const beforeTable=counts();rejected(create(fresh({...request,orderType:'dine_in',tableId:table})),'fixture_table_update','failed seating assignment aborts all accepted entities');
 expectCounts(beforeTable,'seating failure preserves all acceptance counts');
 assertResult(`SELECT status||'|'||COALESCE(current_order_id::text,'none') FROM public.restaurant_tables WHERE id='${table}';`,'available|none','seating rollback preserves original table');
 sql('ALTER TABLE public.restaurant_tables DROP CONSTRAINT fixture_table_update;');
 sql('ALTER SEQUENCE public.restaurant_kot_seq RENAME TO fixture_hidden_seq;');
 const beforeSequence=counts();rejected(create(),'restaurant_kot_seq','missing atomic sequence fails without count fallback');
 expectCounts(beforeSequence,'missing sequence leaves no accepted order');
 sql('ALTER SEQUENCE public.fixture_hidden_seq RENAME TO restaurant_kot_seq;');

 const qr=pending('confirm-price');
 sql(`UPDATE public.dishes SET est_cost_per_portion=999 WHERE id='${dish}';UPDATE public.dish_variants SET price=999 WHERE dish_id='${dish}';`);
 const first=await holdTransaction(confirm(qr)+';');const retry=concurrentSql(confirm(qr)+';');await waitForBlockedCompetitor();first.release();await first.finished;await retry;
 assertResult(`SELECT status||'|'||subtotal||'|'||total_amount FROM public.restaurant_orders WHERE id='${qr}';`,'confirmed|340.00|357.00','QR confirmation retains accepted monetary snapshot after catalogue change');
 assertResult(`SELECT count(*) FROM public.kitchen_order_tickets WHERE order_id='${qr}';`,'1','simultaneous confirmations create one ticket');
 assertResult(`SELECT count(*) FROM public.order_status_log WHERE order_id='${qr}';`,'1','simultaneous confirmations record one transition');
 assertResult(`${confirm(qr)}->>'deduplicated';`,'true','subsequent confirmation verifies and reuses completed dispatch');
 sql(`UPDATE public.restaurant_orders SET status='paid',payment_status='paid' WHERE id='${qr}';`);
 rejected(confirm(qr),'ORDER_CONFIRM_CLOSED','settled order cannot reinterpret confirmation as success');
 sql(`UPDATE public.restaurant_tables SET status='available',current_order_id=NULL WHERE id='${table}';`);

 const broken=pending('broken-confirm');sql("ALTER TABLE public.kitchen_order_tickets ADD CONSTRAINT fixture_reject_confirm CHECK(false) NOT VALID;");
 rejected(confirm(broken),'fixture_reject_confirm','QR kitchen failure aborts confirmation');
 assertResult(`SELECT status||'|'||(SELECT min(status) FROM public.restaurant_order_items WHERE order_id='${broken}') FROM public.restaurant_orders WHERE id='${broken}';`,'pending|pending','failed QR dispatch preserves pending parent and lines');
 assertResult(`SELECT count(*) FROM public.order_status_log WHERE order_id='${broken}';`,'0','failed QR confirmation writes no successful audit');
 sql('ALTER TABLE public.kitchen_order_tickets DROP CONSTRAINT fixture_reject_confirm;');
 sql(`UPDATE public.restaurant_orders SET status='confirmed' WHERE id='${broken}';`);
 rejected(confirm(broken),'ORDER_DISPATCH_INCOMPLETE','historical confirmed-without-ticket is a conflict, not successful retry');

 const old=pending('old-pointer');const newer=pending('new-pointer');sql(confirm(old)+';');
 assertResult(`SELECT current_order_id FROM public.restaurant_tables WHERE id='${table}';`,newer,'confirming older QR order preserves latest seating pointer');
 const voider=await holdTransaction(`UPDATE public.restaurant_orders SET status='voided' WHERE id='${newer}';`);
 const late=concurrentSql(confirm(newer)+';').then(()=>false,e=>e.message.includes('ORDER_CONFIRM_CLOSED'));await waitForBlockedCompetitor();voider.release();await voider.finished;
 if(!await late)throw Error('Competing void did not block confirmation');
 assertResult(`SELECT count(*) FROM public.kitchen_order_tickets WHERE order_id='${newer}';`,'0','competing void blocks late kitchen ticket');
 sql(`UPDATE public.restaurant_tables SET status='available',current_order_id=NULL WHERE id='${table}';`);
 const seatedRequest=fresh({...request,orderType:'dine_in',tableId:table});
 const holder=await holdTransaction(create(seatedRequest)+';');const contender=concurrentSql(create(fresh(seatedRequest))+';').then(()=>false,e=>e.message.includes('TABLE_HAS_ORDER'));
 await waitForBlockedCompetitor();holder.release();await holder.finished;if(!await contender)throw Error('Competing seating overwrote table');
 assertResult(`SELECT count(*) FROM public.restaurant_orders o JOIN public.restaurant_tables t ON t.current_order_id=o.id WHERE t.id='${table}' AND o.status='confirmed';`,'1','competing staff creation cannot steal occupied table');
 rejected(create(fresh({...request,orderType:'dine_in',tableId:'20000000-0000-4000-8000-000000000099'})),'TABLE_MISMATCH','foreign or missing table cannot receive staff acceptance');

 const beforeInvalid=counts();
 for(const key of [undefined,null,'',42,{},[],randomUUID().replaceAll('-',''),'not-a-uuid'])
  rejected(create({...request,requestId:key}),'INVALID_REQUEST_ID','missing or malformed request key cannot create commitments');
 expectCounts(beforeInvalid,'invalid request keys leave orders and receipts unchanged');
 const stable=fresh();const beforeRetry=counts();
 const accepter=await holdTransaction(create(stable)+';');
 const simultaneous=concurrentSql(create(stable)+';');
 await waitForBlockedCompetitor('advisory');accepter.release();
 const acceptance=JSON.parse((await accepter.finished).trim().split('\n')[0]);
 const duplicate=JSON.parse(await simultaneous);
 equal(acceptance.request_id,stable.requestId,'first acceptance returns the stable request ID');
 equal(acceptance.deduplicated,false,'first acceptance is marked new');
 equal(duplicate,{...acceptance,deduplicated:true},'concurrent replay returns precisely the original acceptance');
 expectCounts(beforeRetry.split('|').map(value=>Number(value)+1).join('|'),'same-key concurrency creates exactly one order, line, ticket, audit and receipt');
 const afterRetry=counts();
 for(const changed of [
  {...stable,items:[{...items[0],quantity:3}]}, {...stable,customerName:'TEST ONLY changed'},
  {...stable,customerPhone:'TEST ONLY phone'}, {...stable,covers:2},
  {...stable,specialInstructions:'TEST ONLY notes'}, {...stable,orderType:'delivery'},
  {...stable,orderType:'dine_in',tableId:table},
 ]) rejected(create(changed),'STAFF_ORDER_REQUEST_CONFLICT','same request key rejects a changed immutable payload');
 equal(JSON.parse(sql(create({requestId:stable.requestId.toUpperCase(),items:stable.items,orderType:stable.orderType})+';')),
  duplicate,'JSON key order and UUID letter case preserve request identity');
 expectCounts(afterRetry,'retries and payload conflicts leave all commitments unchanged');
 const separate=JSON.parse(sql(create(fresh(stable))+';'));
 equal(separate.order_id!==acceptance.order_id,true,'different request keys can create legitimate identical takeaway orders');

 const site2='10000000-0000-4000-8000-000000000002',actor2='50000000-0000-4000-8000-000000000002';
 const staffRole='90000000-0000-4000-8000-000000000002';
 sql(`INSERT INTO public.messes VALUES('${site2}','40000000-0000-4000-8000-000000000001');
  INSERT INTO public.profiles VALUES('${actor2}','40000000-0000-4000-8000-000000000001');
  INSERT INTO public.roles VALUES('${staffRole}','40000000-0000-4000-8000-000000000001',false,'Waiter','{"orders:manage":true}');
  INSERT INTO public.user_mess_roles VALUES('${actor2}','${site}','${staffRole}');`);
 const otherActor=JSON.parse(sql(create(stable,actor2)+';'));
 const otherLocation=JSON.parse(sql(create(stable,actor,site2)+';'));
 equal(new Set([acceptance.order_id,otherActor.order_id,otherLocation.order_id]).size,3,'identical request keys are isolated by actor and location');
 assertResult(`SELECT count(*) FROM public.restaurant_staff_order_requests WHERE request_id='${stable.requestId}';`,'3','each authorized request scope owns an independent receipt');
 rejected(create(stable,actor2,site2),'RESTAURANT_ACTION_DENIED','replay cannot cross an unauthorized location');
 const authorityLock=await holdTransaction(`SELECT pg_advisory_xact_lock(hashtextextended('restaurant_staff_order_request:${site}:${actor2}:${stable.requestId}',0));`);
 const revokedRetry=concurrentSql(create(stable,actor2)+';').then(()=>false,error=>error.message.includes('RESTAURANT_ACTION_DENIED'));
 await waitForBlockedCompetitor('advisory');
 sql(`DELETE FROM public.user_mess_roles WHERE user_id='${actor2}';`);
 authorityLock.release();await authorityLock.finished;
 equal(await revokedRetry,true,'authority revoked during the request-lock wait prevents receipt replay');
 rejected(cancel(stable.requestId,actor2),'RESTAURANT_ACTION_DENIED','cancel cannot expose a receipt after actor authority is revoked');
 sql(`INSERT INTO public.user_mess_roles VALUES('${actor2}','${site}','${staffRole}');`);
 for(const [operation,label] of [[create(stable,actor2),'replay'],[cancel(stable.requestId,actor2),'accepted cancellation']]) {
  const orderLock=await holdTransaction(`SELECT id FROM public.restaurant_orders WHERE id='${otherActor.order_id}' FOR UPDATE;`);
  const revoked=concurrentSql(operation+';').then(()=>false,error=>error.message.includes('RESTAURANT_ACTION_DENIED'));
  await waitForBlockedCompetitor();
  sql(`DELETE FROM public.user_mess_roles WHERE user_id='${actor2}';`);
  orderLock.release();await orderLock.finished;
  equal(await revoked,true,label+' rechecks authority after waiting for the original order lock');
  sql(`INSERT INTO public.user_mess_roles VALUES('${actor2}','${site}','${staffRole}');`);
 }

 // Revocation must win when confirmation was queued behind a persisted entity.
 // Observe actual database contention, then commit revocation before releasing it.
 for(const target of ['order','table','items','confirmed retry']) {
  const confirmationOrder=target==='confirmed retry'?otherActor.order_id:pending('revoked-confirm-'+target);
  const lockedEntity=target==='table'?`public.restaurant_tables WHERE id='${table}'`
   :target==='items'?`public.restaurant_order_items WHERE order_id='${confirmationOrder}'`
   :`public.restaurant_orders WHERE id='${confirmationOrder}'`;
  const before=counts();const previousKot=sql('SELECT last_value FROM public.restaurant_kot_seq;');
  const held=await holdTransaction(`SELECT id FROM ${lockedEntity} FOR UPDATE;`);
  const revoked=concurrentSql(confirm(confirmationOrder,actor2)+';').then(()=>false,error=>error.message.includes('RESTAURANT_ACTION_DENIED'));
  await waitForBlockedCompetitor();
  sql(`DELETE FROM public.user_mess_roles WHERE user_id='${actor2}';`);
  held.release();await held.finished;
  equal(await revoked,true,'confirmation rejects authority revoked during '+target+' lock wait');
  expectCounts(before,'revoked '+target+' confirmation leaves order, line, ticket, audit and receipt counts unchanged');
  assertResult(`SELECT status FROM public.restaurant_orders WHERE id='${confirmationOrder}';`,target==='confirmed retry'?'confirmed':'pending',
   'revoked '+target+' confirmation preserves the prior order state');
  assertResult('SELECT last_value FROM public.restaurant_kot_seq;',previousKot,'revoked '+target+' confirmation allocates no kitchen number');
  sql(`INSERT INTO public.user_mess_roles VALUES('${actor2}','${site}','${staffRole}');`);
 }
 sql(`UPDATE public.restaurant_tables SET status='available',current_order_id=NULL WHERE id='${table}';`);
 const beforeQueuedCreate=counts();const previousOrderSequence=sql('SELECT last_value FROM public.restaurant_order_seq;');
 const createTableLock=await holdTransaction(`SELECT id FROM public.restaurant_tables WHERE id='${table}' FOR UPDATE;`);
 const revokedCreate=concurrentSql(create(fresh({...request,orderType:'dine_in',tableId:table}),actor2)+';')
  .then(()=>false,error=>error.message.includes('RESTAURANT_ACTION_DENIED'));
 await waitForBlockedCompetitor();
 sql(`DELETE FROM public.user_mess_roles WHERE user_id='${actor2}';`);
 createTableLock.release();await createTableLock.finished;
 equal(await revokedCreate,true,'fresh staff acceptance rejects authority revoked during table lock wait');
 expectCounts(beforeQueuedCreate,'revoked queued staff acceptance leaves every commitment unchanged');
 assertResult('SELECT last_value FROM public.restaurant_order_seq;',previousOrderSequence,'revoked queued staff acceptance allocates no order number');
 assertResult(`SELECT status||'|'||COALESCE(current_order_id::text,'none') FROM public.restaurant_tables WHERE id='${table}';`,'available|none',
  'revoked queued staff acceptance preserves available seating');
 sql(`INSERT INTO public.user_mess_roles VALUES('${actor2}','${site}','${staffRole}');`);

 for(const mutation of [`created_by='${actor2}'`,`mess_id='${site2}'`]) {
  sql(`UPDATE public.restaurant_orders SET ${mutation} WHERE id='${acceptance.order_id}';`);
  rejected(create(stable),'STAFF_ORDER_REQUEST_REVIEW_REQUIRED','replay detects persisted order creator or location mismatch');
  rejected(cancel(stable.requestId),'STAFF_ORDER_REQUEST_REVIEW_REQUIRED','cancel detects persisted order creator or location mismatch');
  sql(`UPDATE public.restaurant_orders SET mess_id='${site}',created_by='${actor}' WHERE id='${acceptance.order_id}';`);
 }
 rejected(`DELETE FROM public.restaurant_orders WHERE id='${acceptance.order_id}';`,'foreign key constraint','receipt retention prevents deleting its accepted order');
 rejected(`BEGIN;SET LOCAL session_replication_role='replica';DELETE FROM public.restaurant_orders WHERE id='${acceptance.order_id}';${create(stable)};`,
  'STAFF_ORDER_REQUEST_REVIEW_REQUIRED','orphaned receipt fails closed without reconstructing an order');
 rejected(`BEGIN;SET LOCAL session_replication_role='replica';DELETE FROM public.restaurant_orders WHERE id='${acceptance.order_id}';${cancel(stable.requestId)};`,
  'STAFF_ORDER_REQUEST_REVIEW_REQUIRED','cancel also refuses an orphaned accepted receipt');

 const seatedAcceptance=JSON.parse(sql(create(seatedRequest)+';'));
 sql(`UPDATE public.restaurant_orders SET status='paid',payment_status='paid' WHERE id='${acceptance.order_id}';
  UPDATE public.restaurant_orders SET status='voided' WHERE id='${seatedAcceptance.order_id}';
  UPDATE public.restaurant_tables SET status='unavailable',current_order_id=NULL WHERE id='${table}';
  UPDATE public.dishes SET est_cost_per_portion=9999 WHERE id='${dish}';
  DELETE FROM public.dish_variants WHERE dish_id='${dish}';
  DELETE FROM public.modifier_options WHERE id='80000000-0000-4000-8000-000000000001';`);
 const beforeLate=counts();
 equal(JSON.parse(sql(create(stable)+';')),duplicate,'lost-response retry after payment and catalogue removal returns original acceptance');
 equal(JSON.parse(sql(create(seatedRequest)+';')),seatedAcceptance,'late dine-in replay survives voiding, table unavailability and catalogue removal');
 equal(JSON.parse(sql(cancel(stable.requestId)+';')),{...duplicate,canceled:false},'cancel after acceptance returns the original paid order');
 expectCounts(beforeLate,'late replay never reprices, dispatches, audits or creates another receipt');
 sql(`UPDATE public.restaurant_tables SET status='available',current_order_id=NULL WHERE id='${table}';
  INSERT INTO public.dish_variants(dish_id,name,price) VALUES('${dish}','Large',150);
  INSERT INTO public.modifier_options VALUES('80000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','Extra',20);`);
 const guestSameKey=pending(stable.requestId);
 equal(guestSameKey!==acceptance.order_id,true,'guest and staff request keys use independent namespaces');
 equal(JSON.parse(sql(create(stable)+';')),duplicate,'a guest order with the same key cannot replace the staff receipt');

 const failedCancel=fresh();const beforeFailedCancel=counts();
 sql("ALTER TABLE public.restaurant_staff_order_requests ADD CONSTRAINT fixture_reject_cancel CHECK(state<>'canceled') NOT VALID;");
 rejected(cancel(failedCancel.requestId),'fixture_reject_cancel','failed tombstone insertion aborts cancellation');
 expectCounts(beforeFailedCancel,'failed cancellation leaves no tombstone or order commitments');
 sql('ALTER TABLE public.restaurant_staff_order_requests DROP CONSTRAINT fixture_reject_cancel;');
 assertResult(`${create(failedCancel)}->>'deduplicated';`,'false','failed cancellation cannot permanently poison its request key');

 const canceledRequest=fresh();const beforeCancel=counts();
 const canceledReceipt={request_id:canceledRequest.requestId,canceled:true};
 equal(JSON.parse(sql(cancel(canceledRequest.requestId)+';')),canceledReceipt,'cancel before acceptance persists a tombstone');
 equal(JSON.parse(sql(cancel(canceledRequest.requestId)+';')),canceledReceipt,'repeated cancellation reuses the same tombstone');
 rejected(create(canceledRequest),'STAFF_ORDER_REQUEST_CANCELED','canceled request cannot create a delayed order');
 rejected(create({...canceledRequest,orderType:'invalid'}),'STAFF_ORDER_REQUEST_CANCELED','cancellation is checked before changed payload validation');
 expectCounts(beforeCancel.split('|').map((value,index)=>Number(value)+(index===4?1:0)).join('|'),'cancellation adds only one tombstone and no order commitments');
 const scopeCancelKey=randomUUID();
 const originalCanceled=JSON.parse(sql(cancel(scopeCancelKey)+';'));
 const actorScoped=JSON.parse(sql(create({...request,requestId:scopeCancelKey},actor2)+';'));
 const locationScoped=JSON.parse(sql(create({...request,requestId:scopeCancelKey},actor,site2)+';'));
 equal(new Set([actorScoped.order_id,locationScoped.order_id]).size,2,'one scope cancellation does not cancel another actor or location');
 equal(JSON.parse(sql(cancel(scopeCancelKey)+';')),originalCanceled,'scope cancellation cannot expose another scope acceptance');
 rejected(cancel(scopeCancelKey,actor2,site2),'RESTAURANT_ACTION_DENIED','unauthorized cancellation cannot cross location scope');

 const cancelWins=fresh();const beforeCancelRace=counts();
 const cancelHolder=await holdTransaction(cancel(cancelWins.requestId)+';');
 const delayedCreate=concurrentSql(create(cancelWins)+';').then(()=>false,error=>error.message.includes('STAFF_ORDER_REQUEST_CANCELED'));
 await waitForBlockedCompetitor('advisory');cancelHolder.release();await cancelHolder.finished;
 equal(await delayedCreate,true,'cancel wins lock race and blocks delayed acceptance');
 expectCounts(beforeCancelRace.split('|').map((value,index)=>Number(value)+(index===4?1:0)).join('|'),'cancel-winning race leaves only its tombstone');
 const createWins=fresh();const beforeCreateRace=counts();
 const createHolder=await holdTransaction(create(createWins)+';');
 const lateCancel=concurrentSql(cancel(createWins.requestId)+';');
 await waitForBlockedCompetitor('advisory');createHolder.release();
 const winningReceipt=JSON.parse((await createHolder.finished).trim().split('\n')[0]);
 equal(JSON.parse(await lateCancel),{...winningReceipt,deduplicated:true,canceled:false},'acceptance wins lock race and cancellation returns committed order');
 expectCounts(beforeCreateRace.split('|').map(value=>Number(value)+1).join('|'),'acceptance-winning cancellation race commits exactly one of every entity');

 for(const role of ['anon','authenticated','service_role']) {
  for(const statement of [
   'SELECT * FROM public.restaurant_staff_order_requests',
   `INSERT INTO public.restaurant_staff_order_requests(mess_id,actor_id,request_id,state) VALUES('${site}','${actor}','${randomUUID()}','canceled')`,
   "UPDATE public.restaurant_staff_order_requests SET state='canceled'",'DELETE FROM public.restaurant_staff_order_requests',
  ]) rejected(`SET ROLE ${role};${statement};`,'permission denied',role+' cannot directly read or mutate durable request records');
  if(role!=='service_role') rejected(`SET ROLE ${role};${cancel(stable.requestId)};`,'permission denied',role+' cannot directly cancel staff requests');
 }
 assertResult("SELECT relrowsecurity FROM pg_class WHERE oid='public.restaurant_staff_order_requests'::regclass;",'t','durable request records have RLS enabled');
 assertResult("SELECT count(*) FROM pg_policy WHERE polrelid='public.restaurant_staff_order_requests'::regclass;",'0','request records have no browser access policies');
 assertResult("SELECT count(*) FROM pg_publication_tables WHERE schemaname='public' AND tablename='restaurant_staff_order_requests';",'0','request records are excluded from database publications');
 equal(JSON.parse(sql(`SET ROLE service_role;${create(stable)};`)),duplicate,'service RPC can safely replay while direct request-table access stays denied');
 equal(JSON.parse(sql(`SET ROLE service_role;${cancel(canceledRequest.requestId)};`)),canceledReceipt,'service cancellation RPC can reuse a protected tombstone');
 sql("SELECT setval('public.restaurant_order_seq',9999);");
 assertResult(`${create()}->>'order_number' LIKE '%-10000';`,'t','staff order numbers retain sequence digits beyond four');
 console.log(`Atomic staff acceptance native checks passed: ${checks} assertions; proposal remains uninstalled.`);
} finally {cleanup();}
