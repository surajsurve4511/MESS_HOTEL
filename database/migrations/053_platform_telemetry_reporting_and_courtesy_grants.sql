-- Migration 053: Platform Telemetry, Subscription Reporting, and Courtesy Access Grants
-- Complies with ADM-01, ADM-02, ADM-03, ADM-04, ADM-06, ADM-07, ACC-28, ACC-29, DEC-03, DEC-05, DEC-06, DEC-12.

BEGIN;

-- 1. Explicit test/demo organization flag
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_organizations_is_test ON public.organizations(is_test);

-- 2. Time-bounded courtesy access grants table (ADM-04)
CREATE TABLE IF NOT EXISTS public.courtesy_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL CHECK (product_id IN ('mess', 'restaurant', 'room_service')),
  plan_id TEXT NOT NULL DEFAULT 'starter' CHECK (plan_id IN ('starter', 'pro')),
  granted_by UUID NOT NULL REFERENCES public.profiles(id),
  purpose TEXT NOT NULL CHECK (length(trim(purpose)) >= 10 AND length(purpose) <= 500),
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 30),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT check_courtesy_expiry CHECK (expires_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_courtesy_grants_org ON public.courtesy_grants(org_id);
CREATE INDEX IF NOT EXISTS idx_courtesy_grants_active ON public.courtesy_grants(expires_at) WHERE revoked_at IS NULL;

ALTER TABLE public.courtesy_grants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS courtesy_grants_admin_read ON public.courtesy_grants;
CREATE POLICY courtesy_grants_admin_read ON public.courtesy_grants FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_super_admin = true));

-- 3. Immutability trigger on courtesy_grants (ADM-04)
CREATE OR REPLACE FUNCTION public.guard_courtesy_grant_immutability()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'RECEIPT_IMMUTABLE';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'COURTESY_GRANT_ALREADY_REVOKED';
    END IF;
    IF NEW.id <> OLD.id OR NEW.org_id <> OLD.org_id OR NEW.product_id <> OLD.product_id
       OR NEW.plan_id <> OLD.plan_id OR NEW.granted_by <> OLD.granted_by OR NEW.purpose <> OLD.purpose
       OR NEW.duration_days <> OLD.duration_days OR NEW.starts_at <> OLD.starts_at OR NEW.expires_at <> OLD.expires_at
       OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'COURTESY_GRANT_FIELDS_IMMUTABLE';
    END IF;
    IF NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'COURTESY_GRANT_REVOCATION_REQUIRED';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_courtesy_grant ON public.courtesy_grants;
CREATE TRIGGER trg_guard_courtesy_grant
BEFORE UPDATE OR DELETE ON public.courtesy_grants
FOR EACH ROW EXECUTE FUNCTION public.guard_courtesy_grant_immutability();

-- 4. Subscription courtesy tracking
ALTER TABLE public.product_subscriptions ADD COLUMN IF NOT EXISTS is_courtesy BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.product_subscriptions ADD COLUMN IF NOT EXISTS courtesy_grant_id UUID REFERENCES public.courtesy_grants(id);

-- 5. RPC to grant time-bounded courtesy access (ADM-04 / ACC-28)
CREATE OR REPLACE FUNCTION public.grant_courtesy_access(
  p_actor UUID,
  p_org_id UUID,
  p_product_id TEXT,
  p_plan_id TEXT,
  p_purpose TEXT,
  p_duration_days INT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_grant_id UUID;
  v_starts_at TIMESTAMPTZ := clock_timestamp();
  v_expires_at TIMESTAMPTZ;
  v_clean_purpose TEXT := trim(p_purpose);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN auth.users a ON a.id = p.id
    WHERE p.id = p_actor
      AND p.is_super_admin = true
      AND a.email_confirmed_at IS NOT NULL
      AND a.deleted_at IS NULL
      AND (a.banned_until IS NULL OR a.banned_until <= now())
  ) THEN
    RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_org_id) THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND';
  END IF;

  IF p_product_id NOT IN ('mess', 'restaurant', 'room_service') THEN
    RAISE EXCEPTION 'INVALID_PRODUCT_ID';
  END IF;

  IF p_plan_id NOT IN ('starter', 'pro') THEN
    RAISE EXCEPTION 'INVALID_PLAN_ID';
  END IF;

  IF length(v_clean_purpose) < 10 OR length(v_clean_purpose) > 500 THEN
    RAISE EXCEPTION 'INVALID_PURPOSE';
  END IF;

  IF p_duration_days < 1 OR p_duration_days > 30 THEN
    RAISE EXCEPTION 'INVALID_DURATION_DAYS';
  END IF;

  v_expires_at := v_starts_at + (p_duration_days || ' days')::INTERVAL;

  INSERT INTO public.courtesy_grants (
    org_id, product_id, plan_id, granted_by, purpose, duration_days, starts_at, expires_at
  ) VALUES (
    p_org_id, p_product_id, p_plan_id, p_actor, v_clean_purpose, p_duration_days, v_starts_at, v_expires_at
  ) RETURNING id INTO v_grant_id;

  INSERT INTO public.product_subscriptions (
    org_id, product_id, plan_id, status, current_period_end, is_courtesy, courtesy_grant_id, updated_at
  ) VALUES (
    p_org_id, p_product_id, p_plan_id, 'active', v_expires_at, true, v_grant_id, v_starts_at
  )
  ON CONFLICT (org_id, product_id) DO UPDATE SET
    status = 'active',
    plan_id = p_plan_id,
    current_period_end = v_expires_at,
    is_courtesy = true,
    courtesy_grant_id = v_grant_id,
    updated_at = v_starts_at;

  RETURN jsonb_build_object(
    'grantId', v_grant_id,
    'organizationId', p_org_id,
    'productId', p_product_id,
    'planId', p_plan_id,
    'purpose', v_clean_purpose,
    'durationDays', p_duration_days,
    'startsAt', v_starts_at,
    'expiresAt', v_expires_at,
    'isCourtesy', true
  );
