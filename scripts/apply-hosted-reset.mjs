/** Apply only the explicitly selected, backed-up and successfully rehearsed hosted reset. */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { atomicResetSql } from './hosted-reset-sql.mjs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import pg from 'pg';

const project = 'axhuylprunsmngrmknwp';
if (!process.argv.includes(`--project=${project}`) || !process.argv.includes('--apply-rehearsed-reset')) {
  throw Error('Explicit project and --apply-rehearsed-reset are required');
}
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const backup = readFileSync('.local-db/latest-hosted-backup','utf8').trim();
const manifest = JSON.parse(readFileSync(`${backup}/manifest.json`));
const rehearsal = JSON.parse(readFileSync('.local-db/hosted-reset-rehearsal.json'));
const reset = resolve('.local-db/hosted-preparation/reset.sql');
if (manifest.project !== project || Date.now()-Date.parse(manifest.createdAt)>3_600_000 ||
  hash(`${backup}/database.dump`) !== manifest.sha256 || rehearsal.backupSha256 !== manifest.sha256 ||
  !rehearsal.backupRestored || !rehearsal.replacementRestored || !rehearsal.operatorPreserved ||
  rehearsal.executionMode !== 'single-server-request' || !rehearsal.rollbackVerified ||
  rehearsal.resetSha256 !== hash(reset)) throw Error('Fresh backup and matching successful rehearsal required');
const env = parse(readFileSync('apps/api/.env'));
const url = new URL(env.DATABASE_URL);
if (!decodeURIComponent(url.username).endsWith(`.${project}`) || new URL(env.SUPABASE_URL).hostname !== `${project}.supabase.co`) throw Error('Hosted project mismatch');
const connection = {host:url.hostname,port:Number(url.port||5432),user:decodeURIComponent(url.username),
  password:decodeURIComponent(url.password),database:url.pathname.slice(1),
  ssl:{rejectUnauthorized:true,ca:readFileSync('prod-ca-2021.crt','utf8')},connectionTimeoutMillis:10000,query_timeout:180000};
const db = new pg.Client(connection);
try {
  await db.connect();
  const external = (await db.query(`SELECT count(*)::int n FROM pg_constraint k
    JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    JOIN pg_class r ON r.oid=k.confrelid JOIN pg_namespace rn ON rn.oid=r.relnamespace
    WHERE k.contype='f' AND rn.nspname='public' AND n.nspname<>'public'`)).rows[0].n;
  const extension = (await db.query("SELECT count(*)::int n FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE n.nspname='public'")).rows[0].n;
  if (external || extension) throw Error('Unexpected managed dependency; reset not applied');
  const before = (await db.query('SELECT count(*)::int n FROM auth.users')).rows[0].n;
  await db.query(atomicResetSql(readFileSync(reset,'utf8')));
  const counts = (await db.query(`SELECT (SELECT count(*)::int FROM auth.users) auth_users,
    (SELECT count(*)::int FROM public.profiles WHERE is_super_admin) administrators,
    (SELECT count(*)::int FROM public.invoices) invoices,
    (SELECT count(*)::int FROM public.organizations) organizations`)).rows[0];
  const evidence = {project,appliedAt:new Date().toISOString(),backupSha256:manifest.sha256,resetSha256:hash(reset),
    counts,identitiesPreserved:counts.auth_users===before,operatorPreserved:counts.administrators===1};
  writeFileSync('.local-db/hosted-reset-applied.json',JSON.stringify(evidence,null,2),{mode:0o600});
  console.log(JSON.stringify(evidence));
  if (!evidence.identitiesPreserved || !evidence.operatorPreserved) throw Error('Post-reset identity verification failed');
} catch(error) {
  try { await db.query('ROLLBACK'); } catch { /* Verify state separately after a connection failure. */ }
  console.error('Hosted reset:',error.code || 'Connection or verification failure; inspect state before retrying');process.exitCode=1;
}
finally {await db.end();}
