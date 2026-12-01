import { checkLocationCompatibility } from './fixed-pilot-location-compatibility.mjs';
import {mealSessionsSchema,mealRedemptionSchema,fixedStatementSchema} from '../packages/contracts/src/fixedPilot.js';
/** Isolated native PostgreSQL transaction/concurrency checks, no Supabase connection. Codex, 2026-10-02. */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { userInfo } from 'node:os';
import { closureChecklistSchema } from '../packages/contracts/src/locations.js';

const binaryRoot = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(directory => existsSync(path.join(directory, 'initdb')));
if (!binaryRoot) throw new Error('Install native PostgreSQL test binaries before running this explicitly scoped database check.');
const directory = mkdtempSync('/tmp/hospitalityos-fixed-pilot-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });
// Whitelist child environment: inherited PGHOSTADDR/PGSERVICE must never redirect a fixture query remotely.
const environment = { PATH: process.env.PATH, LANG: 'C', PGHOST: socket, PGPORT: '55449', PGDATABASE: 'postgres', PGUSER: userInfo().username,
    PGPASSWORD: '', PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000' };

/** Execute only known local PostgreSQL binaries; SQL diagnostics contain synthetic fixtures only. */
function localCommand(binary, args, input) {
    const result = spawnSync(path.join(binaryRoot, binary), args, { env: environment, input, encoding: 'utf8', timeout: 20000 });
    if (result.status !== 0) throw new Error(result.stderr || result.error?.message || `${binary} failed`);
    return result.stdout;
}
const psqlArgs = ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'];
const sql = input => localCommand('psql', psqlArgs, input);
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');

/** Stop only this newly created cluster and remove only its validated synthetic temporary directory. */
function cleanup() {
    if (existsSync(path.join(cluster, 'postmaster.pid'))) localCommand('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
    if (directory.startsWith('/tmp/hospitalityos-fixed-pilot-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });

/** A separate session can finish only after the first identity-row lock has been released. */
function concurrentSql(input) {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(binaryRoot, 'psql'), psqlArgs, { env: environment });
        let output = ''; let error = '';
        child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { error += chunk; });
        child.once('error', reject); child.once('exit', code => code === 0 ? resolve(output.trim()) : reject(new Error(error || 'Concurrent SQL failed')));
        child.stdin.end(input);
    });
}

/** Hold a real write transaction until the competing SQL session has been started. */
function holdTransaction(input) {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(binaryRoot, 'psql'), psqlArgs, { env: environment });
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

/** Exercise both serializations: complete order first, or closing first with rejected order. */
async function checkClosingRaces(actor, org) {
    const sites = [randomUUID(), randomUUID()]; const order = randomUUID();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${sites[0]}','${org}','TEST ONLY race order first'),('${sites[1]}','${org}','TEST ONLY race closing first');`);
    const writer = await holdTransaction(`INSERT INTO public.pos_orders(id,mess_id,total_amount,status,payment_method) VALUES('${order}','${sites[0]}',100,'preparing','cash');INSERT INTO public.pos_order_items(order_id,qty,unit_price,subtotal) VALUES('${order}',1,100,100);`);
    const close = concurrentSql(`SELECT public.begin_location_closing('${org}','${actor}','${sites[0]}','${randomUUID()}','TEST ONLY order-first race');`);
    writer.release(); await writer.finished; await close;
    if (sql(`SELECT lifecycle_state||'|'||(SELECT count(*) FROM public.pos_orders WHERE id='${order}') FROM public.messes WHERE id='${sites[0]}';`).trim() !== 'closing|1') throw new Error('Closing lost a committed order');
    const closer = await holdTransaction(`SELECT public.begin_location_closing('${org}','${actor}','${sites[1]}','${randomUUID()}','TEST ONLY closing-first race');`);
    const denied = concurrentSql(`INSERT INTO public.pos_orders(mess_id,total_amount,status,payment_method) VALUES('${sites[1]}',100,'preparing','cash');`).then(() => false, error => error.message.includes('LOCATION_CLOSING'));
    closer.release(); await closer.finished;
    if (!await denied) throw new Error('An order committed after closing');
}

/** Race two new-bootstrap attempts against the same verified identity; assert a single canonical result. */
async function checkConcurrentBootstrap() {
    const identity = randomUUID(); const tag = `tst-${randomUUID()}`;
    sql(`INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES('${identity}','${identity}@example.invalid',now(),'{"name":"TEST ONLY race","org_name":"TEST ONLY race","business_tag":"${tag}","product":"mess"}');`);
    const statements = `SELECT public.bootstrap_owner_workspace('${identity}')->>'org_id';`;
    const results = await Promise.all([concurrentSql(`BEGIN;${statements}SELECT pg_sleep(0.2);COMMIT;`), concurrentSql(statements)]);
    const ids = results.map(output => output.split('\n').find(line => /^[a-f0-9-]{36}$/.test(line)));
    if (!ids[0] || ids[0] !== ids[1]) throw new Error('Concurrent retries created different workspaces');
    const counts = sql(`SELECT (SELECT count(*) FROM public.organizations WHERE business_tag='${tag}')||'|'||(SELECT count(*) FROM public.roles WHERE org_id='${ids[0]}')||'|'||(SELECT count(*) FROM public.user_mess_roles WHERE user_id='${identity}');`).trim();
    if (counts !== '1|6|1') throw new Error('Concurrent bootstrap duplicated organization, role definitions or owner grant');
    const site = randomUUID();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${ids[0]}','TEST ONLY contract check');`);
    closureChecklistSchema.parse(JSON.parse(sql(`SELECT public.location_closure_checklist('${ids[0]}','${identity}','${site}');`)));
    return { actor: identity, org: ids[0] };
}

/** Two explicit setup retries serialize on the same verified Auth identity. */
async function checkConcurrentSetup() {
    const identity=randomUUID(),tag=`tst-${randomUUID()}`;
    const details={name:'TEST ONLY race',businessName:'TEST ONLY setup',businessTag:tag,product:'mess',phone:'',timezone:'Asia/Kolkata',billingEmail:`${identity}@example.invalid`};
    sql(`INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES('${identity}','${identity}@example.invalid',now(),'{}');`);
    const call=`SELECT public.complete_owner_workspace_setup('${identity}','${JSON.stringify(details)}'::jsonb);`;
    const held=await holdTransaction(call);const repeated=concurrentSql(call);
    held.release();await held.finished;const result=JSON.parse(await repeated);
    if(result.created!==false)throw Error('Concurrent setup did not return the saved business');
    const counts=sql(`SELECT (SELECT count(*) FROM public.owner_workspace_bootstraps WHERE auth_user_id='${identity}')||'|'||(SELECT count(*) FROM public.organization_setup_settings WHERE created_by='${identity}')||'|'||(SELECT count(*) FROM public.user_mess_roles WHERE user_id='${identity}');`).trim();
    if(counts!=='1|1|1')throw Error('Concurrent setup duplicated identity, settings or owner grant');
    console.log('PASS: concurrent explicit setup retries preserve one business, settings snapshot and owner grant.');
}

/** Actual competing sessions: one stable-key receipt and no overpayment under different keys. */
async function checkCollectionRaces(actor,org) {
    const site=randomUUID(),bill=randomUUID(),key=randomUUID(),otherBill=randomUUID();
    sql(`UPDATE public.organizations SET approval_status='active' WHERE id='${org}';INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY receipts race');INSERT INTO public.product_subscriptions(org_id,product_id,status,current_period_end) VALUES('${org}','mess','active',now()+interval '1 day');INSERT INTO public.invoices(id,mess_id,amount_due,status) VALUES('${bill}','${site}',10,'generated'),('${otherBill}','${site}',10,'generated');`);
    const call=(invoice,request)=>`SELECT public.record_member_collection('${org}','${actor}','${invoice}','${request}',800,'cash',NULL);`;
    const first=await holdTransaction(call(bill,key));const retry=concurrentSql(call(bill,key));first.release();await first.finished;await retry;
    if(sql(`SELECT count(*)||'|'||sum(amount) FROM public.payments WHERE invoice_id='${bill}';`).trim()!=='1|8.0000000000000000') {
        if(sql(`SELECT (count(*)=1 AND sum(amount)=8)::int FROM public.payments WHERE invoice_id='${bill}';`).trim()!=='1')throw Error('Duplicate receipt under concurrent retry');
    }
    const writer=await holdTransaction(call(otherBill,randomUUID()));
    const competing=concurrentSql(call(otherBill,randomUUID())).then(()=>false,error=>error.message.includes('AMOUNT_EXCEEDS_BALANCE'));
    writer.release();await writer.finished;if(!await competing)throw Error('Concurrent cashier overpayment allowed');
    console.log('PASS: simultaneous retries record once; competing cashiers cannot over-collect.');
}

/** Competing identical purchases and independent partial collections must each serialize. */
async function checkFixedContractRaces(actor,org) {
    const site=randomUUID(),plan=randomUUID(),key=randomUUID();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY fixed race');INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included) VALUES('${plan}','${site}','TEST ONLY fixed',3000,0,false,'["lunch"]');`);
    const input=JSON.stringify({key,messId:site,planId:plan,name:'TEST ONLY concurrent member',phone:'',startsOn:'2026-10-01',endsOn:'2026-10-31',creditReason:null,expectedTerms:{name:'TEST ONLY fixed',pricePaise:300000,meals:['lunch']}});
    const create=`SELECT public.create_fixed_member_contract('${org}','${actor}','${input}'::jsonb);`;
    const held=await holdTransaction(create);const retry=concurrentSql(create);held.release();await held.finished;await retry;
    const bill=sql(`SELECT invoice_id FROM public.member_fixed_contracts WHERE org_id='${org}' AND request_key='${key}';`).trim();
    if(sql(`SELECT count(*) FROM public.subscribers WHERE mess_id='${site}';`).trim()!=='1')throw Error('Concurrent purchase duplicated member');
    const collect=request=>`SELECT public.record_member_collection('${org}','${actor}','${bill}','${request}',150000,'cash',NULL);`;
    const payer=await holdTransaction(collect(randomUUID()));const other=concurrentSql(collect(randomUUID()));payer.release();await payer.finished;await other;
    if(sql(`SELECT s.status||'|'||(SELECT sum(amount)::int FROM public.payments WHERE invoice_id='${bill}') FROM public.subscribers s WHERE mess_id='${site}';`).trim()!=='active|3000')throw Error('Concurrent settlement failed activation');
    console.log('PASS: concurrent fixed purchases create one member/bill; concurrent receipts fully settle and activate once.');
}

/** Stable member locks serialize identical and conflicting renewal submissions. */
async function checkRenewalRaces(actor,org) {
    const site=randomUUID(),plan=randomUUID();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY renewal race');INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included) VALUES('${plan}','${site}','TEST ONLY renewal',3000,0,false,'["lunch"]');`);
    const input={key:randomUUID(),messId:site,planId:plan,name:'TEST ONLY existing member',phone:'',startsOn:'2026-10-01',endsOn:'2026-10-31',creditReason:null,expectedTerms:{name:'TEST ONLY renewal',pricePaise:300000,meals:['lunch']}};
    const call=body=>`SELECT public.create_fixed_member_contract('${org}','${actor}','${JSON.stringify(body)}'::jsonb);`;
    const member=JSON.parse(sql(call(input))).subscriberId;const {name,phone,...terms}=input;
    const renewal={...terms,key:randomUUID(),subscriberId:member,startsOn:'2026-11-01',endsOn:'2026-11-30'};
    const writer=await holdTransaction(call(renewal));const same=concurrentSql(call(renewal));writer.release();await writer.finished;await same;
    if(sql(`SELECT count(*) FROM public.invoices WHERE subscriber_id='${member}';`).trim()!=='2')throw Error('Same-key renewal duplicated bill');
    const next={...renewal,key:randomUUID(),startsOn:'2026-12-01',endsOn:'2026-12-31'};
    const held=await holdTransaction(call(next));const conflict=concurrentSql(call({...next,key:randomUUID()})).then(()=>false,error=>error.message.includes('CONTRACT_PERIOD_OVERLAP'));
    held.release();await held.finished;if(!await conflict)throw Error('Concurrent overlapping renewal accepted');
    if(sql(`SELECT (SELECT count(*) FROM public.subscribers WHERE mess_id='${site}')||'|'||(SELECT count(*) FROM public.invoices WHERE subscriber_id='${member}');`).trim()!=='1|3')throw Error('Renewal changed identity or bill count');
    console.log('PASS: concurrent same-key renewals issue once; competing overlapping renewals reject without a second bill.');
}

/** Cancellation and attendance share a site lock: only one incompatible operation may commit. */
async function checkCancellationRaces(actor,org) {
    const site=randomUUID(),plan=randomUUID();
    const today=sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE;").trim();
    const ends=sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE+10;").trim();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY cancel race');INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included) VALUES('${plan}','${site}','TEST ONLY cancel',3000,0,false,'["lunch"]');`);
    const purchase={messId:site,planId:plan,name:'TEST ONLY member',phone:'',startsOn:today,endsOn:ends,creditReason:'TEST ONLY approved credit',expectedTerms:{name:'TEST ONLY cancel',pricePaise:300000,meals:['lunch']}};
    const create=()=>JSON.parse(sql(`SELECT public.create_fixed_member_contract('${org}','${actor}','${JSON.stringify({...purchase,key:randomUUID()})}'::jsonb);`));
    const cancel=(contractId,key)=>`SELECT public.cancel_fixed_member_contract('${org}','${actor}','${JSON.stringify({key,contractId,effectiveOn:today,reason:'TEST ONLY cancellation race'})}'::jsonb);`;
    const mark=member=>`INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES('${member}','${site}','${today}','lunch','present');`;
    const first=create(),key=randomUUID();
    const held=await holdTransaction(cancel(first.contractId,key));const retry=concurrentSql(cancel(first.contractId,key));held.release();await held.finished;
    if(JSON.parse(await retry).replayed!==true)throw Error('Concurrent cancellation did not replay');
    const second=create();const writer=await holdTransaction(cancel(second.contractId,randomUUID()));
    const duplicate=concurrentSql(cancel(second.contractId,randomUUID())).then(()=>false,error=>error.message.includes('CONTRACT_ALREADY_CANCELLED'));
    writer.release();await writer.finished;if(!await duplicate)throw Error('Two independent cancellation decisions committed');
    const third=create();const attendance=await holdTransaction(mark(third.subscriberId));
    const rejected=concurrentSql(cancel(third.contractId,randomUUID())).then(()=>false,error=>error.message.includes('CANCELLATION_ATTENDANCE_CONFLICT'));
    attendance.release();await attendance.finished;if(!await rejected)throw Error('Cancellation invalidated concurrent attendance');
    const fourth=create();const canceller=await holdTransaction(cancel(fourth.contractId,randomUUID()));
    const blocked=concurrentSql(mark(fourth.subscriberId)).then(()=>false,error=>error.message.includes('FIXED_ENTITLEMENT_REQUIRED'));
    canceller.release();await canceller.finished;if(!await blocked)throw Error('Attendance ignored concurrent cancellation');
    if(sql(`SELECT count(*) FROM public.member_contract_cancellations x JOIN public.member_fixed_contracts c ON c.id=x.contract_id WHERE c.mess_id='${site}';`).trim()!=='3')throw Error('Cancellation race count mismatch');
    console.log('PASS: cancellation retries issue once; different keys and both attendance/cancellation race orders serialize safely.');
}

/** Both cash collection and owner credit decisions must use the same locked invoice state. */
async function checkCreditNoteRaces(actor,org) {
    const site=randomUUID(),plan=randomUUID();
    const today=sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE;").trim();
    const ends=sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE+10;").trim();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY credit race');INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included) VALUES('${plan}','${site}','TEST ONLY credit',3000,0,false,'["lunch"]');`);
    const create=()=>{
        const purchase={key:randomUUID(),messId:site,planId:plan,name:'TEST ONLY credit member',phone:'',startsOn:today,endsOn:ends,creditReason:null,expectedTerms:{name:'TEST ONLY credit',pricePaise:300000,meals:['lunch']}};
        const contract=JSON.parse(sql(`SELECT public.create_fixed_member_contract('${org}','${actor}','${JSON.stringify(purchase)}'::jsonb);`));
        sql(`SELECT public.cancel_fixed_member_contract('${org}','${actor}','${JSON.stringify({key:randomUUID(),contractId:contract.contractId,effectiveOn:today,reason:'TEST ONLY cancellation'})}'::jsonb);`);
        return contract.invoiceId;
    };
    const credit=(invoiceId,key)=>`SELECT public.issue_member_credit_note('${org}','${actor}','${JSON.stringify({key,invoiceId,amountPaise:100000,reason:'TEST ONLY race reduction',expected:{billedPaise:300000,paidPaise:0,creditPaise:0}})}'::jsonb);`;
    const collect=bill=>`SELECT public.record_member_collection('${org}','${actor}','${bill}','${randomUUID()}',300000,'cash',NULL);`;
    const first=create(),key=randomUUID();const held=await holdTransaction(credit(first,key));const retry=concurrentSql(credit(first,key));held.release();await held.finished;
    if(JSON.parse(await retry).replayed!==true)throw Error('Same-key credit did not replay');
    const second=create();const writer=await holdTransaction(credit(second,randomUUID()));
    const other=concurrentSql(credit(second,randomUUID())).then(()=>false,error=>error.message.includes('CREDIT_BALANCE_CHANGED'));
    writer.release();await writer.finished;if(!await other)throw Error('Two credits used the same stale approval');
    const third=create();const cashier=await holdTransaction(collect(third));
    const stale=concurrentSql(credit(third,randomUUID())).then(()=>false,error=>error.message.includes('CREDIT_BALANCE_CHANGED'));
    cashier.release();await cashier.finished;if(!await stale)throw Error('Concurrent payment did not invalidate reviewed credit state');
    const fourth=create();const owner=await holdTransaction(credit(fourth,randomUUID()));
    const over=concurrentSql(collect(fourth)).then(()=>false,error=>error.message.includes('AMOUNT_EXCEEDS_BALANCE'));
    owner.release();await owner.finished;if(!await over)throw Error('Cashier collected more than adjusted debt');
    if(sql(`SELECT count(*) FROM public.member_invoice_credit_notes WHERE mess_id='${site}';`).trim()!=='3')throw Error('Credit race ledger count mismatch');
    console.log('PASS: same-key credits replay; competing credits and both credit/collection race orders preserve the reviewed balance.');
}

/** Same-key retries and stale competing administrative actions serialize without financial writes. */
async function checkAdminAccessRaces(actor, org) {
    sql(`UPDATE public.profiles SET is_super_admin=true WHERE id='${actor}';`);
    // This is an isolated synthetic business; explicitly establish the race's precondition.
    sql(`UPDATE public.organizations SET approval_status='pending' WHERE id='${org}';`);
    const subscription=sql(`SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id='${org}';`).trim();
    const key=randomUUID(),reason='TEST ONLY reviewed race';
    const action=(id,status,kind)=>`SELECT public.transition_business_access('${actor}','${org}','${kind}','${JSON.stringify({key:id,expectedStatus:status,reason})}'::jsonb);`;
    const held=await holdTransaction(action(key,'pending','approve'));const retry=concurrentSql(action(key,'pending','approve'));
    held.release();await held.finished;if(JSON.parse(await retry).replayed!==true)throw Error('Access retry did not replay');
    const suspendKey=randomUUID();const suspender=await holdTransaction(action(suspendKey,'active','suspend'));
    const stale=concurrentSql(action(randomUUID(),'active','suspend')).then(()=>false,error=>error.message.includes('ACCESS_STATE_CHANGED'));
    suspender.release();await suspender.finished;if(!await stale)throw Error('Competing access change used stale approval');
    if(sql(`SELECT count(*) FROM public.business_access_events WHERE org_id='${org}';`).trim()!=='2')throw Error('Access race duplicated audit');
    sql(action(randomUUID(),'suspended','restore'));
    if(sql(`SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id='${org}';`).trim()!==subscription)throw Error('Admin race rewrote subscription');
    console.log('PASS: concurrent admin retries audit once; stale changes reject; restoration never changes subscription periods.');
}

/** Competing application reviews serialize in both orders with one event and no financial effect. */
async function checkApplicationReviewRaces(actor, org) {
    const beforeSubscription=sql(`SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id='${org}';`).trim();
    for (const [winner,competitor] of [['reject','approve'],['approve','reject']]) {
        sql(`UPDATE public.organizations SET approval_status='pending_approval' WHERE id='${org}';`);
        const count=Number(sql(`SELECT count(*) FROM public.business_access_events WHERE org_id='${org}';`).trim());
        const details={key:randomUUID(),expectedStatus:'pending_approval',reason:'TEST ONLY competing application review'};
        const action=(kind,payload)=>`SELECT public.transition_business_access('${actor}','${org}','${kind}','${JSON.stringify(payload)}'::jsonb);`;
        const first=await holdTransaction(action(winner,details));
        const second=concurrentSql(action(competitor,{...details,key:randomUUID()})).then(()=>false,error=>error.message.includes('ACCESS_STATE_CHANGED'));
        first.release();await first.finished;if(!await second)throw Error('Competing application review overwrote current state');
        if(Number(sql(`SELECT count(*) FROM public.business_access_events WHERE org_id='${org}';`).trim())!==count+1)throw Error('Application race left an extra/missing audit');
        if(sql(`SELECT approval_status FROM public.organizations WHERE id='${org}';`).trim()!==(winner==='reject'?'rejected':'active'))throw Error('Application review lost winning state');
    }
    if(sql(`SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id='${org}';`).trim()!==beforeSubscription)throw Error('Application reviews rewrote subscription');
    console.log('PASS: approve/reject races serialize in both orders, with one audit and unchanged financial terms.');
}

/** Two counters and both cancellation orderings serialize on the same location. */
async function checkPilotRedemptionRaces(actor,org) {
    const site=randomUUID(),plan=randomUUID();
    sql(`INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY redemption race');
    INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included)
    VALUES('${plan}','${site}','TEST ONLY pilot race',3000,0,false,'["lunch"]');`);
    const date=sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE;").trim();
    const input={key:randomUUID(),messId:site,planId:plan,name:'TEST ONLY race member',phone:'',startsOn:date,endsOn:date,creditReason:'TEST ONLY approved credit',expectedTerms:{name:'TEST ONLY pilot race',pricePaise:300000,meals:['lunch']}};
    const create=()=>JSON.parse(sql(`SELECT public.create_fixed_member_contract('${org}','${actor}','${JSON.stringify({...input,key:randomUUID()})}'::JSONB);`));
    const members=[create(),create(),create()];
    const session=JSON.parse(sql(`SELECT public.configure_fixed_meal_session('${org}','${actor}','${site}','${date}','lunch',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 minute',clock_timestamp()+interval '2 minutes');`)).id;
    const redeem=(member,key=randomUUID())=>`SELECT public.redeem_fixed_member_meal('${org}','${actor}','${site}','${member.subscriberId}','${session}','${key}');`;
    const cancel=member=>`SELECT public.cancel_fixed_member_contract('${org}','${actor}','${JSON.stringify({key:randomUUID(),contractId:member.contractId,effectiveOn:date,reason:'TEST ONLY cancellation race'})}');`;
    const read=`SELECT public.read_fixed_meal_sessions('${org}','${actor}','${site}','${date}');`;
    const reader=await holdTransaction(read);
    try {
        // Complete redemption before releasing the read transaction.
        await concurrentSql(`SET lock_timeout='500ms';${redeem(members[0])}`);
    } finally { reader.release();await reader.finished; }
    console.log('PASS: open dashboard read transaction does not block before-cutoff redemption.');
    const results=await Promise.all([concurrentSql(redeem(members[0])),concurrentSql(redeem(members[0]))]);
    mealRedemptionSchema.parse(JSON.parse(results[0]));
    fixedStatementSchema.parse(JSON.parse(sql(`SELECT public.read_fixed_member_statement('${org}','${actor}','${members[0].subscriberId}');`)));
    mealSessionsSchema.parse(JSON.parse(sql(`SELECT public.read_fixed_meal_sessions('${org}','${actor}','${site}','${date}');`)));
    if(JSON.parse(results[0]).id!==JSON.parse(results[1]).id)throw Error('Concurrent counters served twice');
    const first=await holdTransaction(redeem(members[1]));
    const rejected=concurrentSql(cancel(members[1])).then(()=>false,e=>e.message.includes('CANCELLATION_ATTENDANCE_CONFLICT'));
    first.release();await first.finished;if(!await rejected)throw Error('Cancellation lost consumption');
    const second=await holdTransaction(cancel(members[2]));
    const denied=concurrentSql(redeem(members[2])).then(()=>false,e=>e.message.includes('FIXED_ENTITLEMENT_REQUIRED'));
    second.release();await second.finished;if(!await denied)throw Error('Consumed after cancellation');
    if(sql(`SELECT count(*) FROM public.member_meal_redemptions WHERE mess_id='${site}';`).trim()!=='2')throw Error('Redemption count wrong');
    const afterCutoff=create();
    sql(`UPDATE public.mess_meal_sessions SET cutoff_at=clock_timestamp() WHERE id='${session}';
    SELECT public.freeze_fixed_meal_session('${session}');`);
    const frozenReader=await holdTransaction(read);
    try {
        await concurrentSql(`SET lock_timeout='500ms';${redeem(afterCutoff)}`);
    } finally { frozenReader.release();await frozenReader.finished; }
    console.log('PASS: open dashboard read transaction does not block frozen-session redemption.');
    const staff=randomUUID(),fresh=create();
    sql(`INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('${staff}','${staff}@example.invalid',now());
    INSERT INTO public.profiles(id,org_id,name) VALUES('${staff}','${org}','TEST ONLY revoked staff');
    INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) SELECT '${staff}','${site}',id FROM public.roles WHERE org_id='${org}' AND name='manager';
    SELECT public.begin_location_closing('${org}','${actor}','${site}','${randomUUID()}','TEST ONLY access closeout');`);
    const revoker=await holdTransaction(`SELECT public.resolve_fixed_location_access('${org}','${actor}','${site}','${randomUUID()}','TEST ONLY revoke waiting staff');`);
    const revoked=concurrentSql(`SELECT public.redeem_fixed_member_meal('${org}','${staff}','${site}','${fresh.subscriberId}','${session}','${randomUUID()}');`).then(()=>false,e=>e.message.includes('MEAL_ACCESS_DENIED'));
    revoker.release();await revoker.finished;if(!await revoked)throw Error('Waiting staff request used revoked grant');
    console.log('PASS: simultaneous counters serve once; cancellation/redemption races serialize in both orders.');
    console.log('PASS: a waiting staff request cannot consume after access closeout revokes its grant.');
}

try {
    localCommand('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
    localCommand('pg_ctl', ['-D', cluster, '-l', path.join(directory, 'postgres.log'), '-o', `-k ${socket} -p 55449 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=10 -c fsync=off -c synchronous_commit=off -c autovacuum=off`, '--wait', '--timeout=10', 'start']);
    sql(source('../apps/api/src/tests/foundation.schema.sql'));
    sql(source('../database/migrations/021_owner_workspace_bootstrap.sql'));
    sql(source('../database/migrations/029_resumable_business_setup.sql'));
    sql(source('../apps/api/src/tests/businessSetup.rollback.sql'));
    console.log('PASS: explicit setup recovery, preserved settings, identity conflict denial and RPC/RLS privileges.');
    await checkConcurrentSetup();
    sql(source('../database/migrations/022_location_closure_checklist.sql'));
    sql(source('../apps/api/src/tests/foundation.rollback.sql'));
    console.log('PASS: isolated database rollback, retry, tenant denial, obligations and RPC privilege assertions.');
    const owner = await checkConcurrentBootstrap();
    sql(source('../database/migrations/023_location_closing.sql'));
    sql(source('../apps/api/src/tests/locationClosing.rollback.sql'));
    console.log('PASS: owner closing, replay, incomplete-order denial, direct write guards and history retention.');
    await checkClosingRaces(owner.actor, owner.org);
    console.log('PASS: concurrent order/closing transactions serialize safely in both orders.');
    console.log('PASS: two concurrent signup retries create one business, six roles and one owner grant.');
    sql(source('../database/migrations/024_member_collections.sql'));
    sql(source('../apps/api/src/tests/collections.rollback.sql'));
    console.log('PASS: collection scope, exact paise, retries, overpayment denial, closing settlement and immutable receipts.');
    await checkCollectionRaces(owner.actor, owner.org);
    sql(source('../database/migrations/025_fixed_member_contracts.sql'));
    sql(source('../apps/api/src/tests/fixedContracts.rollback.sql'));
    console.log('PASS: fixed snapshots, exact bill, paid/credit activation, attendance guards, immutable terms and preserved legacy records.');
    await checkFixedContractRaces(owner.actor,owner.org);
    sql(source('../database/migrations/026_fixed_contract_renewals.sql'));
    sql(source('../apps/api/src/tests/fixedContracts.rollback.sql'));
    sql(source('../apps/api/src/tests/fixedRenewals.rollback.sql'));
    console.log('PASS: stable-member renewals, inclusive overlap denial, retained bills, per-period funding and legacy/branch/closing rejection.');
    await checkRenewalRaces(owner.actor,owner.org);
    sql(source('../database/migrations/027_fixed_contract_cancellations.sql'));
    sql(source('../apps/api/src/tests/fixedRenewals.rollback.sql'));
    sql(source('../apps/api/src/tests/fixedCancellations.rollback.sql'));
    console.log('PASS: owner cancellations preserve debt/history, block service, retain independent renewals and replay safely.');
    await checkCancellationRaces(owner.actor,owner.org);
    sql(source('../database/migrations/028_cancelled_contract_credit_notes.sql'));
    sql(source('../apps/api/src/tests/collections.rollback.sql'));
    sql(source('../apps/api/src/tests/fixedCancellations.rollback.sql'));
    sql(source('../apps/api/src/tests/creditNotes.rollback.sql'));
    console.log('PASS: cancelled-contract credits preserve originals, enforce reviewed balances, bound collections and retain member liabilities.');
    await checkCreditNoteRaces(owner.actor,owner.org);
    sql(source('../database/migrations/030_audited_business_access.sql'));
    sql(source('../apps/api/src/tests/adminAccess.rollback.sql'));
    console.log('PASS: audited admin transitions, current authority, replay/conflict, immutable history and financial separation.');
    await checkAdminAccessRaces(owner.actor,owner.org);
    sql(source('../database/migrations/031_reviewed_business_rejection.sql'));
    sql(source('../apps/api/src/tests/adminAccess.rollback.sql'));
    sql(source('../apps/api/src/tests/adminRejection.rollback.sql'));
    console.log('PASS: reviewed new/legacy rejection, restoration, full status counts and original audit/financial guarantees.');
    await checkApplicationReviewRaces(owner.actor,owner.org);
    // Use the actual invitation table constraints instead of a reduced fixture.
    sql(source('../database/migrations/020_staff_invitations.sql').match(/CREATE TABLE public.staff_invitations[\s\S]*?\n\);/)[0]);
    sql("ALTER TABLE public.subscriber_attendance ADD COLUMN marked_by UUID,ADD COLUMN marked_at TIMESTAMPTZ; ALTER TABLE public.messes ADD COLUMN timezone TEXT DEFAULT 'Asia/Kolkata'; ALTER TABLE public.hotel_stays ADD COLUMN IF NOT EXISTS guest_token_hash TEXT;");
    sql(source('../database/migrations/035_fixed_meal_sessions.sql'));
    sql(source('../database/migrations/036_member_refunds.sql'));
    sql(source('../database/migrations/037_fixed_statement_archive.sql'));
    // Install the actual payment application function against shaped synthetic tables.
    sql("ALTER TABLE public.product_subscriptions ADD COLUMN checkout_claim UUID, ADD COLUMN checkout_claimed_at TIMESTAMPTZ, ADD COLUMN provider_subscription_id TEXT UNIQUE,ADD COLUMN last_event_at TIMESTAMPTZ,ADD COLUMN updated_at TIMESTAMPTZ DEFAULT now();");
    const paymentSource=source('../database/migrations/016_subscription_products.sql');
    sql(paymentSource.match(/CREATE TABLE IF NOT EXISTS public.product_payment_events[\s\S]*?\n\);/)[0]);
    sql(paymentSource.match(/CREATE OR REPLACE FUNCTION public.apply_product_payment_event[\s\S]*?END; \$\$;/)[0]);
    sql(source('../database/migrations/038_payment_event_inbox.sql'));
    sql(source('../database/migrations/039_fixed_pilot_resilience.sql'));
    checkLocationCompatibility(sql, source);
    sql(source('../apps/api/src/tests/fixedPilot.rollback.sql'));
    console.log('PASS: fixed pilot migrations and rollback assertions.');
    await checkPilotRedemptionRaces(owner.actor,owner.org);
} finally { cleanup(); }
