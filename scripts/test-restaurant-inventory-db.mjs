/** Isolated PostgreSQL stock integrity and concurrency tests; no hosted data. Codex, 2026-10-14. */
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
const binaries = ['/usr/lib/postgresql/18/bin','/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir,'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');
const directory=mkdtempSync('/tmp/hospitalityos-inventory-'),cluster=path.join(directory,'cluster'),socket=path.join(directory,'socket');
mkdirSync(socket,{mode:0o700});
const env={PATH:process.env.PATH,LANG:'C',PGHOST:socket,PGPORT:'55459',PGDATABASE:'postgres',PGUSER:userInfo().username,PGPASSWORD:'',PGSSLMODE:'disable',PGOPTIONS:'-c statement_timeout=10000 -c lock_timeout=5000'};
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
const org=id(1),otherOrg=id(2),owner=id(3),manager=id(4),waiter=id(5),site=id(6),otherSite=id(7),ingredient=id(8),foreign=id(9),role=id(10);
const move=(request,qty=1,type='in',actor=owner,ing=ingredient,location=site)=>`SELECT public.restaurant_inventory_apply('${location}','${actor}','${ing}','${id(request)}',${qty},'${type}');`;
try {
 command('initdb',['-D',cluster,'--auth=trust','--no-locale','--encoding=UTF8']);
 command('pg_ctl',['-D',cluster,'--wait','--timeout=10','-l',path.join(directory,'server.log'),'-o',`-k ${socket} -p 55459 -h ''`,'start']);
 sql(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE TABLE organizations(id UUID PRIMARY KEY,owner_id UUID,approval_status TEXT);
 CREATE TABLE profiles(id UUID PRIMARY KEY,org_id UUID);
 CREATE TABLE messes(id UUID PRIMARY KEY,org_id UUID,is_active BOOLEAN,lifecycle_state TEXT);
 CREATE TABLE roles(id UUID PRIMARY KEY,org_id UUID,is_system BOOLEAN,name TEXT);
 CREATE TABLE user_mess_roles(user_id UUID,mess_id UUID,role_id UUID);
 CREATE TABLE product_subscriptions(org_id UUID,product_id TEXT,status TEXT,current_period_end TIMESTAMPTZ);
 CREATE TABLE ingredients(id UUID PRIMARY KEY,org_id UUID,name TEXT,unit TEXT);
 CREATE TABLE mess_inventory(id UUID DEFAULT gen_random_uuid(),mess_id UUID,ingredient_id UUID,current_stock NUMERIC,reorder_threshold NUMERIC DEFAULT 5,last_updated TIMESTAMPTZ,UNIQUE(mess_id,ingredient_id));
 CREATE TABLE inventory_txns(id UUID DEFAULT gen_random_uuid(),source TEXT,location_id UUID,ingredient_id UUID,type TEXT,qty NUMERIC,done_by UUID,reference_id UUID);
 INSERT INTO organizations VALUES('${org}','${owner}','active'),('${otherOrg}','${id(99)}','active');
 INSERT INTO profiles VALUES('${owner}','${org}'),('${manager}','${org}'),('${waiter}','${org}');
 INSERT INTO messes VALUES('${site}','${org}',true,'active'),('${otherSite}','${otherOrg}',true,'active');
 INSERT INTO roles VALUES('${role}','${org}',false,'manager');
 INSERT INTO user_mess_roles VALUES('${manager}','${site}','${role}');
 INSERT INTO product_subscriptions VALUES('${org}','restaurant','trial',now()+interval '1 day');
 INSERT INTO ingredients VALUES('${ingredient}','${org}','Rice','kg'),('${foreign}','${otherOrg}','Salt','kg');`);
 sql(readFileSync(new URL('../database/proposals/restaurant_inventory.sql',import.meta.url),'utf8'));
 check("SELECT has_function_privilege('anon','public.restaurant_inventory_apply(uuid,uuid,uuid,uuid,numeric,text)','EXECUTE');",'f','browser RPC denied');
 check("SELECT has_table_privilege('service_role','public.restaurant_inventory_requests','SELECT');",'f','receipt table not directly exposed');
 sql(move(20,10));check(`SELECT current_stock FROM mess_inventory;`,'10','stock-in stored');
 sql(move(20,10));check('SELECT count(*) FROM inventory_txns;','1','same request records one movement');
 rejects(move(20,11),'INVENTORY_REQUEST_CONFLICT');
 rejects(move(21,11,'out'),'INVENTORY_INSUFFICIENT');
 check('SELECT current_stock FROM mess_inventory;','10','insufficient issue leaves stock intact');
 rejects(move(22,1,'in',waiter),'INVENTORY_DENIED');
 rejects(move(22,1,'in',manager,ingredient,otherSite),'INVENTORY_DENIED');
 rejects(move(22,1,'in',owner,foreign),'INVENTORY_INGREDIENT_MISMATCH');
 rejects(move(22,-1),'INVENTORY_INVALID');rejects(move(22,'0.0001'),'INVENTORY_INVALID');rejects(move(22,"'NaN'"),'INVENTORY_INVALID');
 sql(move(23,1.001,'out',manager));check('SELECT current_stock FROM mess_inventory;','8.999','three-decimal quantity preserved');
 await Promise.all([concurrent(move(30,2)),concurrent(move(31,3))]);
 check('SELECT current_stock FROM mess_inventory;','13.999','concurrent adds are not lost');
 await Promise.all([concurrent(move(32,1)),concurrent(move(32,1))]);
 check('SELECT count(*) FROM inventory_txns WHERE reference_id=\''+id(32)+'\';','1','concurrent identical retry ledger once');
 check('SELECT current_stock FROM mess_inventory;','14.999','concurrent retry stock once');
 sql("CREATE FUNCTION reject_ledger() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'LEDGER_UNAVAILABLE'; END;$$; CREATE TRIGGER reject_ledger BEFORE INSERT ON inventory_txns FOR EACH ROW EXECUTE FUNCTION reject_ledger();");
 rejects(move(40,4),'LEDGER_UNAVAILABLE');
 check('SELECT current_stock FROM mess_inventory;','14.999','failed ledger write rolls back stock');
 check(`SELECT count(*) FROM restaurant_inventory_requests WHERE request_id='${id(40)}';`,'0','failed ledger write leaves no receipt');
 sql('DROP TRIGGER reject_ledger ON inventory_txns;');
 sql(`UPDATE messes SET lifecycle_state='closing' WHERE id='${site}';`);rejects(move(41),'INVENTORY_LOCATION_CLOSED');
 sql(`UPDATE messes SET lifecycle_state='active' WHERE id='${site}'; UPDATE product_subscriptions SET current_period_end=now()-interval '1 day';`);rejects(move(42),'INVENTORY_DENIED');
 console.log(`Restaurant inventory database checks passed: ${checks}.`);
} finally {
 if(existsSync(path.join(cluster,'postmaster.pid')))command('pg_ctl',['-D',cluster,'--wait','--timeout=10','--mode=fast','stop']);
 rmSync(directory,{recursive:true,force:true});
}
