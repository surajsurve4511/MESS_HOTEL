/** Isolated legacy invoice money, history and concurrency checks; no Supabase connection. Codex, 2026-10-12. */
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root => existsSync(path.join(root, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required for this isolated test.');
const directory = mkdtempSync('/tmp/hospitalityos-legacy-invoices-');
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
    if (directory.startsWith('/tmp/hospitalityos-legacy-invoices-')) rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup(); process.exit(130); });
function assertResult(input, expected, label) {
    if (sql(input) !== expected) throw Error(label);
    checks++; console.log(`PASS: ${label}`);
}
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const psqlArgs = ['-X','--no-password','--quiet','--tuples-only','--no-align','--set=ON_ERROR_STOP=1'];
function concurrentSql(input) {
    return new Promise((resolve, reject) => {
        const child = spawn(path.join(binaries, 'psql'), psqlArgs, { env: {...environment,PGAPPNAME:'legacy-invoice-competitor'} });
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

let checks = 0;
const org='40000000-0000-4000-8000-000000000001',actor='50000000-0000-4000-8000-000000000001';
const site='10000000-0000-4000-8000-000000000001',otherSite='10000000-0000-4000-8000-000000000002';
const plan='20000000-0000-4000-8000-000000000001',member='30000000-0000-4000-8000-000000000001';
const manager='50000000-0000-4000-8000-000000000002',role='60000000-0000-4000-8000-000000000001';
const generate=(person=member,month='2026-10-01',user=actor,requestedSite=site)=>`SELECT public.generate_legacy_member_invoice('${org}','${user}','${requestedSite}','${person}','${month}');`;

/** Match a specific safe failure; any other database error must fail this check. */
function rejected(input,message,label){let ok=false;try{sql(input);}catch(error){ok=error.message.includes(message);}if(!ok)throw Error(label);checks++;console.log('PASS: '+label);}

/** Use a rollback transaction to corrupt only synthetic legacy records for one assertion. */
function rejectsChanged(change,message,label){rejected(`BEGIN;${change}${generate()}ROLLBACK;`,message,label);}

/** Create a second member without mutating the first invoice's retained history. */
function addMember(id,mode='legacy') {
    sql(`INSERT INTO public.subscribers(id,mess_id,plan_id,status,billing_mode) VALUES('${id}','${site}','${plan}','active','${mode}');`);
}

/** Prove real contention before releasing the winner, rather than merely starting two processes. */
async function waitForBlockedCompetitor() {
    const deadline=Date.now()+3000;
    while(Date.now()<deadline){
        if(sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='legacy-invoice-competitor' AND wait_event_type='Lock';")==='1')return;
        await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw Error('Competing invoice transaction never reached its expected database lock');
}

try {
    command('initdb',['-D',cluster,'--auth=trust','--no-locale','--encoding=UTF8']);
    command('pg_ctl',['-D',cluster,'-l',path.join(directory,'postgres.log'),'-o',`-k ${socket} -p 55449 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`,'--wait','--timeout=10','start']);
    sql(source('../apps/api/src/tests/foundation.schema.sql'));
    sql(`ALTER TABLE public.invoices ADD COLUMN total_slots INTEGER DEFAULT 0,ADD COLUMN present_count INTEGER DEFAULT 0,ADD COLUMN absent_count INTEGER DEFAULT 0;
        ALTER TABLE public.invoices ALTER COLUMN amount_due TYPE NUMERIC(10,2),ALTER COLUMN credits TYPE NUMERIC(10,2);`);
    for(const migration of ['022_location_closure_checklist.sql','023_location_closing.sql','024_member_collections.sql','025_fixed_member_contracts.sql','026_fixed_contract_renewals.sql','027_fixed_contract_cancellations.sql','028_cancelled_contract_credit_notes.sql']) sql(source('../database/migrations/'+migration));
    sql(`INSERT INTO public.organizations(id,name,approval_status) VALUES('${org}','TEST ONLY billing','active');
        INSERT INTO public.profiles(id,org_id,name) VALUES('${actor}','${org}','TEST ONLY owner'),('${manager}','${org}','TEST ONLY manager');
        UPDATE public.organizations SET owner_id='${actor}' WHERE id='${org}';
        INSERT INTO public.messes(id,org_id,name) VALUES('${site}','${org}','TEST ONLY primary'),('${otherSite}','${org}','TEST ONLY other');
        INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit) VALUES('${plan}','${site}','TEST ONLY monthly',100,0.10,true);
        INSERT INTO public.product_subscriptions(org_id,product_id,status,current_period_end) VALUES('${org}','mess','active',now()+interval '1 day');
        INSERT INTO public.roles(id,org_id,name,is_system) VALUES('${role}','${org}','manager',false);
        INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES('${manager}','${otherSite}','${role}');`);
    addMember(member);
    const fixedBefore=sql("SELECT md5(string_agg(prosrc,',' ORDER BY proname)) FROM pg_proc WHERE proname IN ('create_fixed_member_contract','guard_fixed_invoice','guard_fixed_attendance','record_member_collection');");
    const proposal=source('../database/proposals/legacy_invoice_generation.sql');sql(proposal);sql(proposal);
    assertResult("SELECT md5(string_agg(prosrc,',' ORDER BY proname)) FROM pg_proc WHERE proname IN ('create_fixed_member_contract','guard_fixed_invoice','guard_fixed_attendance','record_member_collection');",fixedBefore,'fixed-period and receipt implementations remain unchanged');
    assertResult("SELECT prosecdef AND proconfig=ARRAY['search_path=\"\"'] FROM pg_proc WHERE proname='generate_legacy_member_invoice';",'t','definer has an empty search path');
    for(const client of ['anon','authenticated'])rejected(`SET ROLE ${client};${generate()}`,'permission denied',`${client} cannot call invoice generation directly`);
    rejected(generate(member,'2026-10-01',manager),'LEGACY_BILLING_ACCESS_DENIED','manager of another location is denied');
    rejected(generate(member,'2026-10-01',actor,otherSite),'LEGACY_MEMBER_REQUIRED','owner cannot generate at a location other than the requested member location');
    const moved='30000000-0000-4000-8000-000000000007';addMember(moved);
    // Simulate an administrative repair racing the request's earlier subscriber scan.
    // Only this synthetic fixture bypasses the installed transfer guard for the test.
    sql('ALTER TABLE public.subscribers DISABLE TRIGGER location_commitment_guard;');
    const mover=await holdTransaction(`UPDATE public.subscribers SET mess_id='${otherSite}' WHERE id='${moved}';`);
    const staleScope=concurrentSql(generate(moved)).then(()=>false,error=>error.message.includes('LEGACY_MEMBER_REQUIRED'));
    await waitForBlockedCompetitor();mover.release();await mover.finished;
    if(!await staleScope)throw Error('A concurrent move changed the requested invoice location');
    sql('ALTER TABLE public.subscribers ENABLE TRIGGER location_commitment_guard;');
    assertResult(`SELECT count(*) FROM public.invoices WHERE subscriber_id='${moved}';`,'0','member move during generation cannot bill another selected location');
    rejected(generate(member,'2026-10-15'),'LEGACY_MONTH_INVALID','mid-month generation cannot create overlapping billing periods');
    rejected(generate(member,'infinity'),'LEGACY_MONTH_INVALID','infinite invoice period rejected');
    rejected(generate(member,'0001-01-01 BC'),'LEGACY_MONTH_INVALID','BC invoice period rejected');
    rejectsChanged(`UPDATE public.organizations SET approval_status='suspended';`,'LEGACY_BILLING_ACCESS_DENIED','suspended business cannot create invoices');
    rejectsChanged(`UPDATE public.product_subscriptions SET current_period_end=now();`,'PRODUCT_INACTIVE','expired product cannot create invoices');
    rejectsChanged(`UPDATE public.subscribers SET status='paused';`,'LEGACY_MEMBER_REQUIRED','inactive legacy member cannot create invoices');
    rejectsChanged(`UPDATE public.subscribers SET plan_id=NULL;`,'LEGACY_PLAN_REVIEW_REQUIRED','missing plan cannot fabricate a free bill');
    rejectsChanged(`INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly) VALUES('20000000-0000-4000-8000-000000000002','${otherSite}','TEST ONLY wrong site',10);UPDATE public.subscribers SET plan_id='20000000-0000-4000-8000-000000000002';`,'LEGACY_PLAN_REVIEW_REQUIRED','cross-location plan cannot price the member bill');
    rejectsChanged(`UPDATE public.subscription_plans SET price_monthly=NULL,price_per_meal=NULL;`,'LEGACY_PLAN_REVIEW_REQUIRED','missing prices require review');
    for(const badPrice of ['-1','0.001',"'NaN'::NUMERIC","'Infinity'::NUMERIC",'90071992547410'])
        rejectsChanged(`UPDATE public.subscription_plans SET price_monthly=${badPrice};`,'LEGACY_PLAN_REVIEW_REQUIRED','invalid monthly price rejected: '+badPrice);
    sql(`INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status)
        VALUES('${member}','${site}','2026-10-01','lunch','present'),('${member}','${site}','2026-10-02','lunch','absent'),
        ('${member}','${site}','2026-10-03','lunch','credit'),('${member}','${site}','2026-11-01','lunch','absent');`);
    rejectsChanged(`INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES('${member}','${site}','2026-10-01','lunch','present');`,'LEGACY_ATTENDANCE_REVIEW_REQUIRED','duplicate meal attendance cannot overbill');
    rejectsChanged(`UPDATE public.subscriber_attendance SET mess_id='${otherSite}' WHERE date='2026-10-01';`,'LEGACY_ATTENDANCE_REVIEW_REQUIRED','attendance from the wrong location requires review');
    rejectsChanged(`UPDATE public.subscriber_attendance SET status='unknown' WHERE date='2026-10-01';`,'LEGACY_ATTENDANCE_REVIEW_REQUIRED','unknown attendance is not silently ignored');
    rejectsChanged(`UPDATE public.subscriber_attendance SET date=NULL WHERE date='2026-10-01';`,'LEGACY_ATTENDANCE_REVIEW_REQUIRED','undated attendance requires review');
    sql('ALTER TABLE public.invoices ADD CONSTRAINT fixture_reject_invoice CHECK(false) NOT VALID;');
    rejected(generate(),'fixture_reject_invoice','failed invoice insert is not reported as success');
    assertResult('SELECT count(*) FROM public.invoices;','0','failed generation preserves original invoice history');
    sql('ALTER TABLE public.invoices DROP CONSTRAINT fixture_reject_invoice;');
    const first=await holdTransaction(`SET LOCAL ROLE service_role;${generate()}`);const second=concurrentSql(`SET ROLE service_role;${generate()}`);
    await waitForBlockedCompetitor();first.release();const firstOutput=await first.finished;const secondReceipt=JSON.parse(await second);
    const firstReceipt=JSON.parse(firstOutput.split('\n').find(line=>line.startsWith('{')));
    if(firstReceipt.created!==true || secondReceipt.created!==false || firstReceipt.invoiceId!==secondReceipt.invoiceId)throw Error('Concurrent generation failed replay contract');
    assertResult(`SELECT count(*)||'|'||min(amount_due)||'|'||min(credits)||'|'||min(total_slots)||'|'||min(present_count)||'|'||min(absent_count) FROM public.invoices WHERE subscriber_id='${member}';`,'1|99.90|0.10|2|1|1','concurrent generators issue one exact monthly bill and exclude next-month/credit attendance');
    const original=sql(`SELECT row_to_json(i) FROM public.invoices i WHERE subscriber_id='${member}';`);
    sql(`UPDATE public.subscription_plans SET price_monthly=200;`);
    assertResult(`${generate().replace(';',"->>'created';")}`,'false','retry keeps the existing bill after plan changes');
    assertResult(`SELECT row_to_json(i) FROM public.invoices i WHERE subscriber_id='${member}';`,original,'retry never rewrites the purchased invoice snapshot');
    rejectsChanged(`INSERT INTO public.invoices(subscriber_id,mess_id,month,amount_due,credits,status) VALUES('${member}','${site}','2026-10-01',100,0,'generated');`,'LEGACY_INVOICE_REVIEW_REQUIRED','duplicate retained bills require review');
    rejectsChanged(`UPDATE public.invoices SET month='2026-09-15';`,'LEGACY_INVOICE_REVIEW_REQUIRED','old mid-month intervals cannot be silently billed again');
    rejectsChanged(`UPDATE public.invoices SET month=NULL;`,'LEGACY_INVOICE_REVIEW_REQUIRED','unknown retained billing period requires review');
    rejectsChanged(`UPDATE public.invoices SET mess_id='${otherSite}';`,'LEGACY_INVOICE_REVIEW_REQUIRED','retained invoice from another location requires review');
    rejectsChanged(`UPDATE public.invoices SET total_slots=100;`,'LEGACY_INVOICE_REVIEW_REQUIRED','inconsistent retained attendance snapshot requires review');
    rejectsChanged(`UPDATE public.invoices SET amount_due=-1;`,'LEGACY_INVOICE_REVIEW_REQUIRED','negative retained bill requires review');
    sql(`UPDATE public.user_mess_roles SET mess_id='${site}' WHERE user_id='${manager}';`);
    assertResult(generate(member,'2026-10-01',manager).replace(';',"->>'created';"),'false','current same-location manager may read the stable generation result');
    const perMeal='30000000-0000-4000-8000-000000000002';addMember(perMeal);
    sql(`UPDATE public.subscription_plans SET price_monthly=0,price_per_meal=0.10;
        INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) SELECT '${perMeal}','${site}',DATE '2026-10-01'+n,'lunch','present' FROM generate_series(0,2) n;`);
    sql(generate(perMeal));
    assertResult(`SELECT amount_due||'|'||credits FROM public.invoices WHERE subscriber_id='${perMeal}';`,'0.30|0.00','per-meal decimal amounts use exact paise');
    const zero='30000000-0000-4000-8000-000000000003';addMember(zero);sql('UPDATE public.subscription_plans SET price_monthly=0,price_per_meal=0;');sql(generate(zero));
    assertResult(`SELECT amount_due FROM public.invoices WHERE subscriber_id='${zero}';`,'0.00','explicitly configured zero prices retain their existing meaning');
    const credit='30000000-0000-4000-8000-000000000004';addMember(credit);
    sql(`UPDATE public.subscription_plans SET price_monthly=0.10,price_per_meal=0.20;INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES('${credit}','${site}','2026-10-01','lunch','absent');`);sql(generate(credit));
    assertResult(`SELECT amount_due||'|'||credits FROM public.invoices WHERE subscriber_id='${credit}';`,'0.00|0.20','absence credit preserves the current zero-floor policy');
    const overflow='30000000-0000-4000-8000-000000000005';addMember(overflow);sql('UPDATE public.subscription_plans SET price_monthly=100000000;');
    rejected(generate(overflow),'LEGACY_AMOUNT_REVIEW_REQUIRED','unrepresentable invoice storage amount requires review');
    assertResult(`SELECT count(*) FROM public.invoices WHERE subscriber_id='${overflow}';`,'0','overflow leaves no rounded or partial invoice');
    const fixed='30000000-0000-4000-8000-000000000006';addMember(fixed,'fixed_period_v1');
    rejected(generate(fixed),'LEGACY_MEMBER_REQUIRED','fixed-period subscriber cannot acquire a legacy monthly bill');
    sql('UPDATE public.subscription_plans SET price_monthly=1;');
    const closer=await holdTransaction(`SELECT public.begin_location_closing('${org}','${actor}','${site}','70000000-0000-4000-8000-000000000001','TEST ONLY close and settle');`);
    const afterClosing=concurrentSql(generate(member,'2026-11-01'));await waitForBlockedCompetitor();closer.release();await closer.finished;await afterClosing;
    assertResult(`SELECT lifecycle_state||'|'||(SELECT count(*) FROM public.invoices WHERE subscriber_id='${member}') FROM public.messes WHERE id='${site}';`,'closing|2','closing serializes while existing legacy billing obligations remain allowed');
    console.log(`Legacy invoice focused native checks passed: ${checks} assertions; no hosted SQL or customer records accessed.`);
} finally {cleanup();}
