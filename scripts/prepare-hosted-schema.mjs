/** Export the tested local application schema for review; never connects to or resets hosting. */
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parse } from 'dotenv';

const settings = parse(readFileSync('.env.postgres.local'));
const { database } = JSON.parse(readFileSync('.local-db/rehearsal.json', 'utf8'));
if (!['127.0.0.1', 'localhost', '::1'].includes(settings.LOCAL_PG_HOST)
  || !/^messmaster_rehearsal_\d+$/.test(database)) throw Error('Isolated local rehearsal required.');
const directory = resolve('.local-db/hosted-preparation');
mkdirSync(directory, { recursive: true, mode: 0o700 });
const path = `${directory}/public-schema.sql`;
const result = spawnSync('pg_dump', ['--no-password', '--schema-only', '--schema=public',
  '--no-owner', '--file', path], { encoding: 'utf8', timeout: 120_000, env: {
  PATH: process.env.PATH, LANG: 'C', PGHOST: settings.LOCAL_PG_HOST,
  PGPORT: settings.LOCAL_PG_PORT || '5432', PGUSER: settings.LOCAL_PG_USER || 'postgres',
  PGPASSWORD: settings.LOCAL_PG_PASSWORD, PGDATABASE: database, PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5',
} });
if (result.status !== 0) throw Error('Local schema export failed; no remote changes made.');
chmodSync(path, 0o600);
const sql = readFileSync(path, 'utf8').replaceAll('public.uuid_generate_v4()', 'extensions.uuid_generate_v4()');
writeFileSync(path, sql, { mode: 0o600 });
// psql --single-transaction executes this entire replacement atomically.
// Preserve only existing operator identities; never infer/promote a new administrator.
const reset = `SET lock_timeout='10s';
SET statement_timeout='120s';
CREATE TEMP TABLE retained_hosted_operators ON COMMIT DROP AS
 SELECT p.id,o.approval_status FROM public.profiles p
 JOIN auth.users u ON u.id=p.id JOIN public.organizations o ON o.id=p.org_id
 WHERE p.is_super_admin=true AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL;
DO $$ BEGIN IF (SELECT count(*) FROM retained_hosted_operators)<>1 THEN
 RAISE EXCEPTION 'Expected exactly one existing confirmed operator'; END IF; END $$;
DROP SCHEMA public CASCADE;
${sql}
DO $$ DECLARE operator record; BEGIN
 FOR operator IN SELECT * FROM retained_hosted_operators LOOP
  PERFORM public.bootstrap_owner_workspace(operator.id);
  UPDATE public.profiles SET is_super_admin=true WHERE id=operator.id;
  UPDATE public.organizations SET approval_status=operator.approval_status
   WHERE id=(SELECT org_id FROM public.profiles WHERE id=operator.id);
 END LOOP;
 IF (SELECT count(*) FROM public.profiles WHERE is_super_admin=true)<>1 THEN
  RAISE EXCEPTION 'Operator recovery failed'; END IF;
END $$;
NOTIFY pgrst,'reload schema';
`;
writeFileSync(`${directory}/reset.sql`, reset, { mode: 0o600 });
const manifest = { createdAt: new Date().toISOString(), sourceDatabase: database,
  sha256: createHash('sha256').update(sql).digest('hex'), dataIncluded: false,
  resetSha256: createHash('sha256').update(reset).digest('hex'),
  remoteChanges: false, readyToApply: false,
  localRoleReferences: [...new Set(sql.match(/\bmess_local_[a-z_]+\b/g) ?? [])],
  reviewRequired: ['Managed Auth/Storage dependencies and custom Auth triggers',
    'Extension placement, ownership, grants and RLS', 'Required non-business configuration rows',
    'Fresh restore rehearsal and schema comparison', 'Current hosted backup restore rehearsal',
    'Hosted reset dependency inventory and transactional rollback plan'] };
writeFileSync(`${directory}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ path, ...manifest }));
