/** Isolated PostgreSQL refund integrity and concurrency tests; no hosted data. Codex, 2026-10-14. */
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
const binaries = ['/usr/lib/postgresql/18/bin','/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir,'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');
const directory=mkdtempSync('/tmp/hospitalityos-refunds-'),cluster=path.join(directory,'cluster'),socket=path.join(directory,'socket');
mkdirSync(socket,{mode:0o700});
const env={PATH:process.env.PATH,LANG:'C',PGHOST:socket,PGPORT:'55461',PGDATABASE:'postgres',PGUSER:userInfo().username,PGPASSWORD:'',PGSSLMODE:'disable',PGOPTIONS:'-c statement_timeout=10000 -c lock_timeout=5000'};
/** Execute isolated binaries with no inherited database credentials. */
function command(name,args,input) {
 const r=spawnSync(path.join(binaries,name),args,{env,input,encoding:'utf8',timeout:20000});
 if(r.error||r.status!==0)throw Error(r.stderr||r.error?.message||'Native command failed');
 return r.stdout.trim();
}
const args=['-X','--no-password','--quiet','--tuples-only','--no-align','--set=ON_ERROR_STOP=1'];
const sql=input=>command('psql',args,input);
let checks=0;
/** Assert a SQL-visible outcome. */
function check(input,want,label){if(sql(input)!==want)throw Error(label);checks++;console.log(`PASS: ${label}`);}
/** Rejected operations must have no transaction effects. */
function rejects(input,code){try{sql(input);}catch(e){if(e.message.includes(code)){checks++;console.log(`PASS: ${code}`);return;}throw e;}throw Error(`Expected ${code}`);}
/** Start real competing sessions to prove serialization, not a mocked query sequence. */
function concurrent(input){return new Promise((resolve,reject)=>{const child=spawn(path.join(binaries,'psql'),args,{env});let out='',err='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);child.on('error',reject);child.on('exit',code=>code===0?resolve(out.trim()):reject(Error(err)));child.stdin.end(input);});}

const id=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const org=id(1),owner=id(2),manager=id(3),site=id(4),bill=id(5),contract=id(6),role=id(7);
const assurance=()=>({actorId:owner,verifiedAt:new Date(Date.now()-10000).toISOString(),expiresAt:new Date(Date.now()+890000).toISOString()});
const input=(key,refund,action='request',version=null,amount=30000,patch={})=>({key:id(key),invoiceId:bill,refundId:id(refund),action,amountPaise:amount,reason:'Synthetic refund review',expectedVersion:version,expected:null,method:null,reference:null,evidence:null,occurredAt:null,recipientConfirmed:false,exceptionReason:null,...patch});
const call=(value,actor=owner,evidence=assurance())=>`SELECT public.transition_member_refund('${org}','${actor}','${JSON.stringify(value)}'::jsonb,${evidence?`'${JSON.stringify(evidence)}'::jsonb`:'NULL'});`;
const amounts=()=>JSON.parse(sql(`SELECT public.member_refund_amounts('${bill}');`));
const expected=()=>{const a=amounts();return Object.fromEntries(['billedPaise','paidPaise','creditPaise','returnedPaise','reservedPaise'].map(k=>[k,a[k]]));};
const historical=name=>{const source=readFileSync(new URL('../database/migrations/'+name,import.meta.url),'utf8');return source;};
try {
 command('initdb',['-D',cluster,'--auth=trust','--no-locale','--encoding=UTF8']);
 command('pg_ctl',['-D',cluster,'--wait','--timeout=10','-l',path.join(directory,'server.log'),'-o',`-k ${socket} -p 55461 -h ''`,'start']);
 sql(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth;CREATE TABLE auth.users(id UUID PRIMARY KEY,email TEXT,email_confirmed_at TIMESTAMPTZ,deleted_at TIMESTAMPTZ,banned_until TIMESTAMPTZ);
 CREATE TABLE organizations(id UUID PRIMARY KEY,owner_id UUID,approval_status TEXT);
 CREATE TABLE profiles(id UUID PRIMARY KEY,org_id UUID);
 CREATE TABLE messes(id UUID PRIMARY KEY,org_id UUID,is_active BOOLEAN,lifecycle_state TEXT);
 CREATE TABLE roles(id UUID PRIMARY KEY,org_id UUID,is_system BOOLEAN,name TEXT);
 CREATE TABLE user_mess_roles(user_id UUID,mess_id UUID,role_id UUID);
 CREATE TABLE product_subscriptions(org_id UUID,product_id TEXT,status TEXT,current_period_end TIMESTAMPTZ);
 CREATE TABLE invoices(id UUID PRIMARY KEY,mess_id UUID,amount_due NUMERIC);
 CREATE TABLE payments(id UUID PRIMARY KEY,invoice_id UUID,amount NUMERIC,method TEXT);
 CREATE TABLE member_invoice_credit_notes(id UUID PRIMARY KEY,invoice_id UUID,amount_paise BIGINT);
 CREATE TABLE member_fixed_contracts(id UUID PRIMARY KEY,invoice_id UUID,org_id UUID);
 CREATE TABLE member_contract_cancellations(contract_id UUID,effective_on DATE);
 INSERT INTO organizations VALUES('${org}','${owner}','active');
 INSERT INTO profiles VALUES('${owner}','${org}'),('${manager}','${org}'),('${id(90)}','${id(91)}');
 INSERT INTO auth.users VALUES('${owner}','owner@example.invalid',now(),NULL,NULL),('${manager}','manager@example.invalid',now(),NULL,NULL),('${id(90)}','foreign@example.invalid',now(),NULL,NULL);
 INSERT INTO messes VALUES('${site}','${org}',true,'active');
 INSERT INTO roles VALUES('${role}','${org}',false,'manager');INSERT INTO user_mess_roles VALUES('${manager}','${site}','${role}');
 INSERT INTO product_subscriptions VALUES('${org}','mess','trial',now()+interval '1 day');
 INSERT INTO invoices VALUES('${bill}','${site}',3000);
 INSERT INTO payments VALUES('${id(8)}','${bill}',3000,'upi');
 INSERT INTO member_invoice_credit_notes VALUES('${id(9)}','${bill}',50000);
 INSERT INTO member_fixed_contracts VALUES('${contract}','${bill}','${org}');INSERT INTO member_contract_cancellations VALUES('${contract}',CURRENT_DATE-1);`);
 const receipt=historical('024_member_collections.sql').match(/CREATE FUNCTION public.reject_receipt_mutation\(\)[\s\S]*?END; \$\$;/)[0];
 const baseline=historical('028_cancelled_contract_credit_notes.sql').match(/CREATE FUNCTION public.member_invoice_amounts\(p_invoice UUID\)[\s\S]*?END; \$\$;/)[0];
 sql(receipt+baseline);
 sql(readFileSync(new URL('../database/proposals/member_refunds.sql',import.meta.url),'utf8'));
 check("SELECT has_function_privilege('anon','public.transition_member_refund(uuid,uuid,jsonb,jsonb)','EXECUTE');",'f','browser cannot invoke refund writes');
 check("SELECT has_table_privilege('service_role','public.member_refund_events','INSERT');",'f','service cannot bypass event function');
 sql(call(input(20,21),manager,null));check(`SELECT state FROM member_refund_events;`,'requested','manager request is not a reservation');
 rejects(call(input(22,21,'approve',1,30000,{expected:expected()}),manager),'REFUND_ACCESS_DENIED');
 rejects(call(input(22,21,'approve',1,30000,{expected:expected()}),owner,null),'REFUND_MFA_REQUIRED');
 const approved=input(22,21,'approve',1,30000,{expected:expected()});sql(call(approved));sql(call(approved));
 check(`SELECT count(*) FROM member_refund_events WHERE request_key='${id(22)}';`,'1','approval exact retry posts once');
 check(`SELECT public.member_refund_amounts('${bill}')->>'reservedPaise';`,'30000','approval reserves exact amount');
 rejects(call({...approved,reason:'Changed saved reason'}),'IDEMPOTENCY_CONFLICT');
 sql(call(input(23,24,'request',null,25000),owner));rejects(call(input(25,24,'approve',1,25000,{expected:expected()})),'REFUND_EXCEEDS_AVAILABLE');
 sql(call(input(26,21,'dispatch',2,30000,{method:'upi',evidence:'Manual attempt authorized before external transfer'})));
 check(`SELECT public.member_refund_amounts('${bill}')->>'reservedPaise';`,'30000','dispatch retains reservation');
 rejects(call(input(27,21,'withdraw',3,30000,{evidence:'Uncertain bank transfer outcome'})),'REFUND_STATE_CONFLICT');
 const returned=input(28,21,'return',3,30000,{method:'upi',reference:'SYNTHETIC-RETURN',evidence:'Synthetic member confirms receipt',occurredAt:new Date().toISOString(),recipientConfirmed:true});
 sql(call(returned));sql(call(returned));check(`SELECT public.member_refund_amounts('${bill}')->>'memberCreditPaise';`,'20000','completed return reduces owed liability');
 check(`SELECT public.member_refund_amounts('${bill}')->>'reservedPaise';`,'0','return consumes reservation once');
 check(`SELECT count(*) FROM payments;`,'1','original received receipt retained');
 rejects(`DELETE FROM member_refund_events;`,'RECEIPT_IMMUTABLE');
 rejects(`UPDATE member_refund_cases SET amount_paise=1;`,'RECEIPT_IMMUTABLE');
 sql(call(input(30,31,'request',null,20000)));sql(call(input(32,31,'approve',1,20000,{expected:expected()})));
 sql(call(input(33,31,'dispatch',2,20000,{method:'upi',evidence:'Synthetic external transfer attempt'})));
 sql(call(input(34,31,'reconcile_failure',3,20000,{evidence:'Statement confirms no successful return'})));
 check(`SELECT public.member_refund_amounts('${bill}')->>'availableRefundPaise';`,'20000','reconciled non-return releases reserve but preserves liability');
 // Competing requests cannot reserve the final amount twice.
 sql(call(input(40,41,'request',null,20000)));sql(call(input(42,43,'request',null,20000)));
 const snapshot=expected();const race=await Promise.allSettled([concurrent(call(input(44,41,'approve',1,20000,{expected:snapshot}))),concurrent(call(input(45,43,'approve',1,20000,{expected:snapshot})))]);
 if(race.filter(r=>r.status==='fulfilled').length!==1)throw Error('Competing reservations both succeeded');checks++;console.log('PASS: concurrent final liability reservation permits one');
 check(`SELECT public.member_refund_amounts('${bill}')->>'reservedPaise';`,'20000','concurrent reserved sum bounded');
 check(`SELECT public.member_invoice_refund_blocked('${bill}');`,'t','unresolved refunds block closure');
 rejects(call(input(50,51),id(90),null),'REFUND_ACCESS_DENIED');
 rejects(`SET ROLE authenticated; SELECT * FROM member_refund_events;`,'permission denied');
 const page=JSON.parse(sql(`SELECT public.read_member_refunds('${org}','${owner}','${bill}',1);`));
 if(page.total!==5||page.amounts.returnedPaise!==30000)throw Error('Read totals wrong');checks++;console.log('PASS: page and all-invoice totals agree');
 sql("CREATE FUNCTION reject_refund_event() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'LEDGER_UNAVAILABLE'; END;$$; CREATE TRIGGER forced_failure BEFORE INSERT ON member_refund_events FOR EACH ROW EXECUTE FUNCTION reject_refund_event();");
 rejects(call(input(60,61)),'LEDGER_UNAVAILABLE');check(`SELECT count(*) FROM member_refund_cases WHERE id='${id(61)}';`,'0','failed event rolls back new case');
 console.log(`Member refund database checks passed: ${checks}.`);
} finally {
 if(existsSync(path.join(cluster,'postmaster.pid')))command('pg_ctl',['-D',cluster,'--wait','--timeout=10','--mode=fast','stop']);
 rmSync(directory,{recursive:true,force:true});
}