END;
$$;
REVOKE ALL ON FUNCTION public.grant_courtesy_access(UUID,UUID,TEXT,TEXT,TEXT,INT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_courtesy_access(UUID,UUID,TEXT,TEXT,TEXT,INT) TO service_role;

-- 6. RPC to revoke courtesy access (ADM-04)
CREATE OR REPLACE FUNCTION public.revoke_courtesy_access(
  p_actor UUID,
  p_grant_id UUID,
  p_reason TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_grant RECORD;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN auth.users a ON a.id = p.id
    WHERE p.id = p_actor
      AND p.is_super_admin = true
      AND a.email_confirmed_at IS NOT NULL
      AND a.deleted_at IS NULL
      AND (a.banned_until IS NULL OR a.banned_until <= now())
  ) THEN
    RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_grant FROM public.courtesy_grants WHERE id = p_grant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COURTESY_GRANT_NOT_FOUND';
  END IF;

  IF v_grant.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'COURTESY_GRANT_ALREADY_REVOKED';
  END IF;

  UPDATE public.courtesy_grants
  SET revoked_at = clock_timestamp()
  WHERE id = p_grant_id;

  UPDATE public.product_subscriptions
  SET current_period_end = clock_timestamp(),
      is_courtesy = false,
      status = 'completed',
      updated_at = clock_timestamp()
  WHERE org_id = v_grant.org_id
    AND product_id = v_grant.product_id
    AND courtesy_grant_id = p_grant_id;

  RETURN jsonb_build_object(
    'grantId', p_grant_id,
    'revokedAt', clock_timestamp(),
    'reason', trim(p_reason)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_courtesy_access(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_courtesy_access(UUID,UUID,TEXT) TO service_role;

-- 7. Authoritative Subscription & Business Reporting RPC (ADM-07 / ACC-28)
CREATE OR REPLACE FUNCTION public.admin_platform_reporting(p_actor UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_result JSONB;
  v_total_orgs INT := 0;
  v_active_orgs INT := 0;
  v_pending_orgs INT := 0;
  v_suspended_orgs INT := 0;
  v_rejected_orgs INT := 0;
  v_test_orgs INT := 0;

  v_act_num INT := 0;
  v_act_den INT := 0;
  v_act_rate NUMERIC := 0;

  v_conv_num INT := 0;
  v_conv_den INT := 0;
  v_conv_rate NUMERIC := 0;

  v_mrr_paise BIGINT := 0;
  v_paid_subs_count INT := 0;
  v_courtesy_count INT := 0;
  v_excluded_test_count INT := 0;

  v_overdue_count INT := 0;
  v_overdue_paise BIGINT := 0;

  v_cancels_count INT := 0;

  v_support_grants_count INT := 0;
  v_support_hours NUMERIC := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN auth.users a ON a.id = p.id
    WHERE p.id = p_actor
      AND p.is_super_admin = true
      AND a.email_confirmed_at IS NOT NULL
      AND a.deleted_at IS NULL
      AND (a.banned_until IS NULL OR a.banned_until <= now())
  ) THEN
    RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED';
  END IF;

  -- 1. Tenant Breakdown
  SELECT
    count(*),
    count(*) FILTER (WHERE approval_status = 'active'),
    count(*) FILTER (WHERE approval_status IN ('pending', 'pending_approval')),
    count(*) FILTER (WHERE approval_status = 'suspended'),
    count(*) FILTER (WHERE approval_status = 'rejected'),
    count(*) FILTER (WHERE COALESCE(is_test, false) = true
                        OR lower(name) LIKE '%demo%' OR lower(name) LIKE '%test%'
                        OR lower(COALESCE(business_tag, '')) LIKE '%demo%' OR lower(COALESCE(business_tag, '')) LIKE '%test%')
  INTO
    v_total_orgs, v_active_orgs, v_pending_orgs, v_suspended_orgs, v_rejected_orgs, v_test_orgs
  FROM public.organizations;

  -- 2. Activation: Non-test approved orgs with at least one active location
  SELECT count(*)
  INTO v_act_den
  FROM public.organizations o
  WHERE o.approval_status = 'active'
    AND COALESCE(o.is_test, false) = false
    AND lower(o.name) NOT LIKE '%demo%' AND lower(o.name) NOT LIKE '%test%'
    AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%demo%' AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%test%';

  SELECT count(DISTINCT o.id)
  INTO v_act_num
  FROM public.organizations o
  JOIN public.messes m ON m.org_id = o.id AND (m.deleted_at IS NULL AND m.status = 'active')
  WHERE o.approval_status = 'active'
    AND COALESCE(o.is_test, false) = false
    AND lower(o.name) NOT LIKE '%demo%' AND lower(o.name) NOT LIKE '%test%'
    AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%demo%' AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%test%';

  IF v_act_den > 0 THEN
    v_act_rate := round((v_act_num::numeric / v_act_den::numeric) * 100, 2);
  ELSE
    v_act_rate := 0;
  END IF;

  -- 3. Paid Conversion: Non-test approved orgs with at least one paid subscription
  v_conv_den := v_act_den;

  SELECT count(DISTINCT o.id)
  INTO v_conv_num
  FROM public.organizations o
  JOIN public.product_subscriptions s ON s.org_id = o.id
  WHERE o.approval_status = 'active'
    AND COALESCE(o.is_test, false) = false
    AND lower(o.name) NOT LIKE '%demo%' AND lower(o.name) NOT LIKE '%test%'
    AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%demo%' AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%test%'
    AND s.status = 'active'
    AND COALESCE(s.is_courtesy, false) = false
    AND s.plan_id IN ('starter', 'pro');

  IF v_conv_den > 0 THEN
    v_conv_rate := round((v_conv_num::numeric / v_conv_den::numeric) * 100, 2);
  ELSE
    v_conv_rate := 0;
  END IF;

  -- 4. MRR: Strictly active paid subscriptions on non-test approved orgs
  SELECT
    COALESCE(SUM(CASE WHEN s.plan_id = 'pro' THEN 299900 ELSE 99900 END), 0),
    count(*)
  INTO v_mrr_paise, v_paid_subs_count
  FROM public.product_subscriptions s
  JOIN public.organizations o ON o.id = s.org_id
  WHERE s.status = 'active'
    AND COALESCE(s.is_courtesy, false) = false
    AND s.plan_id IN ('starter', 'pro')
    AND o.approval_status = 'active'
    AND COALESCE(o.is_test, false) = false
    AND lower(o.name) NOT LIKE '%demo%' AND lower(o.name) NOT LIKE '%test%'
    AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%demo%' AND lower(COALESCE(o.business_tag, '')) NOT LIKE '%test%';

  SELECT count(*)
  INTO v_courtesy_count
  FROM public.courtesy_grants
  WHERE revoked_at IS NULL AND expires_at > now();

  v_excluded_test_count := v_test_orgs;

  -- 5. Overdue collections: past-due unpaid invoices across all organizations
  SELECT
    count(*),
    COALESCE(SUM(amount), 0)
  INTO v_overdue_count, v_overdue_paise
  FROM public.invoices inv
  WHERE inv.status = 'generated'
    AND inv.due_date < CURRENT_DATE;

  -- 6. Cancellations
  SELECT count(*)
  INTO v_cancels_count
  FROM public.product_subscriptions
  WHERE cancel_at_period_end = true;

  -- 7. Support effort
  SELECT
    count(*),
    COALESCE(SUM(duration_minutes) / 60.0, 0)
  INTO v_support_grants_count, v_support_hours
  FROM public.support_access_grants
  WHERE revoked_at IS NULL AND expires_at > now();

  SELECT jsonb_build_object(
    'time', now(),
    'tenants', jsonb_build_object(
      'total', v_total_orgs,
      'approvedActive', v_active_orgs,
      'pendingReview', v_pending_orgs,
      'suspended', v_suspended_orgs,
      'rejected', v_rejected_orgs,
      'testOrDemo', v_test_orgs
    ),
    'activation', jsonb_build_object(
      'numerator', v_act_num,
      'denominator', v_act_den,
      'ratePercentage', v_act_rate,
      'description', 'Approved non-test merchants with at least one active location'
    ),
    'paidConversion', jsonb_build_object(
      'numerator', v_conv_num,
      'denominator', v_conv_den,
      'ratePercentage', v_conv_rate,
      'description', 'Approved non-test merchants with at least one paid active subscription'
    ),
    'mrr', jsonb_build_object(
      'paidMrrPaise', v_mrr_paise,
      'paidMrrRupees', round(v_mrr_paise / 100.0, 2),
      'activePaidSubscriptionsCount', v_paid_subs_count,
      'courtesyGrantsCount', v_courtesy_count,
      'excludedTestOrDemoCount', v_excluded_test_count,
      'description', 'Monthly recurring revenue strictly excluding test/demo organizations and courtesy grants'
    ),
    'overdueCollections', jsonb_build_object(
      'count', v_overdue_count,
      'overduePaise', v_overdue_paise,
      'description', 'Past-due uncollected customer invoices'
    ),
    'cancellations', jsonb_build_object(
      'activeCancellationsCount', v_cancels_count,
      'description', 'Subscriptions set to cancel at end of period'
    ),
    'supportEffort', jsonb_build_object(
      'activeGrantsCount', v_support_grants_count,
      'totalDurationHours', round(v_support_hours, 2),
      'description', 'Active time-bounded support grants currently open'
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_platform_reporting(UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_platform_reporting(UUID) TO service_role;

-- 8. Updated admin_business_directory with is_test exposure (ADM-01 / ACC-28)
CREATE OR REPLACE FUNCTION public.admin_business_directory(p_actor UUID,p_search TEXT,p_status TEXT,p_page INTEGER,p_limit INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; term TEXT:=lower(trim(p_search));
BEGIN
 IF p_search IS NULL OR length(term)>100 OR p_status IS NULL OR p_status NOT IN ('all','pending','pending_approval','active','suspended','rejected')
  OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
  THEN RAISE EXCEPTION 'INVALID_DIRECTORY_QUERY'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users a ON a.id=p.id WHERE p.id=p_actor AND p.is_super_admin=true
  AND a.email_confirmed_at IS NOT NULL AND a.email IS NOT NULL AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now()))
  THEN RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED'; END IF;
 WITH matched AS MATERIALIZED (
  SELECT o.*,CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('name',p.name,'email',p.email,'phone',p.phone) END AS owner
  FROM public.organizations o LEFT JOIN public.profiles p ON p.id=o.owner_id
  WHERE term='' OR strpos(lower(COALESCE(o.name,'')),term)>0 OR strpos(lower(COALESCE(o.business_tag,'')),term)>0
   OR strpos(lower(COALESCE(p.name,'')),term)>0 OR strpos(lower(COALESCE(p.email,'')),term)>0
 ), eligible AS (SELECT * FROM matched WHERE p_status='all' OR approval_status=p_status),
 paged AS (SELECT * FROM eligible ORDER BY created_at DESC,id DESC LIMIT p_limit OFFSET (p_page-1)*p_limit)
 SELECT jsonb_build_object('page',p_page,'limit',p_limit,'total',(SELECT count(*) FROM eligible),'counts',
  (SELECT jsonb_build_object('all',count(*),'pending',count(*) FILTER(WHERE approval_status='pending'),
   'pending_approval',count(*) FILTER(WHERE approval_status='pending_approval'),'rejected',count(*) FILTER(WHERE approval_status='rejected'),
   'active',count(*) FILTER(WHERE approval_status='active'),'suspended',count(*) FILTER(WHERE approval_status='suspended')) FROM matched),
  'clients',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'type',o.type,'approval_status',o.approval_status,
   'business_tag',o.business_tag,'created_at',o.created_at,'is_test',COALESCE(o.is_test, false),'owner',o.owner,'products',
   COALESCE((SELECT jsonb_agg(jsonb_build_object('product_id',s.product_id,'plan_id',s.plan_id,'status',s.status,
    'current_period_end',s.current_period_end,'cancel_at_period_end',s.cancel_at_period_end) ORDER BY s.product_id)
    FROM public.product_subscriptions s WHERE s.org_id=o.id),'[]'::JSONB)) ORDER BY o.created_at DESC,o.id DESC) FROM paged o),'[]'::JSONB)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.admin_business_directory(UUID,TEXT,TEXT,INTEGER,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_business_directory(UUID,TEXT,TEXT,INTEGER,INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
