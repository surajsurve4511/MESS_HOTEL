-- Migration 051: Packages, Metering, Capacity Guards, and Plan Change Boundaries (IMP-09)
-- Implements: SUB-07, SUB-08, SUB-09, ACC-12, DEC-03, DEC-04
-- Author: Codex, 2026-11-24

BEGIN;

-- Ensure schema prerequisites for metering and capacity guards
ALTER TABLE public.messes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.restaurant_tables ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.restaurant_tables ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.restaurant_orders ADD COLUMN IF NOT EXISTS table_id UUID;
ALTER TABLE public.hotel_rooms ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.hotel_stays ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- 1. Helper function: Get organization's allowed capacity for a product
CREATE OR REPLACE FUNCTION public.get_organization_product_capacity(
  p_org UUID,
  p_product TEXT
)
RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sub public.product_subscriptions;
BEGIN
  SELECT * INTO sub FROM public.product_subscriptions
    WHERE org_id = p_org AND product_id = p_product;

  IF NOT FOUND OR sub.status NOT IN ('active', 'trial') THEN
    RETURN 0;
  END IF;

  IF p_product = 'mess' THEN
    RETURN CASE WHEN sub.plan_id = 'pro' THEN 500 ELSE 150 END;
  ELSIF p_product = 'restaurant' THEN
    RETURN CASE WHEN sub.plan_id = 'pro' THEN 100 ELSE 30 END;
  ELSIF p_product = 'room_service' THEN
    RETURN CASE WHEN sub.plan_id = 'pro' THEN 100 ELSE 30 END;
  END IF;

  RETURN 0;
END;
$$;

-- 2. Helper function: Get organization's allowed locations across active products
CREATE OR REPLACE FUNCTION public.get_organization_allowed_locations(
  p_org UUID
)
RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  max_loc INTEGER;
BEGIN
  SELECT COALESCE(MAX(CASE WHEN plan_id = 'pro' THEN 3 ELSE 1 END), 1)
    INTO max_loc
    FROM public.product_subscriptions
    WHERE org_id = p_org AND status IN ('active', 'trial');

  RETURN COALESCE(max_loc, 1);
END;
$$;

-- 3. Explicit Count Definitions (SUB-09):
-- A member with a currently valid paid or approved-credit contract counts once, including temporary leave; archived/expired do not.
CREATE OR REPLACE FUNCTION public.get_organization_active_member_count(
  p_org UUID
)
RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  member_count INTEGER;
BEGIN
  SELECT count(DISTINCT c.subscriber_id) INTO member_count
  FROM public.member_fixed_contracts c
  JOIN public.invoices i ON i.id = c.invoice_id
  WHERE c.org_id = p_org
    AND c.ends_on >= CURRENT_DATE
    AND (c.credit_approved_by IS NOT NULL OR i.status = 'paid')
    AND NOT EXISTS (
      SELECT 1 FROM public.member_contract_cancellations mcc
      WHERE mcc.contract_id = c.id AND mcc.effective_on <= CURRENT_DATE
    );

  RETURN COALESCE(member_count, 0);
END;
$$;

-- Tables count enabled operating resources
CREATE OR REPLACE FUNCTION public.get_organization_active_table_count(
  p_org UUID
)
RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  table_count INTEGER;
BEGIN
  SELECT count(*) INTO table_count
  FROM public.restaurant_tables t
  JOIN public.messes m ON m.id = t.mess_id
  WHERE m.org_id = p_org
    AND t.deleted_at IS NULL
    AND (t.is_active IS NULL OR t.is_active = true);

  RETURN COALESCE(table_count, 0);
END;
$$;

-- 4. Location Creation Capacity Guard (SUB-08 / SUB-09)
CREATE OR REPLACE FUNCTION public.guard_location_capacity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  max_allowed INTEGER;
  current_count INTEGER;
BEGIN
  max_allowed := public.get_organization_allowed_locations(NEW.org_id);

  SELECT count(*) INTO current_count
  FROM public.messes
  WHERE org_id = NEW.org_id
    AND deleted_at IS NULL
    AND (lifecycle_state IS NULL OR lifecycle_state <> 'archived');

  IF current_count >= max_allowed THEN
    RAISE EXCEPTION 'LOCATION_CAPACITY_EXCEEDED: plan limit % locations reached (current %)', max_allowed, current_count
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_location_capacity ON public.messes;
CREATE TRIGGER trg_guard_location_capacity
  BEFORE INSERT ON public.messes
  FOR EACH ROW EXECUTE FUNCTION public.guard_location_capacity();

