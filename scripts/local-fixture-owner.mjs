/** Seed only the explicitly configured test business in the local rehearsal DB. */
import { parse } from 'dotenv';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { createClient } from '@supabase/supabase-js';
import { localConfig } from './local-services-config.mjs';

const env = parse(readFileSync('.env.browser.local'));
const email = env.E2E_EMAIL?.trim();
const password = env.E2E_PASSWORD;
const businessId = env.E2E_BUSINESS_ID?.trim();
const businessName = env.E2E_BUSINESS_NAME?.trim();
const locationId = env.E2E_LOCATION_ID?.trim();
if (!email || !password || !businessId || !businessName || !locationId)
  throw new Error('Configure E2E_EMAIL, E2E_PASSWORD, E2E_BUSINESS_ID, E2E_BUSINESS_NAME and E2E_LOCATION_ID privately.');
if (env.E2E_BASE_URL !== 'http://127.0.0.1:5173') throw new Error('Local browser target required.');
const c = localConfig(); // Refuses non-loopback DBs and non-rehearsal database names.
const db = new pg.Client(c.connection);
await db.connect();
try {
  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtext('mess-local-owner-fixture'))");
  // Inspect before any Auth or business writes; never reassign an existing owner/location.
  let userId = (await db.query('SELECT id FROM auth.users WHERE lower(email)=lower($1)', [email])).rows[0]?.id;
  const org = (await db.query('SELECT owner_id,name FROM organizations WHERE id=$1 FOR UPDATE', [businessId])).rows[0];
  const location = (await db.query('SELECT org_id FROM messes WHERE id=$1 FOR UPDATE', [locationId])).rows[0];
  if (org && (!userId || org.owner_id !== userId || org.name !== businessName))
    throw new Error('Existing business does not match the configured local test owner/name; refusing to overwrite it.');
  if (location && location.org_id !== businessId) throw new Error('Location belongs to another business; refusing to move it.');
  if (userId) {
    const profile = (await db.query('SELECT org_id FROM profiles WHERE id=$1 FOR UPDATE', [userId])).rows[0];
    if (profile?.org_id && profile.org_id !== businessId) throw new Error('Owner profile belongs to another business.');
  } else {
    const token = jwt.sign({ role: 'service_role', iss: 'supabase' }, c.secrets.jwt, { expiresIn: '5m' });
    const auth = createClient('http://127.0.0.1:54321', token, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await auth.auth.admin.createUser({ email, password, email_confirm: true,
      user_metadata: { name: `${businessName} Owner` } });
    if (error) throw new Error(`Local Auth fixture creation failed (${error.status ?? 'unknown status'}).`);
    userId = data.user.id;
    // Auth owns its own transaction. If SQL below fails, rerunning safely resumes this identity.
  }
  await db.query('INSERT INTO profiles(id,name,email) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING', [userId, `${businessName} Owner`, email]);
  await db.query("INSERT INTO organizations(id,name,owner_id,approval_status,type,business_tag) VALUES($1,$2,$3,'active','mess',$4) ON CONFLICT(id) DO NOTHING",
    [businessId, businessName, userId, `e2e-${businessId}`]);
  await db.query('UPDATE profiles SET org_id=$1 WHERE id=$2 AND org_id IS NULL', [businessId, userId]);
  await db.query("INSERT INTO messes(id,org_id,name,is_active,lifecycle_state) VALUES($1,$2,'E2E Main Dining Hall',true,'active') ON CONFLICT(id) DO NOTHING", [locationId, businessId]);
  // Test entitlements include expiry; active status alone does not grant write access.
  await db.query("INSERT INTO saas_subscriptions(org_id,plan_name,status,current_period_end) VALUES($1,'enterprise','active',now()+interval '1 year') ON CONFLICT(org_id) DO UPDATE SET status='active', current_period_end=GREATEST(saas_subscriptions.current_period_end,EXCLUDED.current_period_end),updated_at=now()", [businessId]);
  for (const product of ['mess', 'restaurant', 'room_service']) {
    await db.query("INSERT INTO product_subscriptions(org_id,product_id,plan_id,status,current_period_end) VALUES($1,$2,'pro','active',now()+interval '1 year') ON CONFLICT(org_id,product_id) DO UPDATE SET status='active',current_period_end=GREATEST(product_subscriptions.current_period_end,EXCLUDED.current_period_end),updated_at=now()", [businessId, product]);
  }
  // Match the normal owner-bootstrap roles; repair only missing fixture roles.
  // Existing permissions and roles are never overwritten or borrowed from another business.
  const bootstrap = readFileSync('database/migrations/021_owner_workspace_bootstrap.sql', 'utf8');
  const definitions = bootstrap.match(/jsonb_array_elements\('([\s\S]*?)'::JSONB\)/)?.[1];
  if (!definitions) throw new Error('Canonical bootstrap role definitions unavailable.');
  for (const definition of JSON.parse(definitions)) {
    await db.query(`INSERT INTO roles(org_id,name,permissions,is_system)
      SELECT $1::uuid,$2::text,$3::jsonb,true WHERE NOT EXISTS
      (SELECT 1 FROM roles WHERE org_id=$1::uuid AND lower(name)=lower($2::text))`,
      [businessId, definition.name, JSON.stringify(definition.permissions)]);
  }
  const role = (await db.query("SELECT id FROM roles WHERE lower(name)='owner' AND (org_id=$1 OR (org_id IS NULL AND is_system=true)) ORDER BY org_id NULLS LAST LIMIT 1", [businessId])).rows[0];
  // Ownership is authoritative in the app; never borrow a role from another business.
  if (role) await db.query('INSERT INTO user_mess_roles(id,user_id,mess_id,role_id,granted_at) VALUES(gen_random_uuid(),$1,$2,$3,now()) ON CONFLICT DO NOTHING', [userId, locationId, role.id]);
  await db.query('COMMIT');
  console.log('Dedicated local fixture ready; owner and location preserved; all three test product periods valid.');
} catch (error) {
  await db.query('ROLLBACK');
  console.error(`Local fixture failed: ${error.code ?? error.message}. No business changes committed.`);
  process.exitCode = 1;
} finally { await db.end(); }
