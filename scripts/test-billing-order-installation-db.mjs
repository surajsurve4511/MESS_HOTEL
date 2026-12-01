/** Disposable PostgreSQL migration-guard regression checks; no hosted connection. Codex, 2026-10-13. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import assert from 'node:assert/strict';
import { billingOrderCatalogAssertion } from '../apps/api/scripts/billingOrderInstallation.mjs';
import { billingOrderCatalogQuery } from '../apps/api/scripts/billingOrderRollout.mjs';
const binaries=['/usr/lib/postgresql/18/bin','/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(root=>existsSync(root+'/initdb'));
if(!binaries)throw Error('Native PostgreSQL binaries unavailable');
const dir=mkdtempSync('/tmp/mess-numbered-guard-'), cluster=dir+'/cluster', socket=dir+'/socket';mkdirSync(socket,{mode:0o700});
const env={PATH:process.env.PATH,LANG:'C',PGHOST:socket,PGPORT:'55461',PGDATABASE:'postgres',PGUSER:userInfo().username,PGPASSWORD:'',PGSSLMODE:'disable',PGCONNECT_TIMEOUT:'5'};
function command(binary,args,input){const r=spawnSync(binaries+'/'+binary,args,{env,input,encoding:'utf8',timeout:20000});if(r.status!==0)throw Error(r.stderr||r.error?.message||binary+' failed');return r.stdout.trim();}
const sql=input=>command('psql',['-X','--no-password','--quiet','--tuples-only','--no-align','--set=ON_ERROR_STOP=1'],input);
const quoted=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
const query=billingOrderCatalogQuery.trim().replace(/;$/,'');
function guard(actual,expected,phase='result'){return billingOrderCatalogAssertion(expected,phase).replace(query,'SELECT '+quoted(actual));}
const before={tables:[{name:'orders',columns:[{name:'b',type:'uuid'},{name:'a',type:'text'}],keys:[{kind:'p',columns:['mess','actor','request']}],foreignKeys:[{columns:['mess'],target:'messes'},{columns:['order'],target:'orders'}],publications:['b','a']}],functions:[{name:'b',source:"quote ' \\ $installation_guard$",config:['search_path=pg_catalog']},{name:'a',source:'body'}],eventTriggers:[{name:'hook',tags:['ALTER TABLE','CREATE FUNCTION']}]};
const reordered=structuredClone(before);reordered.functions.reverse();reordered.tables[0].columns.reverse();reordered.tables[0].foreignKeys.reverse();reordered.tables[0].publications.reverse();reordered.eventTriggers[0].tags.reverse();
try{
 command('initdb',['-D',cluster,'--auth=trust','--no-locale','--encoding=UTF8']);
 command('pg_ctl',['-D',cluster,'-l',dir+'/postgres.log','-o',`-k ${socket} -p 55461 -c listen_addresses='' -c shared_buffers=16MB -c max_connections=5 -c fsync=off -c synchronous_commit=off -c autovacuum=off`,'--wait','--timeout=10','start']);
 sql('BEGIN;'+guard(reordered,before)+'ROLLBACK;');console.log('PASS: unordered nested catalogs normalize equally, including quoted function source');
 for(const [label,mutate] of [['source',c=>c.functions[0].source+=' drift'],['privilege',c=>c.tables[0].servicePrivileges=true],['duplicate object',c=>c.functions.push(c.functions[0])],['composite key order',c=>c.tables[0].keys[0].columns.reverse()],['removed field',c=>delete c.tables[0].columns]]){
  const changed=structuredClone(before);mutate(changed);
  assert.throws(()=>sql('BEGIN; CREATE TABLE public.guard_must_rollback(id int);'+guard(changed,before)+'COMMIT;'),/BILLING_ORDER_RESULT_CATALOG_CHANGED/);
  assert.equal(sql("SELECT to_regclass('public.guard_must_rollback') IS NULL;"),'t');console.log('PASS: '+label+' mismatch rolls back preceding DDL before commit');
 }
 sql('BEGIN; CREATE TABLE public.guard_rehearsal(id int);'+guard(reordered,before)+'ROLLBACK;');assert.equal(sql("SELECT to_regclass('public.guard_rehearsal') IS NULL;"),'t');console.log('PASS: successful guarded rehearsal rolls back DDL');
 sql('BEGIN; CREATE TABLE public.guard_install(id int);'+guard(reordered,before)+'COMMIT;');assert.equal(sql("SELECT to_regclass('public.guard_install') IS NOT NULL;"),'t');console.log('PASS: successful guard permits commit only after validation in disposable local database');
 console.log('PASS: 8 native guard checks');
}finally{
 if(existsSync(cluster+'/postmaster.pid'))command('pg_ctl',['-D',cluster,'--wait','--timeout=10','--mode=fast','stop']);
 rmSync(dir,{recursive:true,force:true});
}