-- 5. Race-Safe Atomic Table Creation RPC (SUB-08 / SUB-09 / ACC-12)
CREATE OR REPLACE FUNCTION public.restaurant_add_table(
  p_org UUID,
  p_mess UUID,
  p_table_number TEXT,
  p_capacity INTEGER DEFAULT 4,
  p_shape TEXT DEFAULT 'square',
  p_floor_id UUID DEFAULT NULL
)
RETURNS public.restaurant_tables LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  account public.organizations;
  site public.messes;
  max_tables INTEGER;
  current_tables INTEGER;
  result public.restaurant_tables;
BEGIN
  IF p_table_number IS NULL OR length(btrim(p_table_number)) < 1 THEN
    RAISE EXCEPTION 'TABLE_INPUT_INVALID: table_number required';
  END IF;

  -- Lock organization row FOR UPDATE to prevent race conditions on last slot (ACC-12)
  SELECT * INTO account FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND OR account.approval_status <> 'active' THEN
    RAISE EXCEPTION 'TABLE_ACCESS_DENIED';
  END IF;

  SELECT * INTO site FROM public.messes WHERE id = p_mess AND org_id = p_org;
  IF NOT FOUND OR site.lifecycle_state = 'archived' THEN
    RAISE EXCEPTION 'LOCATION_NOT_ACTIVE';
  END IF;

  IF p_floor_id IS NOT NULL THEN
    PERFORM 1 FROM public.restaurant_floors WHERE id = p_floor_id AND mess_id = p_mess;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'FLOOR_NOT_FOUND';
    END IF;
  END IF;

  max_tables := public.get_organization_product_capacity(p_org, 'restaurant');
  current_tables := public.get_organization_active_table_count(p_org);

  IF current_tables >= max_tables THEN
    RAISE EXCEPTION 'TABLE_CAPACITY_EXCEEDED: plan limit % reached (current %)', max_tables, current_tables
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.restaurant_tables(
    mess_id, floor_id, table_number, capacity, shape, status, is_active
  ) VALUES (
    p_mess, p_floor_id, btrim(p_table_number), COALESCE(p_capacity, 4), COALESCE(p_shape, 'square'), 'available', true
  ) RETURNING * INTO result;

  RETURN result;
END;
$$;

-- 6. Disabling Occupied Resources Guard (SUB-09)
-- Prevent disabling/deleting an occupied restaurant table
CREATE OR REPLACE FUNCTION public.guard_occupied_table_disable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF (TG_OP = 'DELETE' OR NEW.is_active = false OR NEW.deleted_at IS NOT NULL) THEN
    -- Check if table is currently marked occupied or has active orders
    IF OLD.status = 'occupied' THEN
      RAISE EXCEPTION 'TABLE_OCCUPIED_CANNOT_DISABLE: occupied table cannot be disabled or deleted'
        USING ERRCODE = 'check_violation';
    END IF;

    -- Also check for active unbilled orders
    IF EXISTS (
      SELECT 1 FROM public.restaurant_orders
      WHERE table_id = OLD.id AND status NOT IN ('completed', 'cancelled')
    ) THEN
      RAISE EXCEPTION 'TABLE_OCCUPIED_CANNOT_DISABLE: table has active unfulfilled orders'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_occupied_table_disable ON public.restaurant_tables;
CREATE TRIGGER trg_guard_occupied_table_disable
  BEFORE UPDATE OR DELETE ON public.restaurant_tables
  FOR EACH ROW EXECUTE FUNCTION public.guard_occupied_table_disable();

-- Prevent disabling/deleting an occupied hotel room
CREATE OR REPLACE FUNCTION public.guard_occupied_room_disable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF (TG_OP = 'DELETE' OR NEW.deleted_at IS NOT NULL) THEN
    IF EXISTS (
      SELECT 1 FROM public.hotel_stays
      WHERE room_id = OLD.id AND status = 'checked_in' AND (deleted_at IS NULL)
    ) THEN
      RAISE EXCEPTION 'ROOM_OCCUPIED_CANNOT_DISABLE: room has an active checked-in guest stay'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_occupied_room_disable ON public.hotel_rooms;
