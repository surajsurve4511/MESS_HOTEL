/**
 * Isolated PostgreSQL Product Entitlements, One-Time Trial, and Expiry Closeout Tests.
 * Requirements: SUB-01, SUB-02, SUB-05, SUB-11, DEC-04, DEC-05, ACC-06, ACC-09, ACC-11.
 * Author: Codex, 2026-11-24.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-entitlement-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55466',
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

const id = n => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const orgActive = id(1), ownerActive = id(2);
const orgSuspended = id(3), ownerSuspended = id(4);
const orgPending = id(5), ownerPending = id(6);
const messId = id(10);
const subscriberId = id(20);
const invoiceId = id(30);
const planId = id(40);
const contractId = id(50);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55466 -h ''`, 'start']);

  // Base Schema
  sql(readFileSync(new URL('../apps/api/src/tests/foundation.schema.sql', import.meta.url), 'utf8'));
  sql(`
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$ SELECT null::UUID; $$;
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Asia/Kolkata';
    ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS lifecycle_state TEXT DEFAULT 'active';
  `);

  const paymentSource = migration('016_subscription_products.sql');
  sql(paymentSource.match(/CREATE TABLE IF NOT EXISTS public.product_payment_events[\s\S]*?\n\);/)[0]);
  sql(paymentSource.match(/CREATE OR REPLACE FUNCTION public.apply_product_payment_event[\s\S]*?END; \$\$;/)[0]);

  // Apply migrations 024, 025, 026, 027, 028, 036, 039, and 049
  sql(migration('024_member_collections.sql'));
  sql(migration('025_fixed_member_contracts.sql'));
  sql(migration('026_fixed_contract_renewals.sql'));
  sql(migration('027_fixed_contract_cancellations.sql'));
  sql(migration('028_cancelled_contract_credit_notes.sql'));
  sql(migration('036_member_refunds.sql'));
  sql(migration('039_fixed_pilot_resilience.sql'));
  sql(migration('049_entitlements_and_closeout_lifecycle.sql'));

  // Seed baseline fixtures
  sql(`
    INSERT INTO auth.users(id, email) VALUES
      ('${ownerActive}', 'active-owner@example.com'),
      ('${ownerSuspended}', 'suspended-owner@example.com'),
      ('${ownerPending}', 'pending-owner@example.com');

    INSERT INTO public.organizations(id, name, owner_id, approval_status) VALUES
      ('${orgActive}', 'Active Mess Org', NULL, 'active'),
      ('${orgSuspended}', 'Suspended Org', NULL, 'suspended'),
      ('${orgPending}', 'Pending Org', NULL, 'pending');

    INSERT INTO public.profiles(id, org_id, name, email) VALUES
      ('${ownerActive}', '${orgActive}', 'Active Owner', 'active-owner@example.com'),
      ('${ownerSuspended}', '${orgSuspended}', 'Suspended Owner', 'suspended-owner@example.com'),
      ('${ownerPending}', '${orgPending}', 'Pending Owner', 'pending-owner@example.com');

    UPDATE public.organizations SET owner_id = '${ownerActive}' WHERE id = '${orgActive}';
    UPDATE public.organizations SET owner_id = '${ownerSuspended}' WHERE id = '${orgSuspended}';
    UPDATE public.organizations SET owner_id = '${ownerPending}' WHERE id = '${orgPending}';

    INSERT INTO public.messes(id, org_id, name) VALUES
      ('${messId}', '${orgActive}', 'Pilot Campus Mess');

    INSERT INTO public.subscribers(id, mess_id, profile_id, status) VALUES
      ('${subscriberId}', '${messId}', '${ownerActive}', 'active');

    INSERT INTO public.invoices(id, mess_id, subscriber_id, amount_due, status) VALUES
      ('${invoiceId}', '${messId}', '${subscriberId}', 3000.00, 'generated');
  `);

  // 1. One-time Trial Activation (SUB-02)
  console.log('\n--- Scenario 1: One-Time Trial Activation & Immutability ---');

  // Suspended business cannot start trial
  rejects(
    `SELECT public.start_product_trial('${orgSuspended}', 'mess', 14);`,
    'BUSINESS_SUSPENDED'
  );

  // Pending business cannot start trial
  rejects(
    `SELECT public.start_product_trial('${orgPending}', 'mess', 14);`,
    'ORG_NOT_ACTIVE'
  );

  // Active business starts 14-day trial
  sql(`SELECT public.start_product_trial('${orgActive}', 'mess', 14);`);
  asserts(
    `SELECT count(*)::text FROM public.product_trial_grants WHERE org_id = '${orgActive}' AND product_id = 'mess';`,
    '1',
    'trial recorded in immutable product_trial_grants table'
  );
  asserts(
    `SELECT status FROM public.product_subscriptions WHERE org_id = '${orgActive}' AND product_id = 'mess';`,
    'trial',
    'product_subscriptions updated to trial'
  );

  // Re-requesting trial returns TRIAL_ALREADY_USED (idempotent / no duplicate grant)
  rejects(
    `SELECT public.start_product_trial('${orgActive}', 'mess', 14);`,
    'TRIAL_ALREADY_USED'
  );

  // Attempting to mutate product_trial_grants table is rejected by trigger
  rejects(
    `UPDATE public.product_trial_grants SET trial_days = 30 WHERE org_id = '${orgActive}';`,
    'TRIAL_GRANT_IMMUTABLE'
  );
  rejects(
    `DELETE FROM public.product_trial_grants WHERE org_id = '${orgActive}';`,
    'TRIAL_GRANT_IMMUTABLE'
  );

  // 2. Expiry Closeout vs New Commitments (SUB-05, ACC-11, DEC-05)
  console.log('\n--- Scenario 2: Expiry Closeout vs New Commitment Boundaries ---');

  // Create fixed plan and a contract while subscription is active
  sql(`
    INSERT INTO public.subscription_plans(id, mess_id, name, price_monthly, price_per_meal, absence_credit, meals_included)
    VALUES ('${planId}', '${messId}', 'Monthly Veg Plan', 3000, 0, false, '["lunch"]');
  `);

  const today = sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE::text;");
  const nextMonth = sql("SELECT ((clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE + 30)::text;");

  const preContractKey = id(120);
  const preContractInput = JSON.stringify({
    key: preContractKey,
    messId,
    planId,
    startsOn: today,
    endsOn: nextMonth,
    name: 'Pre-existing Member',
    phone: '',
    expectedTerms: {
      pricePaise: 300000,
      name: 'Monthly Veg Plan',
      meals: ['lunch']
    },
    creditReason: 'Pre-approved credit'
  });
  const createdReceipt = JSON.parse(sql(`SELECT public.create_fixed_member_contract('${orgActive}', '${ownerActive}', '${preContractInput}'::jsonb);`));
  const createdContractId = createdReceipt.contractId;
  const createdInvoiceId = createdReceipt.invoiceId;

  // Record contract cancellation via official RPC while active
  const cancelInput = JSON.stringify({
    key: id(130),
    contractId: createdContractId,
    effectiveOn: today,
    reason: 'Member withdrew early due to transfer'
  });
  sql(`SELECT public.cancel_fixed_member_contract('${orgActive}', '${ownerActive}', '${cancelInput}'::jsonb);`);

  // Fast-forward mess subscription to expired in the past
  sql(`
    UPDATE public.product_subscriptions
    SET current_period_end = clock_timestamp() - interval '2 days',
        status = 'trial'
    WHERE org_id = '${orgActive}' AND product_id = 'mess';
  `);

  // Attempting to create a NEW fixed member contract after expiry MUST be rejected
  const contractInput = JSON.stringify({
    key: id(100),
    messId,
    planId,
    name: 'New After Expiry',
    phone: '',
    startsOn: '2026-12-01',
    endsOn: '2026-12-31',
    expectedTerms: {
      pricePaise: 300000,
      name: 'Monthly Veg Plan',
      meals: ['lunch']
    },
    creditReason: null
  });

  rejects(
    `SELECT public.create_fixed_member_contract('${orgActive}', '${ownerActive}', '${contractInput}'::jsonb);`,
    'PRODUCT_INACTIVE'
  );

  // Attempting to RENEW a member contract after expiry MUST be rejected
  const renewalInput = JSON.stringify({
    key: id(102),
    subscriberId: createdReceipt.subscriberId,
    messId,
    planId,
    startsOn: '2026-11-01',
    endsOn: '2026-11-30',
    expectedTerms: {
      pricePaise: 300000,
      name: 'Monthly Veg Plan',
      meals: ['lunch']
    },
    creditReason: null
  });

  rejects(
    `SELECT public.create_fixed_member_contract('${orgActive}', '${ownerActive}', '${renewalInput}'::jsonb);`,
    'PRODUCT_INACTIVE'
  );

  // Existing-obligation closeout: Collecting on pre-existing invoice SUCCEEDS after expiry!
  const collectionKey = id(103);
  sql(`
    SELECT public.record_member_collection(
      '${orgActive}',
      '${ownerActive}',
      '${invoiceId}',
      '${collectionKey}',
      300000,
      'cash',
      'CASH-EXPIRED-COLLECT-01'
    );
  `);
  asserts(
    `SELECT status FROM public.invoices WHERE id = '${invoiceId}';`,
    'paid',
    'pre-existing invoice settled via closeout collection after subscription expiry'
  );

  // Replaying the collection returns stored receipt with replayed: true
  asserts(
    `SELECT (public.record_member_collection(
      '${orgActive}',
      '${ownerActive}',
      '${invoiceId}',
      '${collectionKey}',
      300000,
      'cash',
      'CASH-EXPIRED-COLLECT-01'
    )->>'replayed')::text;`,
    'true',
    'idempotent replay of closeout collection'
  );

  // Existing-obligation closeout: Issue fee credit note on pre-existing cancelled contract after expiry
  const creditKey = id(121);
  const creditInput = JSON.stringify({
    key: creditKey,
    invoiceId: createdInvoiceId,
    amountPaise: 100000,
    reason: 'Closeout refund credit for pre-existing cancelled contract',
    expected: { billedPaise: 300000, paidPaise: 0, creditPaise: 0 }
  });
  sql(`SELECT public.issue_member_credit_note('${orgActive}', '${ownerActive}', '${creditInput}'::jsonb);`);
  asserts(
    `SELECT count(*)::text FROM public.member_invoice_credit_notes WHERE invoice_id = '${createdInvoiceId}';`,
    '1',
    'credit note issued on pre-existing cancelled contract after subscription expiry'
  );

  // 3. Security Suspension Denial (SUB-01, SUB-05)
  console.log('\n--- Scenario 3: Security Suspension Strictly Denies All Operations ---');

  // Create a second invoice
  const invoice2 = id(31);
  sql(`
    INSERT INTO public.invoices(id, mess_id, subscriber_id, amount_due, status)
    VALUES ('${invoice2}', '${messId}', '${subscriberId}', 1500.00, 'generated');
  `);

  // Suspend organization
  sql(`UPDATE public.organizations SET approval_status = 'suspended' WHERE id = '${orgActive}';`);

  // Under security suspension, closeout collection is strictly DENIED
  rejects(
    `SELECT public.record_member_collection(
      '${orgActive}',
      '${ownerActive}',
      '${invoice2}',
      '${id(104)}',
      150000,
      'cash',
      'CASH-SUSPENDED-FAIL'
    );`,
    'COLLECTION_ACCESS_DENIED'
  );

  // Under security suspension, credit note is strictly DENIED
  const suspendedCreditInput = JSON.stringify({
    key: id(106),
    invoiceId: createdInvoiceId,
    amountPaise: 50000,
    reason: 'Suspended credit attempt',
    expected: { billedPaise: 300000, paidPaise: 0, creditPaise: 100000 }
  });
  rejects(
    `SELECT public.issue_member_credit_note('${orgActive}', '${ownerActive}', '${suspendedCreditInput}'::jsonb);`,
    'CREDIT_ACCESS_DENIED'
  );

  // Under security suspension, refund authority check is strictly DENIED
  rejects(
    `SELECT public.member_refund_authority('${orgActive}', '${ownerActive}', '${messId}', true, NULL);`,
    'REFUND_ACCESS_DENIED'
  );

  // Restore org to active
  sql(`UPDATE public.organizations SET approval_status = 'active' WHERE id = '${orgActive}';`);

  // 4. check_product_entitlement Helper (SUB-01, SUB-05, SUB-11)
  console.log('\n--- Scenario 4: check_product_entitlement Database Evaluation ---');

  // When expired: canReadHistory is true, canCloseoutObligations is true, canCreateCommitments is false
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'mess')->>'canReadHistory')::text;`,
    'true',
    'check_product_entitlement: canReadHistory true when expired'
  );
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'mess')->>'canCloseoutObligations')::text;`,
    'true',
    'check_product_entitlement: canCloseoutObligations true when expired'
  );
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'mess')->>'canCreateCommitments')::text;`,
    'false',
    'check_product_entitlement: canCreateCommitments false when expired'
  );
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'mess')->>'state')::text;`,
    'trial_expired',
    'check_product_entitlement: state is trial_expired'
  );

  // When unactivated
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'restaurant')->>'state')::text;`,
    'unactivated',
    'check_product_entitlement: state is unactivated for unactivated product'
  );

  // When suspended
  sql(`UPDATE public.organizations SET approval_status = 'suspended' WHERE id = '${orgActive}';`);
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'mess')->>'state')::text;`,
    'suspended',
    'check_product_entitlement: state is suspended when org is suspended'
  );
  asserts(
    `SELECT (public.check_product_entitlement('${orgActive}', 'mess')->>'canReadHistory')::text;`,
    'false',
    'check_product_entitlement: canReadHistory false when org is suspended'
  );

  console.log(`\nALL ${checks} NATIVE POSTGRESQL ASSERTIONS PASSED!`);
} finally {
  try {
    command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']);
  } catch {}
  rmSync(directory, { recursive: true, force: true });
}
