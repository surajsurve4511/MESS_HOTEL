-- Migration 050: SaaS Payment Lifecycle, Reconciliation, and Mode Isolation (IMP-08)
-- Implements: SUB-03, SUB-04, SUB-06, SUB-10, INT-04, ACC-09, ACC-10, ACC-11, ACC-26
-- Author: Codex, 2026-11-24

BEGIN;

-- 1. Mode Isolation & Cancellation Lifecycle on product_subscriptions
ALTER TABLE public.product_subscriptions
  ADD COLUMN IF NOT EXISTS provider_subscription_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS checkout_claim UUID,
  ADD COLUMN IF NOT EXISTS checkout_claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live')),
  ADD COLUMN IF NOT EXISTS cancellation_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_effective_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS restart_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS previous_provider_subscription_ids TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();

-- 2. Mode and Invoice ID on product_payment_events
ALTER TABLE public.product_payment_events
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live')),
  ADD COLUMN IF NOT EXISTS invoice_id TEXT;

-- 3. Dedicated SaaS Invoices Table (SUB-10 / ACC-26: Merchant & SaaS Ledgers Never Mix)
CREATE TABLE IF NOT EXISTS public.saas_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL REFERENCES public.product_subscriptions(id) ON DELETE RESTRICT,
  provider_invoice_id TEXT UNIQUE,
  provider_payment_id TEXT UNIQUE,
  invoice_number TEXT NOT NULL,
  billing_reason TEXT NOT NULL DEFAULT 'subscription_cycle' CHECK (billing_reason IN ('subscription_create', 'subscription_cycle', 'manual', 'restart')),
  product_id TEXT NOT NULL CHECK (product_id IN ('mess', 'restaurant', 'room_service')),
  plan_id TEXT NOT NULL CHECK (plan_id IN ('starter', 'pro')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'refunded', 'partially_refunded', 'void')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  paid_at TIMESTAMPTZ,
  mode TEXT NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_saas_invoices_org ON public.saas_invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_saas_invoices_sub ON public.saas_invoices(subscription_id);
CREATE INDEX IF NOT EXISTS idx_saas_invoices_mode ON public.saas_invoices(mode);

ALTER TABLE public.saas_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS saas_invoices_owner_select ON public.saas_invoices;
CREATE POLICY saas_invoices_owner_select ON public.saas_invoices
  FOR SELECT TO authenticated
  USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS saas_invoices_service_role ON public.saas_invoices;
CREATE POLICY saas_invoices_service_role ON public.saas_invoices
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- 4. Outbound Checkout Orders Table for Timeout & Idempotent Reconcile (SUB-04 / INT-04)
CREATE TABLE IF NOT EXISTS public.saas_subscription_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  product_id TEXT NOT NULL CHECK (product_id IN ('mess', 'restaurant', 'room_service')),
  plan_id TEXT NOT NULL CHECK (plan_id IN ('starter', 'pro')),
  claim_id UUID NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'created', 'reconciled', 'failed', 'cancelled')),
  provider_subscription_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_saas_subscription_orders_org ON public.saas_subscription_orders(org_id);
CREATE INDEX IF NOT EXISTS idx_saas_subscription_orders_claim ON public.saas_subscription_orders(claim_id);

ALTER TABLE public.saas_subscription_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS saas_orders_service_role ON public.saas_subscription_orders;
CREATE POLICY saas_orders_service_role ON public.saas_subscription_orders
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- 5. Updated claim_product_checkout with Mode Isolation & Restart Support (SUB-06 / SUB-10)
CREATE OR REPLACE FUNCTION public.claim_product_checkout(
  p_org_id UUID,
  p_product_id TEXT,
  p_plan_id TEXT,
  p_claim UUID,
  p_mode TEXT DEFAULT 'test'
)
RETURNS public.product_subscriptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sub public.product_subscriptions;
  is_cancelled_or_expired BOOLEAN;