CREATE TRIGGER trg_guard_occupied_room_disable
  BEFORE UPDATE OR DELETE ON public.hotel_rooms
  FOR EACH ROW EXECUTE FUNCTION public.guard_occupied_room_disable();

-- 7. Updated create_fixed_member_contract with Member Capacity Check (SUB-08 / SUB-09 / ACC-12)
CREATE OR REPLACE FUNCTION public.create_fixed_member_contract(p_org UUID, p_actor UUID, p_input JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  account public.organizations;
  site public.messes;
  plan public.subscription_plans;
  previous public.member_fixed_contracts;
  result public.member_fixed_contracts;
  subscription public.product_subscriptions;
  member UUID;
  person UUID := gen_random_uuid();
  bill UUID := gen_random_uuid();
  existing public.subscribers;
  site_id UUID;
  template UUID;
  key UUID;
  starts DATE;
  ends DATE;
  credit TEXT;
  amount BIGINT;
  renewal BOOLEAN;
  fields TEXT[];
  max_members INTEGER;
  current_members INTEGER;
BEGIN
  renewal := COALESCE(p_input ? 'subscriberId', false);
  fields := ARRAY['key','messId','planId','startsOn','endsOn','expectedTerms','creditReason'] ||
    CASE WHEN renewal THEN ARRAY['subscriberId'] ELSE ARRAY['name','phone'] END;

  IF p_input IS NULL OR jsonb_typeof(p_input) <> 'object' OR NOT p_input ?& fields OR (p_input - fields) <> '{}'::JSONB THEN
    RAISE EXCEPTION 'CONTRACT_INPUT_INVALID';
  END IF;

  site_id := (p_input->>'messId')::UUID;
  template := (p_input->>'planId')::UUID;
  key := (p_input->>'key')::UUID;
  starts := (p_input->>'startsOn')::DATE;
  ends := (p_input->>'endsOn')::DATE;
  credit := NULLIF(btrim(p_input->>'creditReason'), '');

  IF site_id IS NULL OR template IS NULL OR key IS NULL OR starts IS NULL OR ends IS NULL OR ends < starts
     OR starts::TEXT <> p_input->>'startsOn' OR ends::TEXT <> p_input->>'endsOn'
     OR (NOT renewal AND (COALESCE(length(btrim(p_input->>'name')), 0) NOT BETWEEN 1 AND 120 OR length(COALESCE(p_input->>'phone', '')) > 20))
     OR (credit IS NOT NULL AND length(credit) NOT BETWEEN 5 AND 500) THEN
    RAISE EXCEPTION 'CONTRACT_INPUT_INVALID';
  END IF;

  -- Lock organization row FOR UPDATE to ensure serialized race-safe final slot allocation (ACC-12)
  SELECT * INTO account FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND OR account.approval_status <> 'active' THEN
    RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_actor AND org_id = p_org FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED';
  END IF;

  SELECT * INTO site FROM public.messes WHERE id = site_id AND org_id = p_org FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED';
  END IF;

  IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
    SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id = u.role_id
    WHERE u.user_id = p_actor AND u.mess_id = site_id AND lower(r.name) IN ('admin', 'manager')
      AND (r.org_id = p_org OR (r.org_id IS NULL AND r.is_system = true))
  ) THEN
    RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT || ':fixed:' || key::TEXT, 0));

  SELECT * INTO previous FROM public.member_fixed_contracts WHERE org_id = p_org AND request_key = key;
  IF FOUND THEN
    IF previous.actor_id <> p_actor OR previous.request <> p_input THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN public.fixed_contract_receipt(previous, true);
  END IF;

  IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state <> 'active' THEN
    RAISE EXCEPTION 'LOCATION_NOT_ACTIVE';
  END IF;

  SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id = p_org AND product_id = 'mess' FOR SHARE;
  IF NOT FOUND OR subscription.status NOT IN ('active', 'trial') OR subscription.current_period_end IS NULL
     OR subscription.current_period_end <= now() THEN
    RAISE EXCEPTION 'PRODUCT_INACTIVE';
  END IF;

  -- Metering & Capacity Guard (SUB-08 / SUB-09 / ACC-12):
  -- For new contracts (non-renewal), verify active member count against purchased plan capacity
  IF NOT renewal THEN
    max_members := public.get_organization_product_capacity(p_org, 'mess');
    current_members := public.get_organization_active_member_count(p_org);
    IF current_members >= max_members THEN
      RAISE EXCEPTION 'MEMBER_CAPACITY_EXCEEDED: plan limit % reached (current %)', max_members, current_members
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF renewal THEN
    member := (p_input->>'subscriberId')::UUID;
    SELECT * INTO existing FROM public.subscribers WHERE id = member AND mess_id = site_id FOR UPDATE;
    IF NOT FOUND OR existing.billing_mode <> 'fixed_period_v1' OR existing.status NOT IN ('active', 'paused')
       OR NOT EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id = member AND org_id = p_org AND mess_id = site_id) THEN
      RAISE EXCEPTION 'RENEWAL_MEMBER_REQUIRED';
    END IF;
    IF EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id = member AND ends_on >= starts) THEN
      RAISE EXCEPTION 'CONTRACT_PERIOD_OVERLAP';
    END IF;
  ELSE
    member := gen_random_uuid();
  END IF;

  SELECT * INTO plan FROM public.subscription_plans WHERE id = template AND mess_id = site_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FIXED_PLAN_REQUIRED';
  END IF;

  IF plan.absence_credit IS DISTINCT FROM false OR COALESCE(plan.price_per_meal, 0) <> 0 OR plan.price_monthly IS NULL
     OR plan.price_monthly * 100 NOT BETWEEN 1 AND 1000000000 OR plan.price_monthly * 100 <> trunc(plan.price_monthly * 100)
     OR jsonb_typeof(plan.meals_included) IS DISTINCT FROM 'array' OR jsonb_array_length(plan.meals_included) = 0
     OR NOT plan.meals_included <@ '["breakfast","lunch","snacks","dinner"]'::JSONB THEN
    RAISE EXCEPTION 'FIXED_PLAN_REQUIRED';
  END IF;

  amount := (plan.price_monthly * 100)::BIGINT;
  IF p_input->'expectedTerms' IS DISTINCT FROM jsonb_build_object('name', plan.name, 'pricePaise', amount, 'meals', plan.meals_included) THEN
    RAISE EXCEPTION 'PLAN_CHANGED';
  END IF;

  IF NOT renewal THEN
    INSERT INTO public.profiles(id, org_id, name, phone)
      VALUES (person, p_org, btrim(p_input->>'name'), NULLIF(btrim(p_input->>'phone'), ''));
    INSERT INTO public.subscribers(id, mess_id, profile_id, plan_id, start_date, end_date, status, billing_mode)
      VALUES (member, site_id, person, template, starts, ends, CASE WHEN credit IS NULL THEN 'paused' ELSE 'active' END, 'fixed_period_v1');
  END IF;

  INSERT INTO public.member_fixed_contracts(
    org_id, mess_id, subscriber_id, invoice_id, plan_id, actor_id, request_key, request,
    plan_name, price_paise, meals, starts_on, ends_on, credit_reason, credit_approved_by
  ) VALUES (
    p_org, site_id, member, bill, template, p_actor, key, p_input,
    plan.name, amount, plan.meals_included, starts, ends,
    credit, CASE WHEN credit IS NULL THEN NULL ELSE p_actor END
  ) RETURNING * INTO result;

  INSERT INTO public.invoices(id, subscriber_id, mess_id, month, amount_due, credits, status)
    VALUES (bill, member, site_id, date_trunc('month', starts)::DATE, amount::NUMERIC / 100, 0, 'generated');

  RETURN public.fixed_contract_receipt(result, false);
