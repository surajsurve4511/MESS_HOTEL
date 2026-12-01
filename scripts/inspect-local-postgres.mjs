/** Read-only local catalogue inspection. Never reads hosted application configuration. */
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import pg from 'pg';

const settings = parse(readFileSync('.env.postgres.local'));
const host = settings.LOCAL_PG_HOST || '127.0.0.1';
if (!['127.0.0.1', 'localhost', '::1', '/var/run/postgresql'].includes(host)) {
  throw new Error('LOCAL_PG_HOST must be a loopback host or /var/run/postgresql.');
}
const port = Number(settings.LOCAL_PG_PORT || 5432);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid LOCAL_PG_PORT.');
if (!settings.LOCAL_PG_PASSWORD) throw new Error('Enter LOCAL_PG_PASSWORD in .env.postgres.local first.');
const config = {
  host, port, user: settings.LOCAL_PG_USER || 'postgres',
  password: settings.LOCAL_PG_PASSWORD, database: settings.LOCAL_PG_DATABASE || 'postgres',
  ssl: false, connectionTimeoutMillis: 5000, query_timeout: 10000,
  options: '-c default_transaction_read_only=on -c statement_timeout=10000',
  application_name: 'hospitalityos-local-readonly-inspection',
};
async function inspect(database, query) {
  const client = new pg.Client({ ...config, database });
  try { await client.connect(); return (await client.query(query)).rows; }
  finally { await client.end().catch(() => {}); }
}
try {
  const databases = await inspect(config.database, `SELECT datname AS database,
    pg_get_userbyid(datdba) AS owner, pg_encoding_to_char(encoding) AS encoding,
    datallowconn AS accepts_connections FROM pg_database WHERE NOT datistemplate ORDER BY datname`);
  console.log('Existing local databases (read-only catalogue):');
  console.table(databases);
  for (const row of databases.filter(row => row.accepts_connections)) {
    try {
      const tables = await inspect(row.database, `SELECT schemaname AS schema, tablename AS table
        FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
        ORDER BY schemaname, tablename`);
      console.log(`\n${row.database}: ${tables.length} user tables`);
      console.table(tables);
    } catch (error) {
      console.log(`${row.database}: inspection unavailable (${error.code || 'connection/query error'}).`);
    }
  }
} catch (error) {
  // Never print connection strings, passwords or driver exception objects.
  console.error(`Local PostgreSQL inspection failed (${error.code || 'connection/query error'}). Check the server, port, user and password in .env.postgres.local.`);
  process.exitCode = 1;
}