BEGIN
  IF p_product_id NOT IN ('mess', 'restaurant', 'room_service') OR p_plan_id NOT IN ('starter', 'pro') THEN
    RAISE EXCEPTION 'INVALID_PRODUCT';
  END IF;

  IF p_mode NOT IN ('test', 'live') THEN
    RAISE EXCEPTION 'INVALID_MODE: mode must be test or live';
  END IF;

  PERFORM 1 FROM public.organizations WHERE id = p_org_id AND approval_status = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORG_NOT_ACTIVE';
  END IF;

  INSERT INTO public.product_subscriptions(org_id, product_id, plan_id, mode)
    VALUES (p_org_id, p_product_id, p_plan_id, p_mode)
    ON CONFLICT DO NOTHING;

  SELECT * INTO sub FROM public.product_subscriptions
    WHERE org_id = p_org_id AND product_id = p_product_id FOR UPDATE;

  -- Mode switch check on existing active subscription
  IF sub.provider_subscription_id IS NOT NULL AND sub.mode IS DISTINCT FROM p_mode THEN
    IF sub.status IN ('active', 'trial') AND (sub.current_period_end IS NULL OR sub.current_period_end > clock_timestamp()) THEN
      RAISE EXCEPTION 'MODE_SWITCH_FORBIDDEN: active % subscription cannot switch to % mode', sub.mode, p_mode;
    END IF;
  END IF;

  -- Restarting a cancelled or expired subscription (SUB-06):
  -- When cancellation is effective or status is cancelled, clear the old provider subscription
  -- to require an explicit fresh purchase flow rather than reusing an invalid provider object.
  is_cancelled_or_expired := (sub.status = 'cancelled') OR
                             (sub.cancel_at_period_end = true AND sub.current_period_end IS NOT NULL AND sub.current_period_end <= clock_timestamp()) OR
                             (sub.status = 'completed') OR
                             (sub.status = 'halted' AND sub.current_period_end IS NOT NULL AND sub.current_period_end <= clock_timestamp());

  IF is_cancelled_or_expired AND sub.provider_subscription_id IS NOT NULL THEN
    UPDATE public.product_subscriptions
    SET
      previous_provider_subscription_ids = array_append(previous_provider_subscription_ids, provider_subscription_id),
      provider_subscription_id = NULL,
      status = 'created',
      cancel_at_period_end = false,
      cancellation_requested_at = NULL,
      cancellation_confirmed_at = NULL,
      cancellation_effective_at = NULL,
      restart_count = restart_count + 1,
      mode = p_mode,
      plan_id = p_plan_id,
      checkout_claim = p_claim,
      checkout_claimed_at = clock_timestamp(),
      updated_at = clock_timestamp()
    WHERE id = sub.id
    RETURNING * INTO sub;

    RETURN sub;
  END IF;

  -- If subscription already has an active provider object
  IF sub.provider_subscription_id IS NOT NULL THEN
    RETURN sub;
  END IF;

  -- Bounded 15-minute reconciliation guard
  IF sub.checkout_claim IS NOT NULL AND sub.checkout_claimed_at > clock_timestamp() - interval '15 minutes' THEN
    RAISE EXCEPTION 'CHECKOUT_RECONCILIATION_REQUIRED';
  END IF;

  UPDATE public.product_subscriptions
  SET
    checkout_claim = p_claim,
    checkout_claimed_at = clock_timestamp(),
    plan_id = p_plan_id,
    mode = p_mode,
    updated_at = clock_timestamp()
  WHERE id = sub.id
  RETURNING * INTO sub;

  RETURN sub;
END;
$$;

