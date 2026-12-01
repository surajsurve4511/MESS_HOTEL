import { checkLocationCompatibility } from './fixed-pilot-location-compatibility.mjs';
/**
 * Dedicated Fixed-Pilot Database Rollback & Catalog Parity Verification Harness
 * Tests forward migrations (035-039 plus 042), functional assertions, synthetic rollback,
 * and 100% catalog parity against baseline 034 without modifying migrations 001-034.
 * Native PostgreSQL temporary cluster; no remote Supabase connection.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { userInfo } from 'node:os';

const binaryRoot = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaryRoot) throw new Error('Install native PostgreSQL test binaries before running this rollback check.');

const directory = mkdtempSync('/tmp/hospitalityos-fixed-pilot-rollback-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const environment = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55458',
  PGDATABASE: 'postgres',
  PGUSER: userInfo().username,
  PGPASSWORD: '',
  PGSSLMODE: 'disable',
  PGCONNECT_TIMEOUT: '5',
  PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=5000'
};

function localCommand(binary, args, input) {
  const result = spawnSync(path.join(binaryRoot, binary), args, {
    env: environment,
    input,
    encoding: 'utf8',
    timeout: 25000
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.error?.message || `${binary} failed`);
  }
  return result.stdout;
}

const psqlArgs = ['-X', '--no-password', '--quiet', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1'];
const sql = input => localCommand('psql', psqlArgs, input);
const source = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');

function cleanup() {
  if (existsSync(path.join(cluster, 'postmaster.pid'))) {
    localCommand('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '--mode=fast', 'stop']);
  }
  if (directory.startsWith('/tmp/hospitalityos-fixed-pilot-rollback-')) {
    rmSync(directory, { recursive: true, force: true });
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    cleanup();
    process.exit(130);
  });
}

function getCatalogSnapshot() {
  const tables = sql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename;").trim();
  const functions = sql("SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' ORDER BY proname;").trim();
  const triggers = sql("SELECT tgname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT tgisinternal ORDER BY tgname;").trim();
  const defaults = sql("SELECT table_name || '.' || column_name || '=' || column_default FROM information_schema.columns WHERE table_schema='public' AND column_name='created_at' AND table_name IN ('member_collection_requests','member_fixed_contracts','member_contract_cancellations','member_invoice_credit_notes') ORDER BY table_name;").trim();
  const columns = sql("SELECT table_name || '.' || column_name || ':' || data_type FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, column_name;").trim();
  const constraints = sql("SELECT conname FROM pg_constraint con JOIN pg_namespace n ON n.oid=con.connamespace WHERE n.nspname='public' ORDER BY conname;").trim();
  const indexes = sql("SELECT indexname FROM pg_indexes WHERE schemaname='public' ORDER BY indexname;").trim();

  const repairedFunctions=sql("SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND proname IN ('cancel_fixed_member_contract','issue_member_credit_note','claim_product_checkout','apply_product_payment_event') ORDER BY proname;").trim();
  return { tables, functions, triggers, defaults, columns, constraints, indexes, repairedFunctions };
}

try {
  console.log('[1/8] Initializing isolated ephemeral PostgreSQL cluster...');
  localCommand('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  localCommand('pg_ctl', [
    '-D', cluster,
    '-l', path.join(directory, 'postgres.log'),
    '-o', `-k ${socket} -p 55458 -c listen_addresses='' -c shared_buffers=16MB -c fsync=off -c synchronous_commit=off -c autovacuum=off`,
    '--wait', '--timeout=10', 'start'
  ]);

  console.log('[2/8] Installing baseline 034 schema fixtures (foundation & migrations 021-031)...');
  sql(source('../apps/api/src/tests/foundation.schema.sql'));
  sql(source('../database/migrations/021_owner_workspace_bootstrap.sql'));
  sql(source('../database/migrations/029_resumable_business_setup.sql'));
  sql(source('../database/migrations/022_location_closure_checklist.sql'));
  sql(source('../database/migrations/023_location_closing.sql'));
  sql(source('../database/migrations/024_member_collections.sql'));
  sql(source('../database/migrations/025_fixed_member_contracts.sql'));
  sql(source('../database/migrations/026_fixed_contract_renewals.sql'));
  sql(source('../database/migrations/027_fixed_contract_cancellations.sql'));
  sql(source('../database/migrations/028_cancelled_contract_credit_notes.sql'));
  sql(source('../database/migrations/030_audited_business_access.sql'));
  sql(source('../database/migrations/031_reviewed_business_rejection.sql'));

  // Synthetic baseline columns/tables representing baseline state up to migration 034
  // Use the actual invitation table constraints instead of a reduced fixture.
  sql(source('../database/migrations/020_staff_invitations.sql').match(/CREATE TABLE public.staff_invitations[\s\S]*?\n\);/)[0]);
  sql("ALTER TABLE public.subscriber_attendance ADD COLUMN marked_by UUID, ADD COLUMN marked_at TIMESTAMPTZ; ALTER TABLE public.messes ADD COLUMN timezone TEXT DEFAULT 'Asia/Kolkata'; ALTER TABLE public.hotel_stays ADD COLUMN IF NOT EXISTS guest_token_hash TEXT;");
  sql("ALTER TABLE public.product_subscriptions ADD COLUMN checkout_claim UUID, ADD COLUMN checkout_claimed_at TIMESTAMPTZ, ADD COLUMN provider_subscription_id TEXT UNIQUE, ADD COLUMN last_event_at TIMESTAMPTZ, ADD COLUMN updated_at TIMESTAMPTZ DEFAULT now();");
  const paymentSource = source('../database/migrations/016_subscription_products.sql');
  sql(paymentSource.match(/CREATE TABLE IF NOT EXISTS public.product_payment_events[\s\S]*?\n\);/)[0]);
  sql(paymentSource.match(/CREATE OR REPLACE FUNCTION public.apply_product_payment_event[\s\S]*?END; \$\$;/)[0]);

  console.log('[3/8] Capturing catalog metadata snapshot for baseline 034...');
  sql(paymentSource.match(/CREATE OR REPLACE FUNCTION public.claim_product_checkout[\s\S]*?END; \$\$;/)[0]);
  const baseline = getCatalogSnapshot();
  const baselineTableCount = baseline.tables.split('\n').filter(Boolean).length;
  const baselineFuncCount = baseline.functions.split('\n').filter(Boolean).length;
  const baselineTrigCount = baseline.triggers.split('\n').filter(Boolean).length;
  console.log(` - Baseline: ${baselineTableCount} tables, ${baselineFuncCount} functions, ${baselineTrigCount} triggers.`);
  console.log(' - Baseline created_at defaults:\n   ' + baseline.defaults.split('\n').join('\n   '));

  console.log('[4/8] Applying forward migrations 035 -> 036 -> 037 -> 038 -> 039 -> 042...');
  sql(source('../database/migrations/035_fixed_meal_sessions.sql'));
  sql(source('../database/migrations/036_member_refunds.sql'));
  sql(source('../database/migrations/037_fixed_statement_archive.sql'));
  sql(source('../database/migrations/038_payment_event_inbox.sql'));
  sql(source('../database/migrations/039_fixed_pilot_resilience.sql'));
  checkLocationCompatibility(sql, source);

  const forward = getCatalogSnapshot();
  const forwardTableCount = forward.tables.split('\n').filter(Boolean).length;
  const forwardFuncCount = forward.functions.split('\n').filter(Boolean).length;
  const forwardTrigCount = forward.triggers.split('\n').filter(Boolean).length;
  console.log(` - Forward: ${forwardTableCount} tables (+${forwardTableCount - baselineTableCount}), ${forwardFuncCount} functions (+${forwardFuncCount - baselineFuncCount}), ${forwardTrigCount} triggers (+${forwardTrigCount - baselineTrigCount}).`);

  console.log('[5/8] Running functional assertions (fixedPilot.rollback.sql)...');
  sql(source('../apps/api/src/tests/fixedPilot.rollback.sql'));
  console.log(' - Functional assertions PASSED.');

  console.log('[6/8] Executing backward rollback: 039 -> 038 -> 037 -> 036 -> 035...');

  // Restore replaced baseline functions before removing pilot objects.
  for (const [file,name] of [['027_fixed_contract_cancellations.sql','cancel_fixed_member_contract'],['028_cancelled_contract_credit_notes.sql','issue_member_credit_note'],['016_subscription_products.sql','claim_product_checkout'],['016_subscription_products.sql','apply_product_payment_event']]) {
    const original=source('../database/migrations/'+file).match(new RegExp('CREATE (?:OR REPLACE )?FUNCTION public\\.'+name+'\\b[\\s\\S]*?END; \\$\\$;'))[0];
    sql(original.replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));
  }

  // Rollback 038 (038_payment_event_inbox.sql)
  sql(`
  BEGIN;
  DROP FUNCTION IF EXISTS public.complete_payment_webhook(UUID, UUID, JSONB);
  DROP FUNCTION IF EXISTS public.fail_payment_webhook(UUID, UUID);
  DROP FUNCTION IF EXISTS public.claim_payment_webhooks();
  DROP FUNCTION IF EXISTS public.receive_payment_webhook(TEXT, TEXT, TEXT);
  DROP TABLE IF EXISTS public.payment_events_inbox CASCADE;
  NOTIFY pgrst, 'reload schema';
  COMMIT;
  `);

  // Rollback 037 (037_fixed_statement_archive.sql)
  sql(`
  BEGIN;
  DROP FUNCTION IF EXISTS public.archive_fixed_location(UUID, UUID, UUID, UUID, TEXT);
  DROP FUNCTION IF EXISTS public.resolve_fixed_location_access(UUID, UUID, UUID, UUID, TEXT);
  DROP FUNCTION IF EXISTS public.fixed_location_closeout(UUID, UUID, UUID);
  DROP FUNCTION IF EXISTS public.read_fixed_member_statement(UUID, UUID, UUID, INTEGER);

  DROP TABLE IF EXISTS public.location_access_closeouts CASCADE;
  DROP TABLE IF EXISTS public.location_archive_receipts CASCADE;

  CREATE OR REPLACE FUNCTION public.protect_location_lifecycle() RETURNS TRIGGER
  LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
  BEGIN
   IF TG_OP='INSERT' THEN
    IF NEW.lifecycle_state<>'active' OR NEW.closing_at IS NOT NULL OR NEW.closing_by IS NOT NULL OR NEW.closing_event_id IS NOT NULL THEN
     RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
    END IF;
   ELSIF ROW(NEW.is_active,NEW.org_id) IS DISTINCT FROM ROW(OLD.is_active,OLD.org_id) THEN
    RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
   ELSIF ROW(NEW.lifecycle_state,NEW.closing_at,NEW.closing_by,NEW.closing_event_id)
         IS DISTINCT FROM ROW(OLD.lifecycle_state,OLD.closing_at,OLD.closing_by,OLD.closing_event_id) THEN
    IF OLD.lifecycle_state<>'active' OR NEW.lifecycle_state<>'closing' OR NOT EXISTS(
     SELECT 1 FROM public.location_lifecycle_events e WHERE e.id=NEW.closing_event_id AND e.org_id=NEW.org_id
      AND e.mess_id=NEW.id AND e.actor_id=NEW.closing_by AND e.created_at=NEW.closing_at
      AND e.from_state=OLD.lifecycle_state AND e.to_state=NEW.lifecycle_state
    ) THEN RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED'; END IF;
   END IF;
   RETURN NEW;
  END; $$;
  REVOKE ALL ON FUNCTION public.protect_location_lifecycle() FROM PUBLIC,anon,authenticated,service_role;
  NOTIFY pgrst, 'reload schema';
  COMMIT;
  `);

  // Rollback 036 (036_member_refunds.sql)
  sql(`
  BEGIN;
  CREATE OR REPLACE FUNCTION public.location_closure_checklist(p_org UUID,p_actor UUID,p_mess UUID)
  RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
  BEGIN
   PERFORM 1 FROM public.organizations WHERE id=p_org AND owner_id=p_actor AND approval_status IN ('pending','active');
   IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
   PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org;
   IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
   RETURN jsonb_build_object('locationId',p_mess,'generatedAt',statement_timestamp(),'canArchive',false,
     'coverage','legacy_readiness_only','counts',jsonb_build_object(
       'active_members',(SELECT count(*) FROM public.subscribers WHERE mess_id=p_mess AND COALESCE(status,'unknown') NOT IN ('cancelled','expired')),
       'member_credit_balances',(SELECT count(*) FROM public.subscribers WHERE mess_id=p_mess AND (balance_credits IS NULL OR balance_credits<>0)),
       'invoice_balances',(SELECT count(*) FROM public.invoices i WHERE i.mess_id=p_mess
         AND (i.amount_due IS NULL OR i.amount_due<>(SELECT COALESCE(sum(p.amount),0) FROM public.payments p WHERE p.invoice_id=i.id))),
       'open_pos_orders',(SELECT count(*) FROM public.pos_orders WHERE mess_id=p_mess AND COALESCE(status,'unknown') NOT IN ('completed','cancelled')),
       'unsettled_tabs',(SELECT count(*) FROM public.pos_orders WHERE mess_id=p_mess AND COALESCE(payment_method,'unknown') IN ('tab','unknown') AND COALESCE(status,'unknown')<>'cancelled'),
       'open_restaurant_orders',(SELECT count(*) FROM public.restaurant_orders WHERE mess_id=p_mess AND COALESCE(status,'unknown') NOT IN ('completed','cancelled','voided','rejected')),
       'unpaid_restaurant_orders',(SELECT count(*) FROM public.restaurant_orders WHERE mess_id=p_mess AND COALESCE(status,'unknown') NOT IN ('cancelled','voided','rejected') AND COALESCE(payment_status,'unknown')<>'paid'),
       'active_table_sessions',(SELECT count(*) FROM public.table_sessions WHERE mess_id=p_mess AND is_active AND expires_at>statement_timestamp()),
       'active_stays',(SELECT count(*) FROM public.hotel_stays s JOIN public.hotel_rooms r ON r.id=s.room_id WHERE r.mess_id=p_mess AND r.org_id=p_org AND s.org_id=p_org AND s.status='active'),
       'room_folio_balances',(SELECT count(*) FROM public.hotel_stays s JOIN public.hotel_rooms r ON r.id=s.room_id WHERE r.mess_id=p_mess AND r.org_id=p_org AND s.org_id=p_org
         AND (SELECT COALESCE(sum(o.total_paise),0) FROM public.service_orders o WHERE o.stay_id=s.id AND o.org_id=p_org AND o.status<>'cancelled')
         <>(SELECT COALESCE(sum(p.amount_paise),0) FROM public.stay_folio_payments p WHERE p.stay_id=s.id AND p.org_id=p_org)),
       'open_service_orders',(SELECT count(*) FROM public.service_orders WHERE mess_id=p_mess AND org_id=p_org AND status NOT IN ('delivered','cancelled')),
       'open_reservations',(SELECT count(*) FROM public.table_reservations WHERE mess_id=p_mess AND COALESCE(status,'unknown') NOT IN ('completed','cancelled','no_show')),
       'pending_dispatches',(SELECT count(*) FROM public.dispatch_orders WHERE to_mess_id=p_mess AND org_id=p_org AND COALESCE(status,'unknown') NOT IN ('completed','cancelled')),
       'inventory_balances',(SELECT count(*) FROM public.mess_inventory WHERE mess_id=p_mess AND (current_stock IS NULL OR current_stock<>0))
     ));
  END; $$;
  REVOKE ALL ON FUNCTION public.location_closure_checklist(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
  GRANT EXECUTE ON FUNCTION public.location_closure_checklist(UUID,UUID,UUID) TO service_role;

  DROP FUNCTION IF EXISTS public.member_invoice_refund_blocked(UUID);
  DROP FUNCTION IF EXISTS public.read_member_refund_balances(UUID, UUID, UUID[]);
  DROP FUNCTION IF EXISTS public.read_member_refunds(UUID, UUID, UUID, INTEGER);
  DROP FUNCTION IF EXISTS public.transition_member_refund(UUID, UUID, JSONB, JSONB);
  DROP FUNCTION IF EXISTS public.member_refund_authority(UUID, UUID, UUID, BOOLEAN, JSONB, BOOLEAN);
  DROP FUNCTION IF EXISTS public.member_refund_amounts(UUID);

  DROP TABLE IF EXISTS public.member_refund_events CASCADE;
  DROP TABLE IF EXISTS public.member_refund_cases CASCADE;
  NOTIFY pgrst, 'reload schema';
  COMMIT;
  `);

  // Rollback 035 (035_fixed_meal_sessions.sql)
  sql(`
  BEGIN;
  DROP TRIGGER IF EXISTS fixed_redemption_required ON public.subscriber_attendance;

  DROP FUNCTION IF EXISTS public.freeze_due_fixed_meal_sessions();
  DROP FUNCTION IF EXISTS public.set_fixed_meal_participation(UUID, UUID, UUID, UUID, UUID, UUID, BOOLEAN);
  DROP FUNCTION IF EXISTS public.guard_fixed_redemption_attendance();
  DROP FUNCTION IF EXISTS public.redeem_fixed_member_meal(UUID, UUID, UUID, UUID, UUID, UUID, TEXT);
  DROP FUNCTION IF EXISTS public.close_fixed_meal_session(UUID, UUID, UUID, UUID);
  DROP FUNCTION IF EXISTS public.read_fixed_meal_sessions(UUID, UUID, UUID, DATE);
  DROP FUNCTION IF EXISTS public.configure_fixed_meal_session(UUID, UUID, UUID, DATE, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ, INTEGER);
  DROP FUNCTION IF EXISTS public.freeze_fixed_meal_session(UUID);
  DROP FUNCTION IF EXISTS public.fixed_meal_roster(UUID, TIMESTAMPTZ);
  DROP FUNCTION IF EXISTS public.fixed_meal_authority(UUID, UUID, UUID, BOOLEAN, BOOLEAN);

  DROP TABLE IF EXISTS public.fixed_meal_participation_events CASCADE;
  DROP TABLE IF EXISTS public.member_meal_redemptions CASCADE;
  DROP TABLE IF EXISTS public.mess_meal_sessions CASCADE;

  ALTER TABLE public.member_collection_requests ALTER COLUMN created_at SET DEFAULT now();
  ALTER TABLE public.member_fixed_contracts ALTER COLUMN created_at SET DEFAULT now();
  ALTER TABLE public.member_contract_cancellations ALTER COLUMN created_at SET DEFAULT now();
  ALTER TABLE public.member_invoice_credit_notes ALTER COLUMN created_at SET DEFAULT now();
  NOTIFY pgrst, 'reload schema';
  COMMIT;
  `);
  console.log(' - Rollback 039 -> 038 -> 037 -> 036 -> 035 executed cleanly.');

  console.log('[7/8] Verifying 100% catalog parity between baseline 034 and post-rollback state...');
  const postRollback = getCatalogSnapshot();

  const diffs = [];
  if (baseline.tables !== postRollback.tables) {
    diffs.push(`Tables mismatch:\nBaseline:\n${baseline.tables}\nPostRollback:\n${postRollback.tables}`);
  }
  if (baseline.functions !== postRollback.functions) {
    diffs.push(`Functions mismatch:\nBaseline:\n${baseline.functions}\nPostRollback:\n${postRollback.functions}`);
  }
  if (baseline.triggers !== postRollback.triggers) {
    diffs.push(`Triggers mismatch:\nBaseline:\n${baseline.triggers}\nPostRollback:\n${postRollback.triggers}`);
  }
  if (baseline.defaults !== postRollback.defaults) {
    diffs.push(`Defaults mismatch:\nBaseline:\n${baseline.defaults}\nPostRollback:\n${postRollback.defaults}`);
  }
  if (baseline.columns !== postRollback.columns) {
    diffs.push(`Columns mismatch:\nBaseline:\n${baseline.columns}\nPostRollback:\n${postRollback.columns}`);
  }
  if (baseline.constraints !== postRollback.constraints) {
    diffs.push(`Constraints mismatch:\nBaseline:\n${baseline.constraints}\nPostRollback:\n${postRollback.constraints}`);
  }
  if (baseline.indexes !== postRollback.indexes) {
    diffs.push(`Indexes mismatch:\nBaseline:\n${baseline.indexes}\nPostRollback:\n${postRollback.indexes}`);
  }

  if(baseline.repairedFunctions!==postRollback.repairedFunctions)diffs.push('Repaired baseline function definitions differ after rollback');

  if (diffs.length > 0) {
    console.error('FAILED: Catalog diffs detected after rollback:\n' + diffs.join('\n\n'));
    throw new Error(`Rollback failed with ${diffs.length} catalog mismatches.`);
  }

  console.log(' - ZERO catalog diffs detected. 100% catalog parity confirmed!');

  console.log('[8/8] Testing forward re-application and re-assertion (035->039, then 042)...');
  sql(source('../database/migrations/035_fixed_meal_sessions.sql'));
  sql(source('../database/migrations/036_member_refunds.sql'));
  sql(source('../database/migrations/037_fixed_statement_archive.sql'));
  sql(source('../database/migrations/038_payment_event_inbox.sql'));
  sql(source('../database/migrations/039_fixed_pilot_resilience.sql'));
  checkLocationCompatibility(sql, source);
  sql(source('../apps/api/src/tests/fixedPilot.rollback.sql'));
  console.log(' - Forward re-application and functional tests PASSED cleanly.');

  console.log('\nPASS: All fixed-pilot rollback and catalog parity verifications succeeded!');
} finally {
  cleanup();
}
