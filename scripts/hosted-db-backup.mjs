/** Read-only hosted backup; credentials stay in the child environment and private archive. */
import { readFileSync, mkdirSync, chmodSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parse } from 'dotenv';

const config = parse(readFileSync('apps/api/.env'));
const project = new URL(config.SUPABASE_URL).hostname.split('.')[0];
const requested = process.argv.find(value => value.startsWith('--project='))?.slice(10);
const database = new URL(config.DATABASE_URL);
if (requested !== project || !database.hostname.endsWith('.supabase.com')
  || !(database.hostname.includes(project) || decodeURIComponent(database.username).includes(project))) {
  throw Error('Explicit matching project and Supabase database required.');
}
const directory = resolve('.local-db', `hosted-${project}-${new Date().toISOString().replaceAll(':', '-')}`);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const env = { PATH: process.env.PATH, LANG: 'C', PGHOST: database.hostname,
  PGPORT: database.port || '5432', PGUSER: decodeURIComponent(database.username),
  PGPASSWORD: decodeURIComponent(database.password), PGDATABASE: database.pathname.slice(1),
  PGSSLMODE: 'verify-full', PGSSLROOTCERT: resolve('prod-ca-2021.crt'), PGCONNECT_TIMEOUT: '15' };
const archive = `${directory}/database.dump`;
const backup = spawnSync('pg_dump', ['--no-password', '--format=custom', '--file', archive],
  { env, encoding: 'utf8', timeout: 300_000 });
if (backup.status !== 0) throw Error('Hosted backup failed; no remote changes made.');
chmodSync(archive, 0o600);
const catalogue = spawnSync('pg_restore', ['--list', archive], { encoding: 'utf8', timeout: 30_000 });
if (catalogue.status !== 0) throw Error('Backup catalogue validation failed.');
const bytes = readFileSync(archive);
const manifest = { project, createdAt: new Date().toISOString(), archive: 'database.dump',
  bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
  catalogueEntries: catalogue.stdout.split('\n').filter(line => line && !line.startsWith(';')).length,
  restoreRehearsed: false, storageFilesIncluded: false,
  note: 'Logical database archive; remote Auth configuration, credentials and Storage object bytes are separate.' };
writeFileSync(`${directory}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
writeFileSync('.local-db/latest-hosted-backup', directory, { mode: 0o600 });
console.log(JSON.stringify({ directory, ...manifest }));
