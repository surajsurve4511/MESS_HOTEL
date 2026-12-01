/**
 * Isolated PostgreSQL Immutable Money Ledger, Corrections, and Reconciliation Tests.
 * Requirements: OPS-04, OPS-05, OPS-06, OPS-07, OPS-08, ACC-20, ACC-26, DEC-07, DEC-11.
 * Author: Codex, 2026-11-24.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-money-ledger-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55469',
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

const id = n => `80000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const org1 = id(1), owner1 = id(2);
const mess1 = id(10);
const plan1 = id(20);
const sub1 = id(30);
const inv1 = id(40);
const prof1 = id(50);

const migration = name => readFileSync(new URL('../database/migrations/' + name, import.meta.url), 'utf8');

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55469 -h ''`, 'start']);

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
  sql(migration('052_immutable_money_ledger_and_reconciliation.sql'));

  // Seed baseline fixtures
  sql(`
    INSERT INTO auth.users(id, email, email_confirmed_at) VALUES ('${owner1}', 'owner1@example.com', now());

    INSERT INTO public.organizations(id, name, owner_id, approval_status) VALUES
      ('${org1}', 'Alpha Money Ledger Org', NULL, 'active');

    INSERT INTO public.profiles(id, org_id, name, email) VALUES
      ('${owner1}', '${org1}', 'Owner One', 'owner1@example.com'),
      ('${prof1}', '${org1}', 'Subscriber Member', 'member@example.com');

    UPDATE public.organizations SET owner_id = '${owner1}' WHERE id = '${org1}';

    INSERT INTO public.product_subscriptions(id, org_id, product_id, plan_id, status, current_period_end)
    VALUES (gen_random_uuid(), '${org1}', 'mess', 'starter', 'active', now() + interval '30 days');

    INSERT INTO public.messes(id, org_id, name, is_active, lifecycle_state)
    VALUES ('${mess1}', '${org1}', 'Main Mess', true, 'active');

    INSERT INTO public.subscription_plans(id, mess_id, name, price_monthly, price_per_meal, absence_credit, meals_included)
    VALUES ('${plan1}', '${mess1}', 'Standard Monthly', 3000.00, 0, false, '["lunch","dinner"]'::jsonb);

    INSERT INTO public.subscribers(id, mess_id, profile_id, plan_id, start_date, end_date, status, billing_mode)
    VALUES ('${sub1}', '${mess1}', '${prof1}', '${plan1}', CURRENT_DATE, CURRENT_DATE + 30, 'active', 'fixed_period_v1');

    -- Insert bill with disabled trigger to prepare test state
    ALTER TABLE public.invoices DISABLE TRIGGER fixed_invoice_guard;
    INSERT INTO public.invoices(id, subscriber_id, mess_id, month, amount_due, credits, status)
    VALUES ('${inv1}', '${sub1}', '${mess1}', CURRENT_DATE, 3000.00, 0, 'generated');
    ALTER TABLE public.invoices ENABLE TRIGGER fixed_invoice_guard;

    INSERT INTO public.member_fixed_contracts(
      id, org_id, mess_id, subscriber_id, invoice_id, plan_id, actor_id, request_key, request,
      plan_name, price_paise, meals, starts_on, ends_on
    ) VALUES (
      gen_random_uuid(), '${org1}', '${mess1}', '${sub1}', '${inv1}', '${plan1}', '${owner1}', gen_random_uuid(), '{}'::jsonb,
      'Standard Monthly', 300000, '["lunch","dinner"]'::jsonb, CURRENT_DATE, CURRENT_DATE + 30
    );
  `);

  console.log('\n--- Scenario 1: Immutable Payments & Linked Reversals (OPS-05 / DEC-07 / ACC-20) ---');

  // Record a payment of ₹3,000 (300,000 paise) via cash
  const payKey = id(100);
  const payReceipt = JSON.parse(sql(`
    SELECT public.record_member_collection(
      '${org1}', '${owner1}', '${inv1}', '${payKey}', 300000, 'cash', NULL
    );
  `));

  asserts(
    `SELECT status FROM public.invoices WHERE id = '${inv1}';`,
    'paid',
    'invoice marked paid after full collection'
  );

  const paymentId = payReceipt.paymentId;

  // Immutability: Mutating payment in place is REJECTED
  rejects(
    `UPDATE public.payments SET amount = 2000.00 WHERE id = '${paymentId}';`,
    'RECEIPT_IMMUTABLE'
  );

  // Immutability: Deleting payment in place is REJECTED
  rejects(
    `DELETE FROM public.payments WHERE id = '${paymentId}';`,
    'RECEIPT_IMMUTABLE'
  );

  // Reversal: Post linked reversal entry
  const revKey = id(101);
  const revResult = JSON.parse(sql(`
    SELECT public.record_payment_reversal(
      '${org1}', '${owner1}', '${paymentId}', '${revKey}', 'Entered as Cash by error; customer paid by UPI'
    );
  `));

  asserts(
    `SELECT count(*) FROM public.payments WHERE invoice_id = '${inv1}';`,
    '2',
    'reversal appended second linked payment row'
  );

  asserts(
    `SELECT COALESCE(sum(amount), 0)::int FROM public.payments WHERE invoice_id = '${inv1}';`,
    '0',
    'net payments sum to 0 after reversal'
  );

  asserts(
    `SELECT status FROM public.invoices WHERE id = '${inv1}';`,
    'generated',
    'invoice status rolled back to generated after full payment reversal'
  );

  asserts(
    `SELECT reversal_of::text FROM public.payments WHERE id = '${revResult.reversalPaymentId}';`,
    paymentId,
    'reversal payment links to original payment ID'
  );

  // Reversing an already-reversed payment is REJECTED
  rejects(
    `SELECT public.record_payment_reversal(
      '${org1}', '${owner1}', '${paymentId}', '${id(102)}', 'Duplicate reversal attempt'
    );`,
    'PAYMENT_ALREADY_REVERSED'
  );

  // Replay of original reversal returns replayed receipt
  asserts(
    `SELECT (public.record_payment_reversal(
      '${org1}', '${owner1}', '${paymentId}', '${revKey}', 'Entered as Cash by error; customer paid by UPI'
    ))->>'replayed';`,
    'true',
    'replayed reversal returns idempotent receipt'
  );

  console.log('\n--- Scenario 2: Overpayment Liability Tracking (OPS-05 / ACC-20) ---');

  // Collect the correct payment of ₹3,000 via UPI
  const correctPayKey = id(103);
  sql(`
    SELECT public.record_member_collection(
      '${org1}', '${owner1}', '${inv1}', '${correctPayKey}', 300000, 'upi', 'UPI-TXN-12345'
    );
  `);
  asserts(
    `SELECT status FROM public.invoices WHERE id = '${inv1}';`,
    'paid',
    'invoice paid again via UPI'
  );

  // Issue a credit note of ₹1,000 (100,000 paise) following cancellation
  // To issue a credit note, the contract must be cancelled first (migration 027)
  const contractId = sql(`SELECT id FROM public.member_fixed_contracts WHERE invoice_id = '${inv1}';`);
  sql(`
    SELECT public.cancel_fixed_member_contract(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(110)}',
        'contractId', '${contractId}',
        'effectiveOn', CURRENT_DATE::text,
        'reason', 'Member relocating to another hostel'
      )
    );
  `);

  // Issue credit note of ₹1,000 (100,000 paise)
  sql(`
    SELECT public.issue_member_credit_note(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(111)}',
        'invoiceId', '${inv1}',
        'amountPaise', 100000,
        'reason', 'Pro-rated credit for unused days',
        'expected', jsonb_build_object('billedPaise', 300000, 'paidPaise', 300000, 'creditPaise', 0)
      )
    );
  `);

  // Now: Billed = 3000, Credits = 1000, Net Billed = 2000, Paid = 3000
  // Overpayment Liability = 3000 - 2000 = 1000 (100,000 paise)
  const amounts = JSON.parse(sql(`SELECT public.member_refund_amounts('${inv1}');`));
  if (amounts.memberCreditPaise !== 100000) {
    throw Error(`Expected memberCreditPaise 100000, got ${amounts.memberCreditPaise}`);
  }
  checks++;
  console.log('PASS: member credit note creates explicit memberCreditPaise liability (100000 paise)');

  console.log('\n--- Scenario 3: Atomic Refund Reservations and Bounds (OPS-05 / ACC-20) ---');

  // Case 1: Request ₹600 (60,000 paise) refund
  const refund1 = id(120);
  const req1 = JSON.parse(sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(121)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund1}',
        'action', 'request',
        'amountPaise', 60000,
        'reason', 'Partial refund of credit balance',
        'expectedVersion', null,
        'expected', null,
        'method', null,
        'reference', null,
        'evidence', null,
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      )
    );
  `));
  asserts(`SELECT state FROM public.member_refund_events WHERE case_id = '${refund1}' ORDER BY version DESC LIMIT 1;`, 'requested', 'refund 1 requested');

  // Approve Case 1: reserves ₹600
  const app1 = JSON.parse(sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(122)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund1}',
        'action', 'approve',
        'amountPaise', 60000,
        'reason', 'Approved by owner',
        'expectedVersion', 1,
        'expected', jsonb_build_object('billedPaise', 300000, 'paidPaise', 300000, 'creditPaise', 100000, 'returnedPaise', 0, 'reservedPaise', 0),
        'method', null,
        'reference', null,
        'evidence', null,
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );
  `));
  asserts(`SELECT state FROM public.member_refund_events WHERE case_id = '${refund1}' ORDER BY version DESC LIMIT 1;`, 'approved', 'refund 1 approved and reserved');

  // Available refund is now 100,000 - 60,000 = 40,000 paise
  const balAfterApp1 = JSON.parse(sql(`SELECT public.member_refund_amounts('${inv1}');`));
  if (balAfterApp1.availableRefundPaise !== 40000 || balAfterApp1.reservedPaise !== 60000) {
    throw Error(`Expected available 40000 and reserved 60000, got ${JSON.stringify(balAfterApp1)}`);
  }
  checks++;
  console.log('PASS: refund 1 approval atomically reserves 60000 paise; available drops to 40000 paise');

  // Case 2: Request ₹500 (50,000 paise) refund
  const refund2 = id(130);
  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(131)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund2}',
        'action', 'request',
        'amountPaise', 50000,
        'reason', 'Competing refund request',
        'expectedVersion', null,
        'expected', null,
        'method', null,
        'reference', null,
        'evidence', null,
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      )
    );
  `);

  // Attempting to approve Case 2 for 50,000 paise must FAIL because available is only 40,000 paise
  rejects(
    `SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(132)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund2}',
        'action', 'approve',
        'amountPaise', 50000,
        'reason', 'Attempting over-approval',
        'expectedVersion', 1,
        'expected', jsonb_build_object('billedPaise', 300000, 'paidPaise', 300000, 'creditPaise', 100000, 'returnedPaise', 0, 'reservedPaise', 60000),
        'method', null,
        'reference', null,
        'evidence', null,
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );`,
    'REFUND_EXCEEDS_AVAILABLE'
  );

  // Case 3: Request and approve ₹400 (40,000 paise) refund
  const refund3 = id(140);
  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(141)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund3}',
        'action', 'request',
        'amountPaise', 40000,
        'reason', 'Remaining available balance',
        'expectedVersion', null,
        'expected', null,
        'method', null,
        'reference', null,
        'evidence', null,
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      )
    );
  `);

  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(142)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund3}',
        'action', 'approve',
        'amountPaise', 40000,
        'reason', 'Approve remaining balance',
        'expectedVersion', 1,
        'expected', jsonb_build_object('billedPaise', 300000, 'paidPaise', 300000, 'creditPaise', 100000, 'returnedPaise', 0, 'reservedPaise', 60000),
        'method', null,
        'reference', null,
        'evidence', null,
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );
  `);

  const balAllReserved = JSON.parse(sql(`SELECT public.member_refund_amounts('${inv1}');`));
  if (balAllReserved.availableRefundPaise !== 0 || balAllReserved.reservedPaise !== 100000) {
    throw Error(`Expected 0 available and 100000 reserved, got ${JSON.stringify(balAllReserved)}`);
  }
  checks++;
  console.log('PASS: cumulative refund reservations exactly equal total liability (100000 paise reserved, 0 available)');

  // Dispatch Case 1
  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(123)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund1}',
        'action', 'dispatch',
        'amountPaise', 60000,
        'reason', 'Dispatched via UPI refund',
        'expectedVersion', 2,
        'expected', null,
        'method', 'upi',
        'reference', 'UPI-REFUND-600',
        'evidence', 'Initiated bank transfer via UPI app',
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );
  `);

  // Complete Return Case 1: recipientConfirmed = true
  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(124)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund1}',
        'action', 'return',
        'amountPaise', 60000,
        'reason', 'Recipient confirmed funds received in bank',
        'expectedVersion', 3,
        'expected', null,
        'method', 'upi',
        'reference', 'UPI-REFUND-600',
        'evidence', 'UTR bank reference verified and confirmed',
        'occurredAt', now()::text,
        'recipientConfirmed', true,
        'exceptionReason', 'Refund dispatched via UPI per member bank details'
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );
  `);

  const balAfterReturn1 = JSON.parse(sql(`SELECT public.member_refund_amounts('${inv1}');`));
  if (balAfterReturn1.returnedPaise !== 60000 || balAfterReturn1.reservedPaise !== 40000) {
    throw Error(`Expected returned 60000 and reserved 40000, got ${JSON.stringify(balAfterReturn1)}`);
  }
  checks++;
  console.log('PASS: refund 1 return completed: returnedPaise = 60000, reservedPaise = 40000');

  // Dispatch Case 3
  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(143)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund3}',
        'action', 'dispatch',
        'amountPaise', 40000,
        'reason', 'Dispatched to member UPI',
        'expectedVersion', 2,
        'expected', null,
        'method', 'upi',
        'reference', 'UPI-REFUND-400-FAILED',
        'evidence', 'Dispatched payout transaction',
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );
  `);

  // Uncertain failure on Case 3 does NOT automatically release reservation!
  const balWhileDispatched = JSON.parse(sql(`SELECT public.member_refund_amounts('${inv1}');`));
  if (balWhileDispatched.reservedPaise !== 40000) {
    throw Error(`Reservation prematurely released during dispatched state!`);
  }
  checks++;
  console.log('PASS: dispatched/uncertain refund does not release reservation');

  // Reconcile Failure: Explicit operator reconciliation releases reservation
  sql(`
    SELECT public.transition_member_refund(
      '${org1}', '${owner1}', jsonb_build_object(
        'key', '${id(144)}',
        'invoiceId', '${inv1}',
        'refundId', '${refund3}',
        'action', 'reconcile_failure',
        'amountPaise', 40000,
        'reason', 'UPI transfer failed due to invalid recipient VPA',
        'expectedVersion', 3,
        'expected', null,
        'method', null,
        'reference', null,
        'evidence', 'Bank statement shows transaction reversed and bounced',
        'occurredAt', null,
        'recipientConfirmed', false,
        'exceptionReason', null
      ),
      jsonb_build_object('actorId', '${owner1}', 'verifiedAt', now()::text, 'expiresAt', (now() + interval '900 seconds')::text)
    );
  `);

  const balAfterReconcile = JSON.parse(sql(`SELECT public.member_refund_amounts('${inv1}');`));
  if (balAfterReconcile.reservedPaise !== 0 || balAfterReconcile.availableRefundPaise !== 40000) {
    throw Error(`Expected reserved 0 and available 40000, got ${JSON.stringify(balAfterReconcile)}`);
  }
  checks++;
  console.log('PASS: failed refund releases reservation ONLY after explicit reconcile_failure');

  console.log('\n--- Scenario 4: Reconciliation Queue & Duplicate Reference Detection (OPS-06 / ACC-26) ---');

  // Insert a second payment with identical UPI reference to test duplicate detection
  const dupKey = id(150);
  sql(`
    INSERT INTO public.payments(id, invoice_id, amount, method, reference, recorded_by, paid_at, evidence_type)
    VALUES (gen_random_uuid(), '${inv1}', 100.00, 'upi', 'UPI-TXN-12345', '${owner1}', now(), 'manual_upi');
  `);

  const queue = JSON.parse(sql(`SELECT public.get_payment_reconciliation_queue('${org1}', '${mess1}');`));

  asserts(
    `SELECT count(*) FROM jsonb_array_elements('${JSON.stringify(queue.duplicateReferences)}'::jsonb);`,
    '1',
    'reconciliation queue detects exactly 1 duplicate reference group'
  );

  const dupGroup = queue.duplicateReferences[0];
  if (dupGroup.reference !== 'UPI-TXN-12345' || dupGroup.occurrence_count !== 2) {
    throw Error(`Duplicate reference details mismatch: ${JSON.stringify(dupGroup)}`);
  }
  checks++;
  console.log('PASS: duplicate UPI reference flagged with exact occurrence count 2 and payment details');

  if (dupGroup.payments[0].evidenceType !== 'manual_upi') {
    throw Error(`Expected manual_upi evidenceType, got ${dupGroup.payments[0].evidenceType}`);
  }
  checks++;
  console.log('PASS: manual UPI reference is NOT labelled provider_verified (labelled manual_upi)');

  console.log(`\nALL ${checks} NATIVE POSTGRESQL IMMUTABLE MONEY LEDGER CHECKS PASSED.`);
} finally {
  try {
    command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']);
  } catch {}
  rmSync(directory, { recursive: true, force: true });
}
