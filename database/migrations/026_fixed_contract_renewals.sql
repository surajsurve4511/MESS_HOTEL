-- Sequential fixed-period renewal, preserving identity, purchased terms and invoice allocation.
-- Author: Codex, 2026-10-05. Forward-only; no legacy conversion or financial backfill.
BEGIN;
ALTER TABLE public.member_fixed_contracts DROP CONSTRAINT member_fixed_contracts_subscriber_id_key;
CREATE INDEX idx_fixed_contract_member_period ON public.member_fixed_contracts(subscriber_id,ends_on);
ALTER TABLE public.member_fixed_contracts ALTER CONSTRAINT member_fixed_contracts_invoice_id_fkey DEFERRABLE INITIALLY DEFERRED;

-- Every inserted bill must already belong to a frozen contract, even in the creation transaction.
CREATE OR REPLACE FUNCTION public.guard_fixed_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE contract public.member_fixed_contracts;
BEGIN
 IF TG_OP='INSERT' THEN
  IF EXISTS(SELECT 1 FROM public.subscribers WHERE id=NEW.subscriber_id AND billing_mode='fixed_period_v1') THEN
   SELECT * INTO contract FROM public.member_fixed_contracts WHERE invoice_id=NEW.id;
   IF NOT FOUND OR NEW.subscriber_id IS DISTINCT FROM contract.subscriber_id OR NEW.mess_id IS DISTINCT FROM contract.mess_id
    OR NEW.amount_due IS DISTINCT FROM contract.price_paise::NUMERIC/100 OR NEW.credits IS DISTINCT FROM 0::NUMERIC
    OR NEW.month IS DISTINCT FROM date_trunc('month',contract.starts_on)::DATE OR NEW.status IS DISTINCT FROM 'generated'
    THEN RAISE EXCEPTION 'FIXED_BILL_ALREADY_ISSUED'; END IF;
  END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO contract FROM public.member_fixed_contracts WHERE invoice_id=OLD.id;
 IF NOT FOUND THEN
  IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.subscribers WHERE id=NEW.subscriber_id AND billing_mode='fixed_period_v1')
   THEN RAISE EXCEPTION 'FIXED_BILL_ALREADY_ISSUED'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 END IF;
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN RAISE EXCEPTION 'FIXED_BILL_IMMUTABLE'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND (NEW.status IS DISTINCT FROM 'paid' OR
  (SELECT COALESCE(sum(amount*100),0) FROM public.payments WHERE invoice_id=OLD.id)<>contract.price_paise)
  THEN RAISE EXCEPTION 'FIXED_BILL_STATUS_INVALID'; END IF;
 RETURN NEW;
END; $$;

-- Additional insert-path invariant: lock the stable member before checking its complete history.
CREATE FUNCTION public.guard_fixed_contract_period() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member public.subscribers;
BEGIN
 SELECT * INTO member FROM public.subscribers WHERE id=NEW.subscriber_id FOR UPDATE;
 IF NOT FOUND OR member.billing_mode<>'fixed_period_v1' OR member.mess_id IS DISTINCT FROM NEW.mess_id
  OR NOT EXISTS(SELECT 1 FROM public.messes WHERE id=NEW.mess_id AND org_id=NEW.org_id)
  THEN RAISE EXCEPTION 'RENEWAL_MEMBER_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=NEW.subscriber_id AND ends_on>=NEW.starts_on)
  THEN RAISE EXCEPTION 'CONTRACT_PERIOD_OVERLAP'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER fixed_contract_period_guard BEFORE INSERT ON public.member_fixed_contracts
 FOR EACH ROW EXECUTE FUNCTION public.guard_fixed_contract_period();
