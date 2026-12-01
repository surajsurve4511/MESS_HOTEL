import pg from 'pg';
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {localConfig} from './local-services-config.mjs';
const c=localConfig();const client=new pg.Client(c.connection);await client.connect();
try{
 await client.query('BEGIN');
 for(const [role,options] of [['anon','NOLOGIN'],['authenticated','NOLOGIN'],['service_role','NOLOGIN BYPASSRLS']]){
  const r=await client.query('SELECT rolcanlogin,rolbypassrls FROM pg_roles WHERE rolname=$1',[role]);
  if(!r.rows.length)await client.query(`CREATE ROLE ${role} ${options}`);
  else if(r.rows[0].rolcanlogin||r.rows[0].rolbypassrls!==(role==='service_role'))throw Error(`Existing incompatible role ${role}; refusing changes`);
 }
 for(const [name,password] of [['mess_local_auth',c.secrets.auth],['mess_local_rest',c.secrets.rest]]){
  const r=await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[name]);
  if(!r.rows.length)await client.query(`CREATE ROLE ${name} LOGIN NOINHERIT PASSWORD '${password}'`);
 }
 await client.query('GRANT anon,authenticated,service_role TO mess_local_rest');
 await client.query(`GRANT CONNECT ON DATABASE "${c.database}" TO mess_local_auth,mess_local_rest`);
 await client.query('CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION mess_local_auth');
 await client.query(`ALTER ROLE mess_local_auth IN DATABASE "${c.database}" SET search_path=auth,public`);
 await client.query('GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role');
 await client.query('GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role');
 await client.query('COMMIT');
}catch(e){await client.query('ROLLBACK');throw e;}finally{await client.end();}
const r=spawnSync('.local-db/services/auth/auth',['migrate'],{env:c.authEnv,encoding:'utf8'});
writeFileSync('.local-db/auth-migration.log',(r.stdout||'')+(r.stderr||''),{mode:0o600});
if(r.status!==0)throw Error('Auth migration failed; private log retained in .local-db/auth-migration.log');
console.log('Real Supabase Auth schema initialized on the rehearsal database.');
