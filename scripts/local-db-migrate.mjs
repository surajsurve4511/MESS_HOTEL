/** Rehearse immutable early migrations on the restored local copy only. */
import pg from 'pg';
import { parse } from 'dotenv';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const s = parse(readFileSync('.env.postgres.local'));
if (!['127.0.0.1','localhost','::1'].includes(s.LOCAL_PG_HOST)) throw Error('Local host required');
const { database } = JSON.parse(readFileSync('.local-db/rehearsal.json','utf8'));
if (!/^messmaster_rehearsal_\d+$/.test(database)) throw Error('Expected isolated rehearsal database');
const client = new pg.Client({host:s.LOCAL_PG_HOST,port:Number(s.LOCAL_PG_PORT||5432),user:s.LOCAL_PG_USER||'postgres',password:s.LOCAL_PG_PASSWORD,database,ssl:false,connectionTimeoutMillis:5000});
const files = ['add_org_type.sql','restaurant_tables.sql','001_add_task_credits.sql','002_enable_rls.sql','003a_schema_changes.sql','003_safe_order_creation.sql','003b_functions.sql','004a_confirmation_schema.sql','004b_rpc_defer_kot.sql', ...readdirSync('database/migrations').filter(name => /^\d{3}_/.test(name) && Number(name.slice(0,3))>=5).sort()];
await client.connect();
const evidence = {database, applied:[], blocked:null};
try {
  await client.query('CREATE SCHEMA IF NOT EXISTS local_development');
  await client.query('CREATE TABLE IF NOT EXISTS local_development.migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  if (!(await client.query("SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime'")).rows.length) await client.query('CREATE PUBLICATION supabase_realtime');
  for (const name of files) {
    const sql=readFileSync(`database/migrations/${name}`,'utf8');
    const hash=createHash('sha256').update(sql).digest('hex');
    const existing=await client.query('SELECT sha256 FROM local_development.migrations WHERE name=$1',[name]);
    if(existing.rows.length){if(existing.rows[0].sha256!==hash)throw Error(`Changed historical migration: ${name}`);continue;}
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'");
      await client.query(sql);
      await client.query('INSERT INTO local_development.migrations(name,sha256) VALUES($1,$2)',[name,hash]);
      await client.query('COMMIT');
      evidence.applied.push(name);console.log(`Rehearsed ${name}`);
    } catch(error) {
      await client.query('ROLLBACK');
      evidence.blocked={migration:name,code:error.code,message:error.message};
      console.log(`Rehearsal stopped at ${name}: ${error.code} ${error.message}`);process.exitCode=1;break;
    }
  }
  evidence.tables=(await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'")).rows[0].count;
  evidence.authSchemaPresent=(await client.query("SELECT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='auth') AS present")).rows[0].present;
  writeFileSync('.local-db/migration-rehearsal.json',JSON.stringify(evidence,null,2),{mode:0o600});
} finally {await client.end();}