REVOKE ALL ON FUNCTION public.guard_fixed_contract_period() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.create_fixed_member_contract(p_org UUID,p_actor UUID,p_input JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; site public.messes; plan public.subscription_plans;
 previous public.member_fixed_contracts; result public.member_fixed_contracts; subscription public.product_subscriptions;
 member UUID; person UUID:=gen_random_uuid(); bill UUID:=gen_random_uuid(); existing public.subscribers;
 site_id UUID; template UUID; key UUID; starts DATE; ends DATE; credit TEXT; amount BIGINT; renewal BOOLEAN; fields TEXT[];
BEGIN
 renewal:=COALESCE(p_input ? 'subscriberId',false);
 fields:=ARRAY['key','messId','planId','startsOn','endsOn','expectedTerms','creditReason'] ||
  CASE WHEN renewal THEN ARRAY['subscriberId'] ELSE ARRAY['name','phone'] END;
 IF p_input IS NULL OR jsonb_typeof(p_input)<>'object' OR NOT p_input ?& fields OR (p_input-fields)<>'{}'::JSONB
  THEN RAISE EXCEPTION 'CONTRACT_INPUT_INVALID'; END IF;
 site_id:=(p_input->>'messId')::UUID; template:=(p_input->>'planId')::UUID; key:=(p_input->>'key')::UUID;
 starts:=(p_input->>'startsOn')::DATE; ends:=(p_input->>'endsOn')::DATE; credit:=NULLIF(btrim(p_input->>'creditReason'),'');
 IF site_id IS NULL OR template IS NULL OR key IS NULL OR starts IS NULL OR ends IS NULL OR ends<starts
  OR starts::TEXT<>p_input->>'startsOn' OR ends::TEXT<>p_input->>'endsOn'
  OR (NOT renewal AND (COALESCE(length(btrim(p_input->>'name')),0) NOT BETWEEN 1 AND 120 OR length(COALESCE(p_input->>'phone',''))>20))
  OR (credit IS NOT NULL AND length(credit) NOT BETWEEN 5 AND 500) THEN RAISE EXCEPTION 'CONTRACT_INPUT_INVALID'; END IF;
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status<>'active' THEN RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED'; END IF;
 SELECT * INTO site FROM public.messes WHERE id=site_id AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED'; END IF;
 IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
  SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
  WHERE u.user_id=p_actor AND u.mess_id=site_id AND lower(r.name) IN ('admin','manager')
   AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true))) THEN RAISE EXCEPTION 'CONTRACT_ACCESS_DENIED'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':fixed:'||key::TEXT,0));
 SELECT * INTO previous FROM public.member_fixed_contracts WHERE org_id=p_org AND request_key=key;
 IF FOUND THEN
  IF previous.actor_id<>p_actor OR previous.request<>p_input THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN public.fixed_contract_receipt(previous,true);
 END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state<>'active' THEN RAISE EXCEPTION 'LOCATION_NOT_ACTIVE'; END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status NOT IN ('active','trial') OR subscription.current_period_end IS NULL
  OR subscription.current_period_end<=now() THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 IF renewal THEN
  member:=(p_input->>'subscriberId')::UUID;
  SELECT * INTO existing FROM public.subscribers WHERE id=member AND mess_id=site_id FOR UPDATE;
  IF NOT FOUND OR existing.billing_mode<>'fixed_period_v1' OR existing.status NOT IN ('active','paused')
   OR NOT EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=member AND org_id=p_org AND mess_id=site_id)
   THEN RAISE EXCEPTION 'RENEWAL_MEMBER_REQUIRED'; END IF;
  IF EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=member AND ends_on>=starts)
   THEN RAISE EXCEPTION 'CONTRACT_PERIOD_OVERLAP'; END IF;
 ELSE member:=gen_random_uuid(); END IF;
 SELECT * INTO plan FROM public.subscription_plans WHERE id=template AND mess_id=site_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'FIXED_PLAN_REQUIRED'; END IF;
 IF plan.absence_credit IS DISTINCT FROM false OR COALESCE(plan.price_per_meal,0)<>0 OR plan.price_monthly IS NULL
  OR plan.price_monthly*100 NOT BETWEEN 1 AND 1000000000 OR plan.price_monthly*100<>trunc(plan.price_monthly*100)
  OR jsonb_typeof(plan.meals_included) IS DISTINCT FROM 'array' OR jsonb_array_length(plan.meals_included)=0
  OR NOT plan.meals_included <@ '["breakfast","lunch","snacks","dinner"]'::JSONB THEN RAISE EXCEPTION 'FIXED_PLAN_REQUIRED'; END IF;
 amount:=(plan.price_monthly*100)::BIGINT;
 IF p_input->'expectedTerms' IS DISTINCT FROM jsonb_build_object('name',plan.name,'pricePaise',amount,'meals',plan.meals_included)
  THEN RAISE EXCEPTION 'PLAN_CHANGED'; END IF;
 IF NOT renewal THEN
  INSERT INTO public.profiles(id,org_id,name,phone) VALUES(person,p_org,btrim(p_input->>'name'),NULLIF(btrim(p_input->>'phone'),''));
  INSERT INTO public.subscribers(id,mess_id,profile_id,plan_id,start_date,end_date,status,billing_mode)
   VALUES(member,site_id,person,template,starts,ends,CASE WHEN credit IS NULL THEN 'paused' ELSE 'active' END,'fixed_period_v1');
 END IF;
 INSERT INTO public.member_fixed_contracts(org_id,mess_id,subscriber_id,invoice_id,plan_id,actor_id,request_key,request,
  plan_name,price_paise,meals,starts_on,ends_on,credit_reason,credit_approved_by)
  VALUES(p_org,site_id,member,bill,template,p_actor,key,p_input,plan.name,amount,plan.meals_included,starts,ends,
   credit,CASE WHEN credit IS NULL THEN NULL ELSE p_actor END) RETURNING * INTO result;
 INSERT INTO public.invoices(id,subscriber_id,mess_id,month,amount_due,credits,status)
  VALUES(bill,member,site_id,date_trunc('month',starts)::DATE,amount::NUMERIC/100,0,'generated');
 RETURN public.fixed_contract_receipt(result,false);
END; $$;

-- A paid renewal is not evidence that an older contract has been paid. Select by service date.
CREATE OR REPLACE FUNCTION public.guard_fixed_attendance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=OLD.subscriber_id)
  AND ROW(NEW.subscriber_id,NEW.mess_id,NEW.date,NEW.meal_type) IS DISTINCT FROM ROW(OLD.subscriber_id,OLD.mess_id,OLD.date,OLD.meal_type)
  THEN RAISE EXCEPTION 'FIXED_ATTENDANCE_IDENTITY_IMMUTABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.subscribers WHERE id=NEW.subscriber_id AND billing_mode='fixed_period_v1') THEN RETURN NEW; END IF;
 IF NEW.date IS NULL OR NEW.meal_type IS NULL OR NEW.status IS NULL OR NEW.status NOT IN ('present','absent') OR NOT EXISTS(
  SELECT 1 FROM public.member_fixed_contracts c JOIN public.invoices i ON i.id=c.invoice_id
  WHERE c.subscriber_id=NEW.subscriber_id AND c.mess_id=NEW.mess_id AND NEW.date BETWEEN c.starts_on AND c.ends_on
   AND c.meals ? NEW.meal_type AND (c.credit_approved_by IS NOT NULL OR i.status='paid'))
  THEN RAISE EXCEPTION 'FIXED_ENTITLEMENT_REQUIRED'; END IF;
 RETURN NEW;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
