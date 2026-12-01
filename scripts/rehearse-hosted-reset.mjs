/** Rehearse hosted application backup and schema replacement on a NEW local database only. */
import pg from 'pg';
import { parse } from 'dotenv';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { atomicResetSql } from './hosted-reset-sql.mjs';

const local = parse(readFileSync('.env.postgres.local'));
if (!['127.0.0.1', 'localhost', '::1'].includes(local.LOCAL_PG_HOST)) throw Error('Loopback database required');
const connection = { host: local.LOCAL_PG_HOST, port: Number(local.LOCAL_PG_PORT || 5432),
  user: local.LOCAL_PG_USER || 'postgres', password: local.LOCAL_PG_PASSWORD, ssl: false };
const backup = readFileSync('.local-db/latest-hosted-backup', 'utf8').trim();
const manifest = JSON.parse(readFileSync(`${backup}/manifest.json`, 'utf8'));
if (createHash('sha256').update(readFileSync(`${backup}/database.dump`)).digest('hex') !== manifest.sha256) throw Error('Backup hash mismatch');
const database = `mess_hosted_reset_${Date.now()}`;
const admin = new pg.Client({ ...connection, database: 'postgres' });
await admin.connect();
try { await admin.query(`CREATE DATABASE "${database}" TEMPLATE template0`); } finally { await admin.end(); }
const client = new pg.Client({ ...connection, database });
await client.connect();
const evidence = { database, backupSha256: manifest.sha256, backupRestored: false, replacementRestored: false };
const env = { PATH: process.env.PATH, LANG: 'C', PGHOST: connection.host, PGPORT: String(connection.port),
  PGUSER: connection.user, PGPASSWORD: connection.password, PGDATABASE: database, PGSSLMODE: 'disable' };
try {
  await client.query('CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE EXTENSION "uuid-ossp" SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions');
  const restored = spawnSync('pg_restore', ['--no-password', '--exit-on-error', '--single-transaction',
    '--no-owner', '--no-acl', '--no-publications', '--no-subscriptions', '--schema=public', '--schema=auth',
    '--dbname', database, `${backup}/database.dump`], { env, encoding: 'utf8', timeout: 120_000 });
  writeFileSync('.local-db/hosted-backup-restore.log', restored.stderr || '', { mode: 0o600 });
  if (restored.status !== 0) throw Error('Backup restore failed; inspect private hosted-backup-restore.log');
  evidence.backupRestored = true;
  evidence.before = (await client.query('SELECT (SELECT count(*) FROM public.organizations) organizations, (SELECT count(*) FROM auth.users) auth_users')).rows[0];
  const accounts = (await client.query('SELECT u.id,coalesce(p.is_super_admin,false) is_admin FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id ORDER BY u.created_at')).rows;
  // The rehearsal tests only application replacement. No hosted mutation is performed here.
  await client.query(atomicResetSql(readFileSync('.local-db/hosted-preparation/reset.sql','utf8')));
  evidence.executionMode = 'single-server-request';
  evidence.replacementRestored = true;
  evidence.after = (await client.query('SELECT (SELECT count(*) FROM public.organizations) organizations, (SELECT count(*) FROM auth.users) auth_users')).rows[0];
  evidence.operatorPreserved = (await client.query('SELECT count(*)::int n FROM public.profiles WHERE is_super_admin=true')).rows[0].n === 1;
  if (!evidence.operatorPreserved || evidence.after.auth_users !== evidence.before.auth_users) throw Error('Identity preservation failed');
  evidence.resetSha256 = createHash('sha256').update(readFileSync('.local-db/hosted-preparation/reset.sql')).digest('hex');
  const originalSchema = (await client.query("SELECT oid FROM pg_namespace WHERE nspname='public'")).rows[0].oid;
  try {
    const failing = atomicResetSql(readFileSync('.local-db/hosted-preparation/reset.sql','utf8')).replace(/COMMIT;$/, 'SELECT 1/0; COMMIT;');
    await client.query(failing);
    throw Error('Expected injected transaction failure');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code !== '22012') throw error;
  }
  evidence.rollbackVerified = (await client.query("SELECT oid FROM pg_namespace WHERE nspname='public'")).rows[0].oid === originalSchema;
  if (!evidence.rollbackVerified) throw Error('Failed replacement did not preserve original schema');
  // Exercise real onboarding in rolled-back transactions without publishing account metadata.
  evidence.accountBootstrap = [];
  for (const { id, is_admin } of accounts) {
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE service_role');
      await client.query('SELECT public.bootstrap_owner_workspace($1)', [id]);
      evidence.accountBootstrap.push({ passed: true, existingAdministrator: is_admin });
    } catch (error) {
      evidence.accountBootstrap.push({ passed: false, existingAdministrator: is_admin, code: error.code,
        reason: ['BUSINESS_SETUP_REQUIRED','INVITATION_REQUIRED','VERIFIED_IDENTITY_REQUIRED'].includes(error.message) ? error.message : 'Inspect schema permissions or dependencies' });
    } finally { await client.query('ROLLBACK'); }
  }
  console.log(JSON.stringify(evidence));
} finally {
  writeFileSync('.local-db/hosted-reset-rehearsal.json', JSON.stringify(evidence, null, 2), { mode: 0o600 });
  await client.end();
}