-- 6. Updated apply_product_payment_event with Mode Isolation & SaaS Invoice Generation (SUB-03 / SUB-04 / SUB-10 / ACC-09 / ACC-10)
CREATE OR REPLACE FUNCTION public.apply_product_payment_event(
  p_provider_subscription_id TEXT,
  p_event_id TEXT,
  p_payment_id TEXT,
  p_event_type TEXT,
  p_status TEXT,
  p_period_end TIMESTAMPTZ,
  p_amount BIGINT,
  p_occurred_at TIMESTAMPTZ,
  p_mode TEXT DEFAULT 'test',
  p_invoice_id TEXT DEFAULT NULL,
  p_period_start TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sub public.product_subscriptions;
  event_record UUID;
  inv_number TEXT;
  calc_period_start TIMESTAMPTZ;
BEGIN
  IF p_provider_subscription_id IS NULL OR length(p_provider_subscription_id) < 1 THEN
    RAISE EXCEPTION 'INVALID_PROVIDER_SUBSCRIPTION_ID';
  END IF;

  SELECT * INTO sub FROM public.product_subscriptions
    WHERE provider_subscription_id = p_provider_subscription_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_SUBSCRIPTION: no subscription matches provider id %', p_provider_subscription_id;
  END IF;

  -- Mode Isolation Invariant (SUB-10 / ACC-09):
  -- A test event must NEVER activate or extend a live subscription.
  -- A live event must NEVER mix with a test subscription.
  IF sub.mode IS DISTINCT FROM p_mode THEN
    IF sub.mode = 'live' AND p_mode = 'test' THEN
      RAISE EXCEPTION 'TEST_EVENT_CANNOT_ACTIVATE_LIVE: test webhook cannot activate live subscription %', sub.id;
    ELSE
      RAISE EXCEPTION 'MODE_MISMATCH: event mode % does not match subscription mode %', p_mode, sub.mode;
    END IF;
  END IF;

  -- Deduplicated Event Recording (SUB-04 / ACC-10)
  INSERT INTO public.product_payment_events(
    org_id, subscription_id, provider_event_id, provider_payment_id,
    event_type, amount_paise, occurred_at, mode, invoice_id
  ) VALUES (
    sub.org_id, sub.id, p_event_id, p_payment_id,
    p_event_type, p_amount, p_occurred_at, p_mode, p_invoice_id
  )
  ON CONFLICT (provider_event_id) DO NOTHING
  RETURNING id INTO event_record;

  IF event_record IS NULL THEN
    RETURN jsonb_build_object('duplicate', true, 'recorded', false);
  END IF;

  -- Charged event creates SaaS invoice and extends entitlement
  IF p_event_type = 'subscription.charged' THEN
    -- Calculate period start: use provided, or previous current_period_end, or occurred_at
    calc_period_start := COALESCE(p_period_start, sub.current_period_end, p_occurred_at);

    -- Format immutable invoice number: HOS-{PRODUCT}-{YEAR}-{SEQUENCE}
    inv_number := 'HOS-' || UPPER(sub.product_id) || '-' ||
                  to_char(p_occurred_at, 'YYYYMM') || '-' ||
                  UPPER(SUBSTRING(COALESCE(p_payment_id, gen_random_uuid()::TEXT) FROM 5 FOR 8));

    INSERT INTO public.saas_invoices(
      org_id, subscription_id, provider_invoice_id, provider_payment_id,
      invoice_number, billing_reason, product_id, plan_id,
      amount_paise, currency, status, period_start, period_end,
      issued_at, paid_at, mode
    ) VALUES (
      sub.org_id, sub.id, p_invoice_id, p_payment_id,
      inv_number,
      CASE WHEN sub.restart_count > 0 AND sub.status = 'created' THEN 'restart' ELSE 'subscription_cycle' END,
      sub.product_id, sub.plan_id,
      COALESCE(p_amount, 0), 'INR', 'paid', calc_period_start, p_period_end,
      p_occurred_at, p_occurred_at, p_mode
    )
    ON CONFLICT (provider_payment_id) DO NOTHING;

    -- Update subscription period
    UPDATE public.product_subscriptions
    SET
      current_period_end = GREATEST(COALESCE(current_period_end, p_period_end), p_period_end),
      status = 'active',
      last_event_at = p_occurred_at,
      updated_at = clock_timestamp()
    WHERE id = sub.id;
  END IF;

  -- Reordered Event Handling (SUB-04 / ACC-10):
  -- Store older events for audit, but do not let older failure regress a newer paid state
  IF sub.last_event_at IS NULL OR p_occurred_at >= sub.last_event_at THEN
    UPDATE public.product_subscriptions
    SET
      status = CASE
        -- Never downgrade active/trial to created/authenticated
        WHEN p_status IN ('created', 'authenticated') AND sub.status IN ('trial', 'active') THEN sub.status
        -- Never let halted/pending regress if paid period is active
        WHEN p_status IN ('halted', 'pending') AND sub.current_period_end > clock_timestamp() THEN sub.status
        ELSE p_status
      END,
      current_period_end = CASE
        WHEN p_event_type = 'subscription.charged' THEN GREATEST(COALESCE(current_period_end, p_period_end), p_period_end)
        ELSE current_period_end
      END,
      last_event_at = p_occurred_at,
      updated_at = clock_timestamp()
    WHERE id = sub.id;
  END IF;

  RETURN jsonb_build_object('recorded', true, 'duplicate', false);
END;
$$;

-- 7. Three-State Cancellation Tracking Procedures (SUB-06 / ACC-11)
CREATE OR REPLACE FUNCTION public.request_subscription_cancellation(
  p_org_id UUID,
  p_provider_subscription_id TEXT
)
RETURNS public.product_subscriptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sub public.product_subscriptions;
BEGIN
  SELECT * INTO sub FROM public.product_subscriptions
    WHERE org_id = p_org_id AND provider_subscription_id = p_provider_subscription_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND';
  END IF;

  UPDATE public.product_subscriptions
  SET
    cancellation_requested_at = clock_timestamp(),
    updated_at = clock_timestamp()
  WHERE id = sub.id
  RETURNING * INTO sub;

  RETURN sub;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_subscription_cancellation(
  p_org_id UUID,
  p_provider_subscription_id TEXT,
  p_effective_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS public.product_subscriptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sub public.product_subscriptions;
  eff_at TIMESTAMPTZ;
BEGIN
  SELECT * INTO sub FROM public.product_subscriptions
    WHERE org_id = p_org_id AND provider_subscription_id = p_provider_subscription_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND';
  END IF;

  eff_at := COALESCE(p_effective_at, sub.current_period_end);

  UPDATE public.product_subscriptions
  SET
    cancel_at_period_end = true,
    cancellation_confirmed_at = clock_timestamp(),
    cancellation_effective_at = eff_at,
    updated_at = clock_timestamp()
  WHERE id = sub.id
  RETURNING * INTO sub;

  RETURN sub;
END;
$$;

-- 8. Complete payment webhook lease RPC with mode and invoice attributes
CREATE OR REPLACE FUNCTION public.complete_payment_webhook(
  p_id UUID,
  p_lease UUID,
  p_verified JSONB
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  inbox_row public.payment_events_inbox;
  event JSONB;
BEGIN
  SELECT * INTO inbox_row FROM public.payment_events_inbox WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR p_lease IS NULL OR inbox_row.lease_token IS NULL OR inbox_row.lease_until IS NULL
     OR inbox_row.lease_token IS DISTINCT FROM p_lease OR inbox_row.lease_until <= clock_timestamp()
     OR inbox_row.status = 'processed' THEN
    RAISE EXCEPTION 'WEBHOOK_LEASE_LOST';
  END IF;

  event := inbox_row.raw_payload::JSONB;

  IF p_verified IS NOT NULL THEN
    PERFORM public.apply_product_payment_event(
      event#>>'{payload,subscription,entity,id}',
      inbox_row.provider_event_id,
      p_verified->>'paymentId',
      event->>'event',
      p_verified->>'status',
      (p_verified->>'periodEnd')::TIMESTAMPTZ,
      (p_verified->>'amount')::BIGINT,
      to_timestamp((event->>'created_at')::BIGINT),
      COALESCE(p_verified->>'mode', 'test'),
      p_verified->>'invoiceId',
      (p_verified->>'periodStart')::TIMESTAMPTZ
    );
  END IF;

  UPDATE public.payment_events_inbox
  SET
    status = 'processed',
    processed_at = clock_timestamp(),
    lease_until = NULL,
    lease_token = NULL,
    updated_at = clock_timestamp()
  WHERE id = p_id;
END;
$$;

-- Permissions
REVOKE ALL ON FUNCTION public.claim_product_checkout(UUID, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_product_checkout(UUID, TEXT, TEXT, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.apply_product_payment_event(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BIGINT, TIMESTAMPTZ, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_product_payment_event(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BIGINT, TIMESTAMPTZ, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.request_subscription_cancellation(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_subscription_cancellation(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.confirm_subscription_cancellation(UUID, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_subscription_cancellation(UUID, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.complete_payment_webhook(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_payment_webhook(UUID, UUID, JSONB) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
