/** Read-only hosted reset inventory. Never prints identities or credentials. */
import pg from 'pg';
import { parse } from 'dotenv';
import { readFileSync, writeFileSync } from 'node:fs';
const env = parse(readFileSync('apps/api/.env'));
const url = new URL(env.DATABASE_URL);
if (!url.username.includes('axhuylprunsmngrmknwp')) throw Error('Unexpected hosted project');
const db = new pg.Client({host:url.hostname, port:Number(url.port || 5432),
  connectionTimeoutMillis:10000, query_timeout:15000,
  user:decodeURIComponent(url.username), password:decodeURIComponent(url.password), database:url.pathname.slice(1),
  ssl:{rejectUnauthorized:true,ca:readFileSync('prod-ca-2021.crt','utf8')}});
try {
  await db.connect();
  await db.query('BEGIN READ ONLY');
  const report = {};
  report.extensions = (await db.query(`SELECT e.extname,n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace ORDER BY 1`)).rows;
  report.externalTriggers = (await db.query(`SELECT n.nspname,t.relname,g.tgname,p.proname,pn.nspname function_schema FROM pg_trigger g JOIN pg_class t ON t.oid=g.tgrelid JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_proc p ON p.oid=g.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace WHERE NOT g.tgisinternal AND n.nspname <> 'public' AND pn.nspname='public'`)).rows;
  report.externalForeignKeys = (await db.query(`SELECT n.nspname,c.relname,k.conname FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_class r ON r.oid=k.confrelid JOIN pg_namespace rn ON rn.oid=r.relnamespace WHERE k.contype='f' AND rn.nspname='public' AND n.nspname<>'public'`)).rows;
  report.accounts = (await db.query(`SELECT count(*) total,count(*) FILTER(WHERE u.email_confirmed_at IS NOT NULL) confirmed,count(*) FILTER(WHERE p.is_super_admin) administrators,count(*) FILTER(WHERE p.id IS NULL) missing_profiles FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id`)).rows[0];
  const browser = parse(readFileSync('.env.browser.local'));
  report.savedTestAccount = (await db.query(`SELECT count(*)::int matches,
    coalesce(bool_or(p.is_super_admin),false) administrator
    FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id WHERE lower(u.email)=lower($1)`,[browser.E2E_EMAIL || ''])).rows[0];
  report.testWorkspace = (await db.query(`SELECT s.product_id,s.status,
    round(extract(epoch from(s.current_period_end-s.trial_started_at))/86400) trial_days,
    (SELECT count(*)::int FROM public.messes m WHERE m.org_id=p.org_id) locations
    FROM public.profiles p JOIN auth.users u ON u.id=p.id
    LEFT JOIN public.product_subscriptions s ON s.org_id=p.org_id WHERE lower(u.email)=lower($1)`,[browser.E2E_EMAIL || ''])).rows;
  await db.query('ROLLBACK');
  writeFileSync('.local-db/hosted-dependencies.json', JSON.stringify(report,null,2),{mode:0o600});
  console.log(JSON.stringify(report,null,2));
} catch(error) { console.error('Hosted inventory failed:',error.code || 'connection/query error'); process.exitCode=1; }
finally { await db.end(); }