END;
$$;

-- 8. Plan Change Preview & Downgrade Resolution Function (SUB-07 / SUB-08 / ACC-12)
CREATE OR REPLACE FUNCTION public.preview_plan_change(
  p_org UUID,
  p_product TEXT,
  p_target_plan TEXT
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sub public.product_subscriptions;
  target_capacity INTEGER;
  target_locations INTEGER;
  target_paise BIGINT;
  current_usage INTEGER;
  current_locations INTEGER;
  is_downgrade BOOLEAN;
  allowed BOOLEAN := true;
  blocking_code TEXT := NULL;
  resolution TEXT := NULL;
BEGIN
  IF p_target_plan NOT IN ('starter', 'pro') THEN
    RAISE EXCEPTION 'INVALID_TARGET_PLAN: plan must be starter or pro';
  END IF;

  SELECT * INTO sub FROM public.product_subscriptions
    WHERE org_id = p_org AND product_id = p_product;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND';
  END IF;

  -- Determine target plan attributes
  IF p_product = 'mess' THEN
    target_capacity := CASE WHEN p_target_plan = 'pro' THEN 500 ELSE 150 END;
    target_locations := CASE WHEN p_target_plan = 'pro' THEN 3 ELSE 1 END;
    target_paise := CASE WHEN p_target_plan = 'pro' THEN 249900 ELSE 99900 END;
    current_usage := public.get_organization_active_member_count(p_org);
  ELSIF p_product = 'restaurant' THEN
    target_capacity := CASE WHEN p_target_plan = 'pro' THEN 100 ELSE 30 END;
    target_locations := CASE WHEN p_target_plan = 'pro' THEN 3 ELSE 1 END;
    target_paise := CASE WHEN p_target_plan = 'pro' THEN 349900 ELSE 149900 END;
    current_usage := public.get_organization_active_table_count(p_org);
  ELSIF p_product = 'room_service' THEN
    target_capacity := CASE WHEN p_target_plan = 'pro' THEN 100 ELSE 30 END;
    target_locations := CASE WHEN p_target_plan = 'pro' THEN 3 ELSE 1 END;
    target_paise := CASE WHEN p_target_plan = 'pro' THEN 499900 ELSE 199900 END;
    current_usage := (SELECT count(*) FROM public.hotel_rooms WHERE org_id = p_org AND deleted_at IS NULL);
  ELSE
    RAISE EXCEPTION 'INVALID_PRODUCT';
  END IF;

  SELECT count(*) INTO current_locations
  FROM public.messes
  WHERE org_id = p_org AND deleted_at IS NULL AND (lifecycle_state IS NULL OR lifecycle_state <> 'archived');

  is_downgrade := (sub.plan_id = 'pro' AND p_target_plan = 'starter');

  IF is_downgrade THEN
    IF current_usage > target_capacity THEN
      allowed := false;
      blocking_code := 'CURRENT_USAGE_EXCEEDS_CAPACITY';
      resolution := format('Active %s count (%s) exceeds target plan capacity (%s). Resolve excess active resources before downgrading.',
                           CASE WHEN p_product = 'mess' THEN 'member' WHEN p_product = 'restaurant' THEN 'table' ELSE 'room' END,
                           current_usage, target_capacity);
    ELSIF current_locations > target_locations THEN
      allowed := false;
      blocking_code := 'LOCATION_COUNT_EXCEEDS_CAPACITY';
      resolution := format('Active location count (%s) exceeds target plan location limit (%s). Archive excess locations before downgrading.',
                           current_locations, target_locations);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'productId', p_product,
    'currentPlan', sub.plan_id,
    'targetPlan', p_target_plan,
    'currentUsage', current_usage,
    'targetCapacity', target_capacity,
    'currentLocations', current_locations,
    'targetLocations', target_locations,
    'targetMonthlyPaise', target_paise,
    'currency', 'INR',
    'isDowngrade', is_downgrade,
    'allowed', allowed,
    'blockingCode', blocking_code,
    'resolutionRequired', resolution,
    'effectiveAt', CASE WHEN is_downgrade THEN 'cycle_end' ELSE 'immediate' END,
    'providerAction', 'support_assisted_migration'
  );
END;
$$;

-- Permissions
REVOKE ALL ON FUNCTION public.get_organization_product_capacity(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_product_capacity(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.get_organization_allowed_locations(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_allowed_locations(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.get_organization_active_member_count(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_active_member_count(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.get_organization_active_table_count(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_active_table_count(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.restaurant_add_table(UUID, UUID, TEXT, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_add_table(UUID, UUID, TEXT, INTEGER, TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.preview_plan_change(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_plan_change(UUID, TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
