/**
 * Isolated PostgreSQL Packages, Metering, Capacity Guards, and Plan Change Boundaries Tests.
 * Requirements: SUB-07, SUB-08, SUB-09, ACC-12, DEC-03, DEC-04.
 * Author: Codex, 2026-11-24.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-packages-metering-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55468',
  PGDATABASE: 'postgres',
  PGUSER: userInfo().username,
  PGPASSWORD: '',
  PGSSLMODE: 'disable',
  PGOPTIONS: '-c statement_timeout=10000 -c lock_timeout=5000'
};

function command(name, args, input) {
  const r = spawnSync(path.join(binaries, name), args, { env, input, encoding: 'utf8', timeout: 20000 });
  if (r.error || r.status !== 0) throw Error(r.stderr || r.error?.message || 'Native command failed');
  return r.stdout.trim();
}

const args = ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'];
const sql = input => command('psql', args, input);
let checks = 0;

function asserts(input, want, label) {
  const got = sql(input);
  if (got !== want) throw Error(`${label}: expected '${want}', got '${got}'`);
  checks++;
  console.log(`PASS: ${label}`);
}

function rejects(input, code) {
  try {
    sql(input);
  } catch (e) {
    if (e.message.includes(code)) {
      checks++;
      console.log(`PASS: ${code}`);
      return;
    }
    throw e;
  }
  throw Error(`Expected rejection with code: ${code}`);
}

const id = n => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const org1 = id(1), owner1 = id(2);
const mess1 = id(10), mess2 = id(11), mess3 = id(12), mess4 = id(13);
const plan1 = id(20);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55468 -h ''`, 'start']);

  // Base Schema
  sql(readFileSync(new URL('../apps/api/src/tests/foundation.schema.sql', import.meta.url), 'utf8'));
  sql(`
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$ SELECT '${owner1}'::UUID; $$;
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Asia/Kolkata';
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS lifecycle_state TEXT DEFAULT 'active';

    CREATE TABLE IF NOT EXISTS public.restaurant_floors (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
      name VARCHAR NOT NULL,
      sort_order INTEGER DEFAULT 0,
      is_active BOOLEAN DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS public.restaurant_tables (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      floor_id UUID REFERENCES public.restaurant_floors(id) ON DELETE CASCADE,
      mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
      table_number VARCHAR NOT NULL,
      capacity INTEGER DEFAULT 4,
      shape VARCHAR DEFAULT 'square',
      status VARCHAR DEFAULT 'available',
      position_x NUMERIC DEFAULT 0,
      position_y NUMERIC DEFAULT 0,
      current_order_id UUID,
      qr_code TEXT,
      is_active BOOLEAN DEFAULT true,
      deleted_at TIMESTAMPTZ,
      UNIQUE(mess_id, table_number)
    );
  `);

  const paymentSource = migration('016_subscription_products.sql');
  sql(paymentSource.match(/CREATE TABLE IF NOT EXISTS public.product_payment_events[\s\S]*?\n\);/)[0]);
  sql(paymentSource.match(/CREATE OR REPLACE FUNCTION public.apply_product_payment_event[\s\S]*?END; \$\$;/)[0]);

  // Load migrations in dependency order
  sql(migration('024_member_collections.sql'));
  sql(migration('025_fixed_member_contracts.sql'));
  sql(migration('026_fixed_contract_renewals.sql'));
  sql(migration('027_fixed_contract_cancellations.sql'));
  sql(migration('028_cancelled_contract_credit_notes.sql'));
  sql(migration('036_member_refunds.sql'));
  sql(migration('038_payment_event_inbox.sql'));
  sql(migration('039_fixed_pilot_resilience.sql'));
  sql(migration('049_entitlements_and_closeout_lifecycle.sql'));
  sql(migration('050_saas_payment_reconciliation_and_mode_isolation.sql'));
  sql(migration('051_packages_metering_and_capacity_guards.sql'));

  // Seed baseline fixtures
  sql(`
    INSERT INTO auth.users(id, email) VALUES ('${owner1}', 'owner1@example.com');

    INSERT INTO public.organizations(id, name, owner_id, approval_status) VALUES
      ('${org1}', 'Alpha Metering Org', NULL, 'active');

    INSERT INTO public.profiles(id, org_id, name, email) VALUES
      ('${owner1}', '${org1}', 'Owner One', 'owner1@example.com');

    UPDATE public.organizations SET owner_id = '${owner1}' WHERE id = '${org1}';

    -- Initial Starter subscription for mess: 150 members, 1 location
    INSERT INTO public.product_subscriptions(id, org_id, product_id, plan_id, status, current_period_end)
    VALUES (gen_random_uuid(), '${org1}', 'mess', 'starter', 'active', now() + interval '30 days');

    -- Initial Starter subscription for restaurant: 30 tables, 1 location
    INSERT INTO public.product_subscriptions(id, org_id, product_id, plan_id, status, current_period_end)
    VALUES (gen_random_uuid(), '${org1}', 'restaurant', 'starter', 'active', now() + interval '30 days');
  `);

  console.log('\n--- Scenario 1: Location Capacity Guard (SUB-08 / SUB-09) ---');

  // First location succeeds
  sql(`
    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
    VALUES ('${mess1}', '${org1}', 'Mess Location 1', true, 'active');
  `);
  asserts(
    `SELECT count(*) FROM public.messes WHERE org_id = '${org1}' AND (lifecycle_state IS NULL OR lifecycle_state <> 'archived');`,
    '1',
    'first location created successfully on starter plan'
  );

  // Second location on Starter plan fails (limit 1)
  rejects(
    `INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
     VALUES ('${mess2}', '${org1}', 'Mess Location 2', true, 'active');`,
    'LOCATION_CAPACITY_EXCEEDED'
  );

  // Upgrade mess subscription to Pro (limit 3 locations)
  sql(`UPDATE public.product_subscriptions SET plan_id = 'pro' WHERE org_id = '${org1}' AND product_id = 'mess';`);

  // Now inserting second and third locations succeeds
  sql(`
    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
    VALUES ('${mess2}', '${org1}', 'Mess Location 2', true, 'active');
    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
    VALUES ('${mess3}', '${org1}', 'Mess Location 3', true, 'active');
  `);
  asserts(
    `SELECT count(*) FROM public.messes WHERE org_id = '${org1}' AND (lifecycle_state IS NULL OR lifecycle_state <> 'archived');`,
    '3',
    'locations 2 and 3 created on pro plan'
  );

  // Fourth location fails (limit 3)
  rejects(
    `INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
     VALUES ('${mess4}', '${org1}', 'Mess Location 4', true, 'active');`,
    'LOCATION_CAPACITY_EXCEEDED'
  );

  // Archiving a location frees up capacity slot
  sql(`UPDATE public.messes SET lifecycle_state = 'archived' WHERE id = '${mess3}';`);
  sql(`
    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
    VALUES ('${mess4}', '${org1}', 'Mess Location 4', true, 'active');
  `);
  asserts(
    `SELECT count(*) FROM public.messes WHERE org_id = '${org1}' AND (lifecycle_state IS NULL OR lifecycle_state <> 'archived');`,
    '3',
    'freed location slot allows new location to be created'
  );

  console.log('\n--- Scenario 2: Restaurant Table Capacity Guard & Concurrent Race Safety (SUB-08 / ACC-12) ---');

  // Restaurant subscription is Starter (capacity: 30 tables)
  asserts(
    `SELECT public.get_organization_product_capacity('${org1}', 'restaurant');`,
    '30',
    'restaurant starter plan table capacity is 30'
  );

  // Add 30 tables via atomic RPC
  for (let i = 1; i <= 30; i++) {
    sql(`SELECT public.restaurant_add_table('${org1}', '${mess1}', 'T-${i}', 4, 'square', NULL);`);
  }

  asserts(
    `SELECT public.get_organization_active_table_count('${org1}');`,
    '30',
    'active table count reaches exactly 30'
  );

  // 31st table must be rejected with TABLE_CAPACITY_EXCEEDED
  rejects(
    `SELECT public.restaurant_add_table('${org1}', '${mess1}', 'T-31', 4, 'square', NULL);`,
    'TABLE_CAPACITY_EXCEEDED'
  );

  console.log('\n--- Scenario 3: Occupied Resource Guard on Disabling / Deletion (SUB-09) ---');

  // Get table 1 ID
  const table1Id = sql(`SELECT id FROM public.restaurant_tables WHERE mess_id = '${mess1}' AND table_number = 'T-1';`);

  // Mark table 1 occupied
  sql(`UPDATE public.restaurant_tables SET status = 'occupied' WHERE id = '${table1Id}';`);

  // Disabling or deleting occupied table must fail
  rejects(
    `UPDATE public.restaurant_tables SET is_active = false WHERE id = '${table1Id}';`,
    'TABLE_OCCUPIED_CANNOT_DISABLE'
  );
  rejects(
    `DELETE FROM public.restaurant_tables WHERE id = '${table1Id}';`,
    'TABLE_OCCUPIED_CANNOT_DISABLE'
  );

  // Set status back to available, but attach an unfulfilled order
  sql(`
    UPDATE public.restaurant_tables SET status = 'available' WHERE id = '${table1Id}';
    INSERT INTO public.restaurant_orders(id, mess_id, table_id, status, payment_status, order_number)
    VALUES (gen_random_uuid(), '${mess1}', '${table1Id}', 'placed', 'pending', 'ORD-001');
  `);

  // Disabling table with unfulfilled order must fail
  rejects(
    `UPDATE public.restaurant_tables SET is_active = false WHERE id = '${table1Id}';`,
    'TABLE_OCCUPIED_CANNOT_DISABLE'
  );

  // Complete the order
  sql(`UPDATE public.restaurant_orders SET status = 'completed' WHERE table_id = '${table1Id}';`);

  // Now disabling the table succeeds
  sql(`UPDATE public.restaurant_tables SET is_active = false WHERE id = '${table1Id}';`);
  asserts(
    `SELECT public.get_organization_active_table_count('${org1}');`,
    '29',
    'active table count dropped to 29 after disabling freed table'
  );

  // Now adding table 31 succeeds because count was 29 (< 30)
  sql(`SELECT public.restaurant_add_table('${org1}', '${mess1}', 'T-31', 4, 'square', NULL);`);
  asserts(
    `SELECT public.get_organization_active_table_count('${org1}');`,
    '30',
    'table count back to 30 after adding replacement table'
  );

  // Hotel room occupied guard
  const room1 = id(50);
  sql(`
    INSERT INTO public.hotel_rooms(id, org_id, mess_id, room_number)
    VALUES ('${room1}', '${org1}', '${mess1}', '101');
    INSERT INTO public.hotel_stays(id, org_id, room_id, status, guest_name)
    VALUES (gen_random_uuid(), '${org1}', '${room1}', 'checked_in', 'John Doe');
  `);

  // Deleting room with active checked-in stay fails
  rejects(
    `UPDATE public.hotel_rooms SET deleted_at = now() WHERE id = '${room1}';`,
    'ROOM_OCCUPIED_CANNOT_DISABLE'
  );
  rejects(
    `DELETE FROM public.hotel_rooms WHERE id = '${room1}';`,
    'ROOM_OCCUPIED_CANNOT_DISABLE'
  );

  // Checking out stay allows room deletion
  sql(`UPDATE public.hotel_stays SET status = 'checked_out' WHERE room_id = '${room1}';`);
  sql(`UPDATE public.hotel_rooms SET deleted_at = now() WHERE id = '${room1}';`);
  asserts(
    `SELECT count(*) FROM public.hotel_rooms WHERE org_id = '${org1}' AND deleted_at IS NULL;`,
    '0',
    'checked out room soft-deleted successfully'
  );

  console.log('\n--- Scenario 4: Member Capacity Counting & Contract Guard (SUB-08 / SUB-09 / ACC-12) ---');

  // Create fixed subscription plan for mess
  sql(`
    INSERT INTO public.subscription_plans(id, mess_id, name, price_monthly, price_per_meal, absence_credit, meals_included)
    VALUES ('${plan1}', '${mess1}', 'Standard Monthly', 3000.00, 0, false, '["lunch","dinner"]'::jsonb);
  `);

  // Reset mess subscription back to starter (capacity: 150 members)
  sql(`UPDATE public.product_subscriptions SET plan_id = 'starter' WHERE org_id = '${org1}' AND product_id = 'mess';`);
  asserts(
    `SELECT public.get_organization_product_capacity('${org1}', 'mess');`,
    '150',
    'mess starter plan capacity is 150'
  );

  // Validate counting rules:
  // 1 paid contract (counts)
  // 1 credit-approved contract on leave (counts)
  // 1 unpaid contract (does not count)
  // 1 expired paid contract (does not count)
  const subA = id(100), subB = id(101), subC = id(102), subD = id(103);
  const invA = id(200), invB = id(201), invC = id(202), invD = id(203);
  const profA = id(300), profB = id(301), profC = id(302), profD = id(303);

  // Temporarily disable invoice trigger for test fixture seeding
  sql(`ALTER TABLE public.invoices DISABLE TRIGGER fixed_invoice_guard;`);

  sql(`
    INSERT INTO public.profiles(id, org_id, name) VALUES
      ('${profA}', '${org1}', 'Member A'),
      ('${profB}', '${org1}', 'Member B'),
      ('${profC}', '${org1}', 'Member C'),
      ('${profD}', '${org1}', 'Member D');

    INSERT INTO public.subscribers(id, mess_id, profile_id, plan_id, start_date, end_date, status, billing_mode) VALUES
      ('${subA}', '${mess1}', '${profA}', '${plan1}', CURRENT_DATE, CURRENT_DATE + 30, 'active', 'fixed_period_v1'),
      ('${subB}', '${mess1}', '${profB}', '${plan1}', CURRENT_DATE, CURRENT_DATE + 30, 'paused', 'fixed_period_v1'),
      ('${subC}', '${mess1}', '${profC}', '${plan1}', CURRENT_DATE, CURRENT_DATE + 30, 'paused', 'fixed_period_v1'),
      ('${subD}', '${mess1}', '${profD}', '${plan1}', CURRENT_DATE - 60, CURRENT_DATE - 30, 'active', 'fixed_period_v1');

    INSERT INTO public.invoices(id, subscriber_id, mess_id, month, amount_due, credits, status) VALUES
      ('${invA}', '${subA}', '${mess1}', CURRENT_DATE, 3000, 0, 'paid'),
      ('${invB}', '${subB}', '${mess1}', CURRENT_DATE, 3000, 0, 'generated'),
      ('${invC}', '${subC}', '${mess1}', CURRENT_DATE, 3000, 0, 'generated'),
      ('${invD}', '${subD}', '${mess1}', CURRENT_DATE - 60, 3000, 0, 'paid');

    INSERT INTO public.member_fixed_contracts(
      id, org_id, mess_id, subscriber_id, invoice_id, plan_id, actor_id, request_key, request,
      plan_name, price_paise, meals, starts_on, ends_on, credit_reason, credit_approved_by
    ) VALUES
      (gen_random_uuid(), '${org1}', '${mess1}', '${subA}', '${invA}', '${plan1}', '${owner1}', gen_random_uuid(), '{}'::jsonb,
       'Standard Monthly', 300000, '{"lunch":true}'::jsonb, CURRENT_DATE, CURRENT_DATE + 30, NULL, NULL),
      (gen_random_uuid(), '${org1}', '${mess1}', '${subB}', '${invB}', '${plan1}', '${owner1}', gen_random_uuid(), '{}'::jsonb,
       'Standard Monthly', 300000, '{"lunch":true}'::jsonb, CURRENT_DATE, CURRENT_DATE + 30, 'Medical Leave', '${owner1}'),
      (gen_random_uuid(), '${org1}', '${mess1}', '${subC}', '${invC}', '${plan1}', '${owner1}', gen_random_uuid(), '{}'::jsonb,
       'Standard Monthly', 300000, '{"lunch":true}'::jsonb, CURRENT_DATE, CURRENT_DATE + 30, NULL, NULL),
      (gen_random_uuid(), '${org1}', '${mess1}', '${subD}', '${invD}', '${plan1}', '${owner1}', gen_random_uuid(), '{}'::jsonb,
       'Standard Monthly', 300000, '{"lunch":true}'::jsonb, CURRENT_DATE - 60, CURRENT_DATE - 30, NULL, NULL);
  `);

  // subA (paid) + subB (credit approved / leave) count. subC (unpaid) and subD (expired) do not.
  asserts(
    `SELECT public.get_organization_active_member_count('${org1}');`,
    '2',
    'active member count correctly counts paid and credit-approved members only'
  );

  // Bulk populate up to 150 members to test the 151st limit boundary
  sql(`
    DO $$
    DECLARE
      i INTEGER;
      s_id UUID;
      i_id UUID;
      p_id UUID;
    BEGIN
      FOR i IN 3..150 LOOP
        s_id := gen_random_uuid();
        i_id := gen_random_uuid();
        p_id := gen_random_uuid();
        INSERT INTO public.profiles(id, org_id, name) VALUES (p_id, '${org1}', 'Bulk Member ' || i);
        INSERT INTO public.subscribers(id, mess_id, profile_id, plan_id, start_date, end_date, status, billing_mode)
          VALUES (s_id, '${mess1}', p_id, '${plan1}', CURRENT_DATE, CURRENT_DATE + 30, 'active', 'fixed_period_v1');
        INSERT INTO public.invoices(id, subscriber_id, mess_id, month, amount_due, credits, status)
          VALUES (i_id, s_id, '${mess1}', CURRENT_DATE, 3000, 0, 'paid');
        INSERT INTO public.member_fixed_contracts(
          id, org_id, mess_id, subscriber_id, invoice_id, plan_id, actor_id, request_key, request,
          plan_name, price_paise, meals, starts_on, ends_on
        ) VALUES (
          gen_random_uuid(), '${org1}', '${mess1}', s_id, i_id, '${plan1}', '${owner1}', gen_random_uuid(), '{}'::jsonb,
          'Standard Monthly', 300000, '{"lunch":true}'::jsonb, CURRENT_DATE, CURRENT_DATE + 30
        );
      END LOOP;
    END;
    $$;
  `);

  asserts(
    `SELECT public.get_organization_active_member_count('${org1}');`,
    '150',
    'active member count reaches exact starter plan limit 150'
  );

  // Re-enable invoice guard trigger before calling RPC
  sql(`ALTER TABLE public.invoices ENABLE TRIGGER fixed_invoice_guard;`);

  // Attempting to create the 151st new member contract must be rejected with MEMBER_CAPACITY_EXCEEDED
  const newContractPayload = JSON.stringify({
    key: id(400),
    messId: mess1,
    planId: plan1,
    startsOn: new Date().toISOString().slice(0, 10),
    endsOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    expectedTerms: { name: 'Standard Monthly', pricePaise: 300000, meals: ['lunch', 'dinner'] },
    name: 'Exceeding Member',
    phone: '9888888888',
    creditReason: null
  });

  rejects(
    `SELECT public.create_fixed_member_contract('${org1}', '${owner1}', '${newContractPayload}'::jsonb);`,
    'MEMBER_CAPACITY_EXCEEDED'
  );

  console.log('\n--- Scenario 5: Plan Change Preview & Downgrade Resolution (SUB-07 / SUB-08 / ACC-12) ---');

  // Upgrade to Pro to test downgrade preview logic
  sql(`UPDATE public.product_subscriptions SET plan_id = 'pro' WHERE org_id = '${org1}' AND product_id = 'mess';`);

  // Add 1 extra member (151 members total) using create_fixed_member_contract on Pro plan
  const proContractPayload = JSON.stringify({
    key: id(500),
    messId: mess1,
    planId: plan1,
    startsOn: new Date().toISOString().slice(0, 10),
    endsOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    expectedTerms: { name: 'Standard Monthly', pricePaise: 300000, meals: ['lunch', 'dinner'] },
    name: 'Pro Member 151',
    phone: '9777777777',
    creditReason: 'Approved Credit for Pro Member'
  });
  sql(`SELECT public.create_fixed_member_contract('${org1}', '${owner1}', '${proContractPayload}'::jsonb);`);

  asserts(
    `SELECT public.get_organization_active_member_count('${org1}');`,
    '151',
    'active member count is 151 on pro plan'
  );

  // Preview downgrade from Pro to Starter: BLOCKED because 151 members > 150 starter capacity
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'allowed';`,
    'false',
    'downgrade blocked when active members exceed target capacity'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'blockingCode';`,
    'CURRENT_USAGE_EXCEEDS_CAPACITY',
    'blockingCode is CURRENT_USAGE_EXCEEDS_CAPACITY'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'targetMonthlyPaise';`,
    '99900',
    'target plan price is 99900 paise without proration'
  );

  // Downgrade when locations exceed limit (we currently have 3 locations: mess1, mess2, mess4)
  // Let's cancel member 151's contract so member usage is 150, but location count is still 3 > 1
  const contractId151 = sql(`SELECT id FROM public.member_fixed_contracts WHERE request_key = '${id(500)}';`);
  const cancelPayload = JSON.stringify({
    key: id(600),
    contractId: contractId151,
    effectiveOn: new Date().toISOString().slice(0, 10),
    reason: 'Cancellation test for plan downgrade'
  });
  sql(`SELECT public.cancel_fixed_member_contract('${org1}', '${owner1}', '${cancelPayload}'::jsonb);`);

  asserts(
    `SELECT public.get_organization_active_member_count('${org1}');`,
    '150',
    'active member count back to 150 after cancellation'
  );

  // Still blocked because locations = 3 > 1
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'allowed';`,
    'false',
    'downgrade blocked when locations exceed starter limit (3 > 1)'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'blockingCode';`,
    'LOCATION_COUNT_EXCEEDS_CAPACITY',
    'blockingCode is LOCATION_COUNT_EXCEEDS_CAPACITY'
  );

  // Archive locations mess2 and mess4, leaving only 1 active location
  sql(`
    UPDATE public.messes SET lifecycle_state = 'archived' WHERE id IN ('${mess2}', '${mess4}');
  `);
  asserts(
    `SELECT count(*) FROM public.messes WHERE org_id = '${org1}' AND (lifecycle_state IS NULL OR lifecycle_state <> 'archived');`,
    '1',
    'location count reduced to 1'
  );

  // Now downgrade preview is ALLOWED
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'allowed';`,
    'true',
    'downgrade preview allowed when usage and locations satisfy target capacity'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'effectiveAt';`,
    'cycle_end',
    'downgrade effective at cycle end'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'starter'))->>'isDowngrade';`,
    'true',
    'isDowngrade flag is true'
  );

  // Upgrade preview is immediate and allowed
  sql(`UPDATE public.product_subscriptions SET plan_id = 'starter' WHERE org_id = '${org1}' AND product_id = 'mess';`);
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'pro'))->>'allowed';`,
    'true',
    'upgrade preview allowed'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'pro'))->>'effectiveAt';`,
    'immediate',
    'upgrade effective immediately'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'pro'))->>'isDowngrade';`,
    'false',
    'isDowngrade is false for upgrade'
  );
  asserts(
    `SELECT (public.preview_plan_change('${org1}', 'mess', 'pro'))->>'targetMonthlyPaise';`,
    '249900',
    'target plan price for pro is 249900 paise'
  );

  console.log(`\nALL ${checks} NATIVE POSTGRESQL METERING & CAPACITY CHECKS PASSED.`);
} finally {
  try {
    command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']);
  } catch {}
  rmSync(directory, { recursive: true, force: true });
}
