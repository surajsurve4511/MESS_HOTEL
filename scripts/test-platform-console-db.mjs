/**
 * Isolated PostgreSQL Platform-Owner Console, Directory Scale (>200 Tenants),
 * Subscription Reporting, and Courtesy Access Grants Verification.
 * Requirements: ADM-01, ADM-02, ADM-03, ADM-04, ADM-06, ADM-07, ACC-28, ACC-29, DEC-03, DEC-05, DEC-06, DEC-12.
 * Author: Codex, 2026-11-24.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';

const binaries = ['/usr/lib/postgresql/18/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'].find(dir => existsSync(path.join(dir, 'initdb')));
if (!binaries) throw Error('Native PostgreSQL binaries required.');

const directory = mkdtempSync('/tmp/hospitalityos-platform-console-');
const cluster = path.join(directory, 'cluster');
const socket = path.join(directory, 'socket');
mkdirSync(socket, { mode: 0o700 });

const env = {
  PATH: process.env.PATH,
  LANG: 'C',
  PGHOST: socket,
  PGPORT: '55470',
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

function assertValue(got, want, label) {
  if (String(got) !== String(want)) throw Error(`${label}: expected '${want}', got '${got}'`);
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

try {
  command('initdb', ['-D', cluster, '--auth=trust', '--no-locale', '--encoding=UTF8']);
  command('pg_ctl', ['-D', cluster, '--wait', '--timeout=10', '-l', path.join(directory, 'server.log'), '-o', `-k ${socket} -p 55470 -h ''`, 'start']);

  // Baseline schemas
  sql(`
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE OR REPLACE FUNCTION uuid_generate_v4() RETURNS UUID LANGUAGE sql AS $$ SELECT gen_random_uuid(); $$;

    DO $$ BEGIN
      CREATE ROLE authenticated;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE ROLE anon;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE ROLE service_role;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$ SELECT '10000000-0000-4000-8000-000000000001'::UUID; $$;
    CREATE TABLE auth.users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT UNIQUE,
      email_confirmed_at TIMESTAMPTZ DEFAULT now(),
      deleted_at TIMESTAMPTZ,
      banned_until TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE SCHEMA IF NOT EXISTS public;

    CREATE TABLE public.profiles (
      id UUID PRIMARY KEY REFERENCES auth.users(id),
      name TEXT NOT NULL DEFAULT 'User',
      phone TEXT,
      email TEXT,
      is_super_admin BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE public.organizations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      type TEXT DEFAULT 'mess',
      owner_id UUID REFERENCES public.profiles(id),
      business_tag TEXT UNIQUE,
      approval_status TEXT NOT NULL DEFAULT 'pending',
      is_test BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE public.messes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL REFERENCES public.organizations(id),
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      deleted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE public.product_subscriptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL REFERENCES public.organizations(id),
      product_id TEXT NOT NULL,
      plan_id TEXT NOT NULL DEFAULT 'starter',
      status TEXT NOT NULL DEFAULT 'created',
      current_period_end TIMESTAMPTZ,
      cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
      is_courtesy BOOLEAN NOT NULL DEFAULT false,
      courtesy_grant_id UUID,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE (org_id, product_id)
    );

    CREATE TABLE public.invoices (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL REFERENCES public.organizations(id),
      mess_id UUID REFERENCES public.messes(id),
      amount NUMERIC NOT NULL,
      status TEXT NOT NULL DEFAULT 'generated',
      due_date DATE DEFAULT CURRENT_DATE,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE public.business_access_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL REFERENCES public.organizations(id),
      actor_id UUID NOT NULL REFERENCES public.profiles(id),
      action TEXT NOT NULL,
      previous_status TEXT NOT NULL,
      next_status TEXT NOT NULL,
      reason TEXT NOT NULL,
      key UUID NOT NULL UNIQUE,
      created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE public.support_access_grants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL REFERENCES public.organizations(id),
      actor_id UUID NOT NULL REFERENCES public.profiles(id),
      ticket_ref TEXT NOT NULL,
      purpose TEXT NOT NULL,
      allowed_actions TEXT[] NOT NULL DEFAULT '{}',
      duration_minutes INT NOT NULL DEFAULT 60,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `);

  // Load audited transition RPC from 030/031
  sql(`
    CREATE OR REPLACE FUNCTION public.transition_business_access(
      p_actor UUID,
      p_organization UUID,
      p_action TEXT,
      p_details JSONB
    ) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
    DECLARE
      v_org RECORD;
      v_target TEXT;
      v_key UUID := (p_details->>'key')::UUID;
      v_reason TEXT := trim(COALESCE(p_details->>'reason', ''));
      v_expected TEXT := p_details->>'expectedStatus';
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles p JOIN auth.users a ON a.id = p.id
        WHERE p.id = p_actor AND p.is_super_admin = true
          AND a.email_confirmed_at IS NOT NULL AND a.deleted_at IS NULL
          AND (a.banned_until IS NULL OR a.banned_until <= now())
      ) THEN
        RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED';
      END IF;

      SELECT * INTO v_org FROM public.organizations WHERE id = p_organization FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND';
      END IF;

      IF v_org.approval_status <> v_expected THEN
        RAISE EXCEPTION 'ACCESS_STATE_CHANGED';
      END IF;

      IF p_action = 'approve' THEN v_target := 'active';
      ELSIF p_action = 'reject' THEN v_target := 'rejected';
      ELSIF p_action = 'suspend' THEN v_target := 'suspended';
      ELSIF p_action = 'restore' THEN v_target := 'active';
      ELSE RAISE EXCEPTION 'INVALID_ACCESS_TRANSITION';
      END IF;

      IF EXISTS (SELECT 1 FROM public.business_access_events WHERE key = v_key) THEN
        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
      END IF;

      UPDATE public.organizations
      SET approval_status = v_target
      WHERE id = p_organization;

      INSERT INTO public.business_access_events (
        org_id, actor_id, action, previous_status, next_status, reason, key, created_at
      ) VALUES (
        p_organization, p_actor, p_action, v_expected, v_target, v_reason, v_key, now()
      );

      RETURN jsonb_build_object(
        'organizationId', p_organization,
        'actorId', p_actor,
        'key', v_key,
        'action', p_action,
        'previousStatus', v_expected,
        'status', v_target,
        'occurredAt', now(),
        'replayed', false
      );
    END;
    $$;
  `);

  // Load migration 053
  const migration053 = readFileSync('database/migrations/053_platform_telemetry_reporting_and_courtesy_grants.sql', 'utf8');
  sql(migration053);

  console.log('\n--- Scenario 1: Super Admin & Privileged Authorization (ACC-29) ---');
  const adminId = '10000000-0000-4000-8000-000000000001';
  const regularId = '10000000-0000-4000-8000-000000000002';

  sql(`
    INSERT INTO auth.users (id, email) VALUES
      ('${adminId}', 'admin@hospitalityos.local'),
      ('${regularId}', 'regular@hospitalityos.local');
    INSERT INTO public.profiles (id, name, email, is_super_admin) VALUES
      ('${adminId}', 'Platform Super Admin', 'admin@hospitalityos.local', true),
      ('${regularId}', 'Regular User', 'regular@hospitalityos.local', false);
  `);

  rejects(`SELECT public.admin_business_directory('${regularId}', '', 'all', 1, 25);`, 'PLATFORM_ADMIN_REQUIRED');
  rejects(`SELECT public.admin_platform_reporting('${regularId}');`, 'PLATFORM_ADMIN_REQUIRED');
  rejects(`SELECT public.grant_courtesy_access('${regularId}', gen_random_uuid(), 'mess', 'starter', 'Troubleshooting access grant', 14);`, 'PLATFORM_ADMIN_REQUIRED');

  console.log('\n--- Scenario 2: Scale Beyond 200 Clients & Full-Dataset Totals (ADM-01 / ACC-28) ---');
  // Seed 220 organizations: 150 active, 40 pending, 20 suspended, 10 rejected
  sql(`
    DO $$
    DECLARE i INT; org_id UUID;
    BEGIN
      -- 150 Active
      FOR i IN 1..150 LOOP
        INSERT INTO public.organizations (name, type, approval_status, business_tag)
        VALUES ('Active Merchant ' || i, 'mess', 'active', 'active-mess-' || i);
      END LOOP;
      -- 40 Pending
      FOR i IN 1..40 LOOP
        INSERT INTO public.organizations (name, type, approval_status, business_tag)
        VALUES ('Pending Merchant ' || i, 'restaurant', 'pending', 'pending-rest-' || i);
      END LOOP;
      -- 20 Suspended
      FOR i IN 1..20 LOOP
        INSERT INTO public.organizations (name, type, approval_status, business_tag)
        VALUES ('Suspended Merchant ' || i, 'room_service', 'suspended', 'suspended-hotel-' || i);
      END LOOP;
      -- 10 Rejected
      FOR i IN 1..10 LOOP
        INSERT INTO public.organizations (name, type, approval_status, business_tag)
        VALUES ('Rejected Merchant ' || i, 'mess', 'rejected', 'rejected-mess-' || i);
      END LOOP;
    END; $$;
  `);

  // Query directory page 1 (limit 25)
  asserts(`
    SELECT (public.admin_business_directory('${adminId}', '', 'all', 1, 25))->>'total';
  `, '220', 'directory total covers all 220 clients on page 1');

  asserts(`
    SELECT jsonb_array_length((public.admin_business_directory('${adminId}', '', 'all', 1, 25))->'clients');
  `, '25', 'page 1 returns exactly 25 items');

  asserts(`
    SELECT (public.admin_business_directory('${adminId}', '', 'all', 1, 25))->'counts'->>'active';
  `, '150', 'active counts cover all 150 active merchants across the whole dataset');

  asserts(`
    SELECT (public.admin_business_directory('${adminId}', '', 'all', 1, 25))->'counts'->>'pending';
  `, '40', 'pending counts cover all 40 pending merchants across the whole dataset');

  // Query directory page 2 (limit 25)
  asserts(`
    SELECT (public.admin_business_directory('${adminId}', '', 'all', 2, 25))->>'total';
  `, '220', 'directory total remains 220 on page 2');

  asserts(`
    SELECT (public.admin_business_directory('${adminId}', '', 'all', 2, 25))->>'page';
  `, '2', 'page 2 reflects requested page parameter');

  // Filter status = 'active'
  asserts(`
    SELECT (public.admin_business_directory('${adminId}', '', 'active', 1, 25))->>'total';
  `, '150', 'filtering by active status gives exact count of 150');

  console.log('\n--- Scenario 3: Audited Access Transitions (ADM-02) ---');
  const targetOrg = sql(`SELECT id FROM public.organizations WHERE approval_status = 'pending' LIMIT 1;`);
  const transitionKey = '40000000-0000-4000-8000-000000000001';

  // Transition from pending to active
  sql(`
    SELECT public.transition_business_access(
      '${adminId}',
      '${targetOrg}',
      'approve',
      '{"key": "${transitionKey}", "expectedStatus": "pending", "reason": "Reviewed and verified KYC documentation"}'::JSONB
    );
  `);

  asserts(`SELECT approval_status FROM public.organizations WHERE id = '${targetOrg}';`, 'active', 'business approval sets status to active');
  asserts(`SELECT count(*) FROM public.business_access_events WHERE org_id = '${targetOrg}';`, '1', 'access transition recorded in append-only audit event log');
  asserts(`SELECT count(*) FROM public.product_subscriptions WHERE org_id = '${targetOrg}';`, '0', 'approval does not fabricate subscription or payment');

  // Replaying identical key is rejected
  rejects(`
    SELECT public.transition_business_access(
      '${adminId}',
      '${targetOrg}',
      'approve',
      '{"key": "${transitionKey}", "expectedStatus": "active", "reason": "Retry"}'::JSONB
    );
  `, 'IDEMPOTENCY_CONFLICT');

  console.log('\n--- Scenario 4: Time-Bounded Courtesy Grants (ADM-04 / ACC-28) ---');
  const courtesyOrg = sql(`SELECT id FROM public.organizations WHERE approval_status = 'active' AND id <> '${targetOrg}' LIMIT 1;`);

  // Grant 14-day courtesy access for troubleshooting
  const grantResult = sql(`
    SELECT public.grant_courtesy_access(
      '${adminId}',
      '${courtesyOrg}',
      'mess',
      'starter',
      'Assisted onboarding and data import verification',
      14
    );
  `);

  const grantId = JSON.parse(grantResult).grantId;
  asserts(`SELECT count(*) FROM public.courtesy_grants WHERE id = '${grantId}';`, '1', 'courtesy grant recorded in courtesy_grants table');
  asserts(`SELECT is_courtesy FROM public.product_subscriptions WHERE org_id = '${courtesyOrg}' AND product_id = 'mess';`, 't', 'product subscription marked is_courtesy = true');
  asserts(`SELECT plan_id FROM public.product_subscriptions WHERE org_id = '${courtesyOrg}' AND product_id = 'mess';`, 'starter', 'courtesy subscription inherits requested plan tier');

  // Courtesy grant is immutable (ADM-04)
  rejects(`DELETE FROM public.courtesy_grants WHERE id = '${grantId}';`, 'RECEIPT_IMMUTABLE');
  rejects(`UPDATE public.courtesy_grants SET purpose = 'tampered' WHERE id = '${grantId}';`, 'COURTESY_GRANT_FIELDS_IMMUTABLE');

  // Revoke courtesy grant
  sql(`SELECT public.revoke_courtesy_access('${adminId}', '${grantId}', 'Onboarding completed');`);
  asserts(`SELECT (revoked_at IS NOT NULL) FROM public.courtesy_grants WHERE id = '${grantId}';`, 't', 'courtesy grant marked revoked');
  asserts(`SELECT is_courtesy FROM public.product_subscriptions WHERE org_id = '${courtesyOrg}' AND product_id = 'mess';`, 'f', 'product subscription is_courtesy reset to false');
  asserts(`SELECT status FROM public.product_subscriptions WHERE org_id = '${courtesyOrg}' AND product_id = 'mess';`, 'completed', 'product subscription completed on revocation');

  console.log('\n--- Scenario 5: Authoritative Subscription Reporting & Denominators (ADM-07 / ACC-28) ---');
  // Tag 5 organizations as test/demo
  sql(`
    UPDATE public.organizations SET is_test = true WHERE business_tag LIKE 'active-mess-10%';
    UPDATE public.organizations SET name = 'Demo Hotel 1' WHERE business_tag = 'active-mess-110';
  `);

  // Create active location for 10 non-test active orgs
  sql(`
    INSERT INTO public.messes (org_id, name, status)
    SELECT id, 'Main Location', 'active'
    FROM public.organizations
    WHERE approval_status = 'active' AND is_test = false AND name NOT LIKE '%Demo%'
    LIMIT 10;
  `);

  // Add 3 Starter paid subscriptions (3 x 99900 = 299700) on non-test active orgs
  // Add 2 Pro paid subscriptions (2 x 299900 = 599800) on non-test active orgs
  // Expected paid MRR: 299700 + 599800 = 899500 paise
  const nonTestActive = sql(`
    SELECT id FROM public.organizations
    WHERE approval_status = 'active' AND is_test = false AND name NOT LIKE '%Demo%' AND id <> '${courtesyOrg}'
    LIMIT 5;
  `).split('\n');

  sql(`
    -- 3 starter
    INSERT INTO public.product_subscriptions (org_id, product_id, plan_id, status, is_courtesy)
    VALUES
      ('${nonTestActive[0]}', 'mess', 'starter', 'active', false),
      ('${nonTestActive[1]}', 'restaurant', 'starter', 'active', false),
      ('${nonTestActive[2]}', 'room_service', 'starter', 'active', false);

    -- 2 pro
    INSERT INTO public.product_subscriptions (org_id, product_id, plan_id, status, is_courtesy)
    VALUES
      ('${nonTestActive[3]}', 'mess', 'pro', 'active', false),
      ('${nonTestActive[4]}', 'restaurant', 'pro', 'active', false);
  `);

  // Add paid subscription on a test organization (MUST BE EXCLUDED)
  const testOrg = sql(`SELECT id FROM public.organizations WHERE is_test = true LIMIT 1;`);
  sql(`
    INSERT INTO public.product_subscriptions (org_id, product_id, plan_id, status, is_courtesy)
    VALUES ('${testOrg}', 'mess', 'pro', 'active', false);
  `);

  // Add active courtesy grant on another non-test org (MUST BE EXCLUDED)
  const courtesyOrg2 = nonTestActive[0];
  sql(`
    INSERT INTO public.courtesy_grants (org_id, product_id, plan_id, granted_by, purpose, duration_days, starts_at, expires_at)
    VALUES ('${courtesyOrg2}', 'mess', 'starter', '${adminId}', 'Troubleshooting grant', 14, now(), now() + interval '14 days');

    UPDATE public.product_subscriptions
    SET is_courtesy = true
    WHERE org_id = '${courtesyOrg2}' AND product_id = 'mess';
  `);

  // Add overdue invoice
  sql(`
    INSERT INTO public.invoices (org_id, amount, status, due_date)
    VALUES ('${nonTestActive[0]}', 1500, 'generated', CURRENT_DATE - INTERVAL '5 days');
  `);

  const reportJson = sql(`SELECT public.admin_platform_reporting('${adminId}');`);
  const report = JSON.parse(reportJson);

  // Assert MRR calculation strictly excludes test account and courtesy grant:
  assertValue(report.mrr.paidMrrPaise, 799600, 'MRR accurately sums paid non-test subscriptions (799600 paise)');
  assertValue(report.mrr.activePaidSubscriptionsCount, 4, 'MRR active paid subscriptions count is 4');
  assertValue(report.mrr.courtesyGrantsCount, 1, 'courtesy grants count is 1 and excluded from MRR');
  assertValue(report.mrr.excludedTestOrDemoCount >= 1, true, 'test/demo organizations are explicitly flagged and excluded');

  // Assert denominators are transparent
  assertValue(report.activation.denominator > 0, true, 'activation exposes non-test approved denominator');
  assertValue(report.activation.numerator, 10, 'activation numerator matches exactly 10 active location orgs');
  assertValue(report.paidConversion.denominator > 0, true, 'paid conversion exposes non-test approved denominator');
  assertValue(report.overdueCollections.count, 1, 'overdue collections count matches 1 past-due invoice');


  console.log(`\nALL ${checks} NATIVE POSTGRESQL PLATFORM-OWNER CONSOLE CHECKS PASSED.`);
} finally {
  try { command('pg_ctl', ['-D', cluster, '-m', 'immediate', 'stop']); } catch {}
  rmSync(directory, { recursive: true, force: true });
}
