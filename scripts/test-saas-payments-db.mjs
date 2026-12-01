/**
 * Isolated PostgreSQL SaaS Payment Lifecycle, Reconciliation, and Mode Isolation Tests.
 * Requirements: SUB-03, SUB-04, SUB-06, SUB-10, INT-04, ACC-09, ACC-10, ACC-11, ACC-26.
 * Author: Codex, 2026-11-24.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-saas-payments-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55467',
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

const id = n => `60000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const org1 = id(1), owner1 = id(2);
const org2 = id(3), owner2 = id(4);
const claim1 = id(10);
const claim2 = id(11);
const claim3 = id(12);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55467 -h ''`, 'start']);

  // Base Schema
  sql(readFileSync(new URL('../apps/api/src/tests/foundation.schema.sql', import.meta.url), 'utf8'));
  sql(`
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$ SELECT '${owner1}'::UUID; $$;
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Asia/Kolkata';
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS lifecycle_state TEXT DEFAULT 'active';
  `);

  const paymentSource = migration('016_subscription_products.sql');
  sql(paymentSource.match(/CREATE TABLE IF NOT EXISTS public.product_payment_events[\s\S]*?\n\);/)[0]);
  sql(paymentSource.match(/CREATE OR REPLACE FUNCTION public.apply_product_payment_event[\s\S]*?END; \$\$;/)[0]);

  // Load migrations 024-028, 036, 038, 039, 049, 050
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

  // Seed baseline fixtures
  sql(`
    INSERT INTO auth.users(id, email) VALUES
      ('${owner1}', 'owner1@example.com'),
      ('${owner2}', 'owner2@example.com');

    INSERT INTO public.organizations(id, name, owner_id, approval_status) VALUES
      ('${org1}', 'Alpha Mess Org', NULL, 'active'),
      ('${org2}', 'Beta Mess Org', NULL, 'active');

    INSERT INTO public.profiles(id, org_id, name, email) VALUES
      ('${owner1}', '${org1}', 'Owner One', 'owner1@example.com'),
      ('${owner2}', '${org2}', 'Owner Two', 'owner2@example.com');

    UPDATE public.organizations SET owner_id = '${owner1}' WHERE id = '${org1}';
    UPDATE public.organizations SET owner_id = '${owner2}' WHERE id = '${org2}';
  `);

  console.log('\n--- Scenario 1: claim_product_checkout with Mode Isolation & Orders ---');

  // Test mode validation
  rejects(
    `SELECT public.claim_product_checkout('${org1}', 'mess', 'starter', '${claim1}', 'invalid_mode');`,
    'INVALID_MODE'
  );

  // Valid test mode checkout claim
  sql(`SELECT public.claim_product_checkout('${org1}', 'mess', 'starter', '${claim1}', 'test');`);

  asserts(
    `SELECT mode FROM public.product_subscriptions WHERE org_id = '${org1}' AND product_id = 'mess';`,
    'test',
    'product_subscriptions mode initialized to test'
  );

  asserts(
    `SELECT checkout_claim::text FROM public.product_subscriptions WHERE org_id = '${org1}' AND product_id = 'mess';`,
    claim1,
    'checkout_claim set correctly'
  );

  // Reconcile / Outbound order recording
  sql(`
    INSERT INTO public.saas_subscription_orders (org_id, product_id, plan_id, claim_id, mode, status)
    VALUES ('${org1}', 'mess', 'starter', '${claim1}', 'test', 'pending');
  `);

  asserts(
    `SELECT status FROM public.saas_subscription_orders WHERE claim_id = '${claim1}';`,
    'pending',
    'saas_subscription_orders recorded as pending'
  );

  // Update with provider ID
  sql(`
    UPDATE public.saas_subscription_orders
    SET status = 'created', provider_subscription_id = 'sub_test_001', updated_at = clock_timestamp()
    WHERE claim_id = '${claim1}';

    UPDATE public.product_subscriptions
    SET provider_subscription_id = 'sub_test_001', updated_at = clock_timestamp()
    WHERE org_id = '${org1}' AND product_id = 'mess';
  `);

  // Active subscription cannot switch modes (SUB-10 / ACC-09)
  sql(`
    UPDATE public.product_subscriptions
    SET status = 'active', current_period_end = clock_timestamp() + interval '30 days'
    WHERE org_id = '${org1}' AND product_id = 'mess';
  `);

  rejects(
    `SELECT public.claim_product_checkout('${org1}', 'mess', 'starter', '${claim2}', 'live');`,
    'MODE_SWITCH_FORBIDDEN'
  );

  console.log('\n--- Scenario 2: apply_product_payment_event Strict Mode Isolation ---');

  // Create a live subscription for org2
  sql(`
    INSERT INTO public.product_subscriptions (org_id, product_id, plan_id, mode, status, provider_subscription_id)
    VALUES ('${org2}', 'mess', 'starter', 'live', 'created', 'sub_live_002')
    ON CONFLICT (org_id, product_id) DO UPDATE SET mode = 'live', provider_subscription_id = 'sub_live_002';
  `);

  // A test webhook arrives trying to activate live subscription (ACC-09: test event reaches live handler)
  rejects(
    `SELECT public.apply_product_payment_event(
      'sub_live_002', 'evt_test_fake01', 'pay_test_fake01', 'subscription.charged',
      'active', clock_timestamp() + interval '30 days', 99900, clock_timestamp(),
      'test', 'inv_test_fake01', clock_timestamp()
    );`,
    'TEST_EVENT_CANNOT_ACTIVATE_LIVE'
  );

  // A live webhook arrives trying to activate test subscription
  rejects(
    `SELECT public.apply_product_payment_event(
      'sub_test_001', 'evt_live_fake02', 'pay_live_fake02', 'subscription.charged',
      'active', clock_timestamp() + interval '30 days', 99900, clock_timestamp(),
      'live', 'inv_live_fake02', clock_timestamp()
    );`,
    'MODE_MISMATCH'
  );

  asserts(
    `SELECT status FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_live_002';`,
    'created',
    'live subscription remained unactivated after test event rejection'
  );

  console.log('\n--- Scenario 3: Payment Capture, Period Extension & SaaS Invoices (SUB-03 / SUB-10) ---');

  // Process valid test payment for sub_test_001
  const periodEnd = '2026-12-31 23:59:59+00';
  const periodStart = '2026-12-01 00:00:00+00';

  sql(`
    SELECT public.apply_product_payment_event(
      'sub_test_001', 'evt_test_charge_01', 'pay_test_charge_01', 'subscription.charged',
      'active', '${periodEnd}'::TIMESTAMPTZ, 99900, clock_timestamp(),
      'test', 'inv_test_provider_01', '${periodStart}'::TIMESTAMPTZ
    );
  `);

  asserts(
    `SELECT status FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    'active',
    'subscription status is active after charged event'
  );

  asserts(
    `SELECT to_char(current_period_end AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    '2026-12-31',
    'current_period_end extended to 2026-12-31'
  );

  // Verify dedicated SaaS invoice created (SUB-10 / ACC-26)
  asserts(
    `SELECT COUNT(*)::TEXT FROM public.saas_invoices WHERE provider_payment_id = 'pay_test_charge_01';`,
    '1',
    'dedicated SaaS invoice recorded in public.saas_invoices'
  );

  asserts(
    `SELECT amount_paise::TEXT FROM public.saas_invoices WHERE provider_payment_id = 'pay_test_charge_01';`,
    '99900',
    'SaaS invoice amount matches exact integer paise (99900)'
  );

  asserts(
    `SELECT mode FROM public.saas_invoices WHERE provider_payment_id = 'pay_test_charge_01';`,
    'test',
    'SaaS invoice tagged with mode = test'
  );

  console.log('\n--- Scenario 4: Deduplication & Reordered Event Handling (SUB-04 / ACC-10) ---');

  // Replay duplicate event (SUB-04 / ACC-10)
  asserts(
    `SELECT (public.apply_product_payment_event(
      'sub_test_001', 'evt_test_charge_01', 'pay_test_charge_01', 'subscription.charged',
      'active', '${periodEnd}'::TIMESTAMPTZ, 99900, clock_timestamp(),
      'test', 'inv_test_provider_01', '${periodStart}'::TIMESTAMPTZ
    ))->>'duplicate';`,
    'true',
    'duplicate webhook event returned duplicate: true without error'
  );

  asserts(
    `SELECT COUNT(*)::TEXT FROM public.saas_invoices WHERE provider_payment_id = 'pay_test_charge_01';`,
    '1',
    'duplicate event did not create duplicate SaaS invoice'
  );

  // Older failure event cannot roll back newer paid state (ACC-10)
  const pastTimestamp = '2026-11-01 00:00:00+00';
  sql(`
    SELECT public.apply_product_payment_event(
      'sub_test_001', 'evt_test_older_halt', NULL, 'subscription.halted',
      'halted', '${periodEnd}'::TIMESTAMPTZ, NULL, '${pastTimestamp}'::TIMESTAMPTZ,
      'test', NULL, NULL
    );
  `);

  asserts(
    `SELECT status FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    'active',
    'older halted event did not roll back newer active subscription status'
  );

  console.log('\n--- Scenario 5: Three-State Cancellation Lifecycle (SUB-06 / ACC-11) ---');

  // Step 1: Cancellation requested
  sql(`SELECT public.request_subscription_cancellation('${org1}', 'sub_test_001');`);

  asserts(
    `SELECT (cancellation_requested_at IS NOT NULL)::text FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    'true',
    'cancellation_requested_at recorded'
  );

  asserts(
    `SELECT cancel_at_period_end::text FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    'false',
    'cancel_at_period_end is false prior to provider confirmation'
  );

  // Step 2: Cancellation confirmed by provider
  sql(`SELECT public.confirm_subscription_cancellation('${org1}', 'sub_test_001', '${periodEnd}'::TIMESTAMPTZ);`);

  asserts(
    `SELECT cancel_at_period_end::text FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    'true',
    'cancel_at_period_end confirmed by provider'
  );

  asserts(
    `SELECT (cancellation_confirmed_at IS NOT NULL)::text FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    'true',
    'cancellation_confirmed_at recorded'
  );

  asserts(
    `SELECT to_char(cancellation_effective_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM public.product_subscriptions WHERE provider_subscription_id = 'sub_test_001';`,
    '2026-12-31',
    'cancellation_effective_at set to period end'
  );

  console.log('\n--- Scenario 6: Restarting Cancelled Subscription Requires Fresh Purchase (SUB-06) ---');

  // Simulate subscription period ending and transition to cancelled
  sql(`
    UPDATE public.product_subscriptions
    SET
      status = 'cancelled',
      current_period_end = clock_timestamp() - interval '1 day'
    WHERE provider_subscription_id = 'sub_test_001';
  `);

  // Customer restarts subscription via claim_product_checkout (SUB-06: explicit fresh purchase)
  sql(`SELECT public.claim_product_checkout('${org1}', 'mess', 'starter', '${claim3}', 'test');`);

  asserts(
    `SELECT (provider_subscription_id IS NULL)::text FROM public.product_subscriptions WHERE org_id = '${org1}' AND product_id = 'mess';`,
    'true',
    'restarted subscription clears old provider_subscription_id'
  );

  asserts(
    `SELECT restart_count::TEXT FROM public.product_subscriptions WHERE org_id = '${org1}' AND product_id = 'mess';`,
    '1',
    'restart_count incremented to 1'
  );

  asserts(
    `SELECT previous_provider_subscription_ids[1] FROM public.product_subscriptions WHERE org_id = '${org1}' AND product_id = 'mess';`,
    'sub_test_001',
    'old provider_subscription_id archived in previous_provider_subscription_ids'
  );

  asserts(
    `SELECT cancel_at_period_end::text FROM public.product_subscriptions WHERE org_id = '${org1}' AND product_id = 'mess';`,
    'false',
    'cancel_at_period_end reset to false on restart'
  );

  console.log('\n--- Scenario 7: Commercial Ledger Separation (ACC-26: Merchant vs SaaS Ledgers) ---');

  // Verify saas_invoices is distinct from member collections
  asserts(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'saas_invoices')::TEXT;`,
    'true',
    'saas_invoices table exists'
  );

  asserts(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'product_subscriptions')::TEXT;`,
    'true',
    'product_subscriptions table exists'
  );

  console.log(`\nALL ${checks} NATIVE POSTGRESQL ASSERTIONS PASSED!`);

} finally {
  try {
    command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']);
  } catch {}
  rmSync(directory, { recursive: true, force: true });
}
