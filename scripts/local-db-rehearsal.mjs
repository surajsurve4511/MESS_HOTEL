/** Restore the verified backup into a new local rehearsal DB; never overwrite an existing DB. */
import { parse } from 'dotenv';
import pg from 'pg';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const s = parse(readFileSync('.env.postgres.local'));
if (!['127.0.0.1','localhost','::1'].includes(s.LOCAL_PG_HOST)) throw Error('Local host required');
const database = `messmaster_rehearsal_${Date.now()}`;
const directory = readFileSync('.local-db/latest-backup','utf8').trim();
const client = new pg.Client({host:s.LOCAL_PG_HOST,port:Number(s.LOCAL_PG_PORT||5432),user:s.LOCAL_PG_USER||'postgres',password:s.LOCAL_PG_PASSWORD,database:'postgres',ssl:false,connectionTimeoutMillis:5000});
await client.connect();
try { await client.query(`CREATE DATABASE "${database}" TEMPLATE template0`); } finally { await client.end(); }
const env = {PATH:process.env.PATH,LANG:'C',PGHOST:s.LOCAL_PG_HOST,PGPORT:s.LOCAL_PG_PORT||'5432',PGUSER:s.LOCAL_PG_USER||'postgres',PGPASSWORD:s.LOCAL_PG_PASSWORD,PGDATABASE:database,PGSSLMODE:'disable'};
const result = spawnSync('/usr/lib/postgresql/18/bin/pg_restore',['--no-password','--exit-on-error','--single-transaction','--dbname',database,`${directory}/messmaster.dump`],{env,encoding:'utf8'});
if(result.status!==0) throw Error('Restore failed. Rehearsal retained for diagnosis; original database unchanged.');
writeFileSync('.local-db/rehearsal.json',JSON.stringify({database,backup:directory},null,2),{mode:0o600});
console.log(`Backup successfully restored into ${database}. Original messmaster unchanged.`);
