-- Atomic generation for the existing legacy calendar-month billing policy.
-- Author: Codex, 2026-10-12. UNINSTALLED proposal; no financial backfill or fixed-period changes.
-- This serializes this RPC's callers, not unrelated direct service-role invoice writes.
BEGIN;

-- Verified service identity and persisted scope are required even for an existing bill.
-- Returns {invoiceId,created}; ambiguous retained history requires review, never repair here.
CREATE OR REPLACE FUNCTION public.generate_legacy_member_invoice(p_org UUID,p_actor UUID,p_mess UUID,p_subscriber UUID,p_month DATE)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; site public.messes; member public.subscribers;
 plan public.subscription_plans; subscription public.product_subscriptions; existing UUID; invoice UUID;
 monthly NUMERIC; per_meal NUMERIC; credit NUMERIC; due NUMERIC;
 present BIGINT; absent BIGINT; invalid_attendance BOOLEAN; month_end DATE;
BEGIN
 IF p_org IS NULL OR p_actor IS NULL OR p_mess IS NULL OR p_subscriber IS NULL OR p_month IS NULL
  OR NOT isfinite(p_month) OR p_month<DATE '0001-01-01' OR p_month>DATE '9999-12-01'
  OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'LEGACY_MONTH_INVALID'; END IF;
 month_end:=(p_month+INTERVAL '1 month')::DATE;
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 -- Closing and billing take the location lock in the same order as collections/contracts.
 SELECT * INTO site FROM public.messes WHERE id=p_mess AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
  SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
  WHERE u.user_id=p_actor AND u.mess_id=site.id AND lower(r.name) IN ('admin','manager')
   AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true)))
  THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state IS NULL OR site.lifecycle_state NOT IN ('active','closing')
  THEN RAISE EXCEPTION 'LOCATION_INACTIVE'; END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status IS NULL OR subscription.status NOT IN ('active','trial')
  OR subscription.current_period_end IS NULL OR subscription.current_period_end<=now()
  THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 SELECT * INTO member FROM public.subscribers WHERE id=p_subscriber AND mess_id=site.id FOR UPDATE;
 IF NOT FOUND OR member.billing_mode IS DISTINCT FROM 'legacy' OR member.status IS DISTINCT FROM 'active'
  THEN RAISE EXCEPTION 'LEGACY_MEMBER_REQUIRED'; END IF;

 -- A noncanonical historical interval may overlap this month. Refuse the whole history
 -- instead of inventing a boundary, silently skipping duplicates, or changing old amounts.
 IF EXISTS(SELECT 1 FROM public.invoices i WHERE i.subscriber_id=p_subscriber AND (
    i.mess_id IS DISTINCT FROM site.id OR i.month IS NULL OR NOT isfinite(i.month)
    OR i.month<DATE '0001-01-01' OR i.month>DATE '9999-12-01' OR extract(day FROM i.month)<>1
    OR i.status IS NULL OR i.status NOT IN ('generated','sent','partial','paid','overdue')
    OR i.amount_due IS NULL OR i.credits IS NULL OR i.amount_due::TEXT IN ('NaN','Infinity','-Infinity')
    OR i.credits::TEXT IN ('NaN','Infinity','-Infinity') OR i.amount_due*100 NOT BETWEEN 0 AND 9007199254740991
    OR i.credits*100 NOT BETWEEN 0 AND 9007199254740991 OR i.amount_due*100<>trunc(i.amount_due*100)
    OR i.credits*100<>trunc(i.credits*100) OR i.total_slots IS NULL OR i.present_count IS NULL OR i.absent_count IS NULL
    OR i.total_slots<0 OR i.present_count<0 OR i.absent_count<0 OR i.total_slots::BIGINT<>i.present_count::BIGINT+i.absent_count::BIGINT))
   OR EXISTS(SELECT 1 FROM public.invoices WHERE subscriber_id=p_subscriber GROUP BY month HAVING count(*)>1)
   OR EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=p_subscriber)
  THEN RAISE EXCEPTION 'LEGACY_INVOICE_REVIEW_REQUIRED'; END IF;
 SELECT id INTO existing FROM public.invoices WHERE subscriber_id=p_subscriber AND month=p_month;
 IF FOUND THEN RETURN jsonb_build_object('invoiceId',existing,'created',false); END IF;

 SELECT * INTO plan FROM public.subscription_plans WHERE id=member.plan_id AND mess_id=site.id FOR SHARE;
 IF NOT FOUND OR (plan.price_monthly IS NULL AND plan.price_per_meal IS NULL)
  THEN RAISE EXCEPTION 'LEGACY_PLAN_REVIEW_REQUIRED'; END IF;
 monthly:=COALESCE(plan.price_monthly,0)*100; per_meal:=COALESCE(plan.price_per_meal,0)*100;
 IF monthly::TEXT IN ('NaN','Infinity','-Infinity') OR per_meal::TEXT IN ('NaN','Infinity','-Infinity')
  OR monthly NOT BETWEEN 0 AND 9007199254740991 OR per_meal NOT BETWEEN 0 AND 9007199254740991
  OR monthly<>trunc(monthly) OR per_meal<>trunc(per_meal) THEN RAISE EXCEPTION 'LEGACY_PLAN_REVIEW_REQUIRED'; END IF;

 -- One database snapshot includes every attendance row, independent of REST row limits.
 -- Historical credit rows remain ignored by the existing present/absent billing policy.
 SELECT count(*) FILTER(WHERE a.status='present'),count(*) FILTER(WHERE a.status='absent'),
  COALESCE(bool_or(a.mess_id IS DISTINCT FROM site.id OR a.date IS NULL OR a.status IS NULL
    OR a.status NOT IN ('present','absent','credit') OR a.meal_type IS NULL
    OR a.meal_type NOT IN ('breakfast','lunch','snacks','dinner') OR a.duplicates>1),false)
 INTO present,absent,invalid_attendance FROM (
  SELECT x.*,count(*) OVER(PARTITION BY x.date,x.meal_type) AS duplicates FROM public.subscriber_attendance x
  WHERE x.subscriber_id=p_subscriber AND (x.date IS NULL OR (x.date>=p_month AND x.date<month_end))) a;
 IF invalid_attendance OR present+absent>2147483647 THEN RAISE EXCEPTION 'LEGACY_ATTENDANCE_REVIEW_REQUIRED'; END IF;
 credit:=CASE WHEN monthly>0 AND plan.absence_credit IS TRUE THEN absent*per_meal ELSE 0 END;
 due:=CASE WHEN monthly>0 THEN greatest(monthly-credit,0) ELSE present*per_meal END;
 IF credit NOT BETWEEN 0 AND 9007199254740991 OR due NOT BETWEEN 0 AND 9007199254740991
  THEN RAISE EXCEPTION 'LEGACY_AMOUNT_REVIEW_REQUIRED'; END IF;
 INSERT INTO public.invoices(subscriber_id,mess_id,month,total_slots,present_count,absent_count,credits,amount_due,status)
 VALUES(p_subscriber,site.id,p_month,present+absent,present,absent,credit/100,due/100,'generated') RETURNING id INTO invoice;
 RETURN jsonb_build_object('invoiceId',invoice,'created',true);
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'LEGACY_AMOUNT_REVIEW_REQUIRED';
END; $$;
REVOKE ALL ON FUNCTION public.generate_legacy_member_invoice(UUID,UUID,UUID,UUID,DATE) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.generate_legacy_member_invoice(UUID,UUID,UUID,UUID,DATE) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
