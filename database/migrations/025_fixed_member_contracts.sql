-- Approved fixed-period contracts for NEW members only; no legacy conversion.
-- Author: Codex, 2026-10-05. Forward migration; requires 024.
BEGIN;
ALTER TABLE public.subscribers ADD COLUMN billing_mode TEXT NOT NULL DEFAULT 'legacy'
 CHECK(billing_mode IN ('legacy','fixed_period_v1'));
CREATE INDEX idx_subscribers_billing_mode ON public.subscribers(billing_mode);
CREATE TABLE public.member_fixed_contracts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id), subscriber_id UUID NOT NULL UNIQUE REFERENCES public.subscribers(id),
 invoice_id UUID NOT NULL UNIQUE REFERENCES public.invoices(id), plan_id UUID NOT NULL REFERENCES public.subscription_plans(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id), request_key UUID NOT NULL, request JSONB NOT NULL,
 plan_name TEXT NOT NULL, price_paise BIGINT NOT NULL CHECK(price_paise BETWEEN 1 AND 1000000000),
 meals JSONB NOT NULL, starts_on DATE NOT NULL, ends_on DATE NOT NULL CHECK(ends_on>=starts_on),
 policy_version TEXT NOT NULL DEFAULT 'fixed-period-v1' CHECK(policy_version='fixed-period-v1'),
 credit_reason TEXT, credit_approved_by UUID REFERENCES public.profiles(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ,
 UNIQUE(org_id,request_key), CHECK((credit_reason IS NULL)=(credit_approved_by IS NULL))
);
CREATE INDEX idx_member_fixed_contracts_mess ON public.member_fixed_contracts(mess_id);
CREATE INDEX idx_member_fixed_contracts_plan ON public.member_fixed_contracts(plan_id);
CREATE INDEX idx_member_fixed_contracts_actor ON public.member_fixed_contracts(actor_id);
CREATE INDEX idx_member_fixed_contracts_credit_actor ON public.member_fixed_contracts(credit_approved_by);
ALTER TABLE public.member_fixed_contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_fixed_contracts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.member_fixed_contracts TO service_role;
CREATE TRIGGER retained_fixed_contract BEFORE UPDATE OR DELETE ON public.member_fixed_contracts
 FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();

-- Service-role requests cannot bypass the transaction to create new unsnapshotted members.
REVOKE INSERT ON public.subscribers FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.fixed_contract_receipt(c public.member_fixed_contracts, replay BOOLEAN)
RETURNS JSONB LANGUAGE sql SET search_path='' AS $$
 SELECT jsonb_build_object('contractId',c.id,'subscriberId',c.subscriber_id,'invoiceId',c.invoice_id,
  'key',c.request_key,'pricePaise',c.price_paise,'planName',c.plan_name,'meals',c.meals,
  'startsOn',c.starts_on,'endsOn',c.ends_on,'policyVersion',c.policy_version,
  'creditApproved',c.credit_approved_by IS NOT NULL,'replayed',replay);
$$;
REVOKE ALL ON FUNCTION public.fixed_contract_receipt(public.member_fixed_contracts,BOOLEAN) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.create_fixed_member_contract(p_org UUID,p_actor UUID,p_input JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; site public.messes; plan public.subscription_plans;
 previous public.member_fixed_contracts; result public.member_fixed_contracts; subscription public.product_subscriptions;
 member UUID:=gen_random_uuid(); person UUID:=gen_random_uuid(); bill UUID:=gen_random_uuid();
 site_id UUID; template UUID; key UUID; starts DATE; ends DATE; credit TEXT; amount BIGINT;
BEGIN
 IF p_input IS NULL OR jsonb_typeof(p_input)<>'object' OR
  NOT p_input ?& ARRAY['key','messId','planId','name','phone','startsOn','endsOn','expectedTerms','creditReason'] OR
  (p_input-ARRAY['key','messId','planId','name','phone','startsOn','endsOn','expectedTerms','creditReason'])<>'{}'::JSONB
  THEN RAISE EXCEPTION 'CONTRACT_INPUT_INVALID'; END IF;
 site_id:=(p_input->>'messId')::UUID; template:=(p_input->>'planId')::UUID; key:=(p_input->>'key')::UUID;
 starts:=(p_input->>'startsOn')::DATE; ends:=(p_input->>'endsOn')::DATE; credit:=NULLIF(btrim(p_input->>'creditReason'),'');
 IF site_id IS NULL OR template IS NULL OR key IS NULL OR starts IS NULL OR ends IS NULL OR ends<starts
  OR starts::TEXT<>p_input->>'startsOn' OR ends::TEXT<>p_input->>'endsOn'
  OR COALESCE(length(btrim(p_input->>'name')),0) NOT BETWEEN 1 AND 120
  OR length(COALESCE(p_input->>'phone',''))>20 OR (credit IS NOT NULL AND length(credit) NOT BETWEEN 5 AND 500)
  THEN RAISE EXCEPTION 'CONTRACT_INPUT_INVALID'; END IF;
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
 SELECT * INTO plan FROM public.subscription_plans WHERE id=template AND mess_id=site_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'FIXED_PLAN_REQUIRED'; END IF;
 IF plan.absence_credit IS DISTINCT FROM false OR COALESCE(plan.price_per_meal,0)<>0 OR plan.price_monthly IS NULL
  OR plan.price_monthly*100 NOT BETWEEN 1 AND 1000000000 OR plan.price_monthly*100<>trunc(plan.price_monthly*100)
  OR jsonb_typeof(plan.meals_included) IS DISTINCT FROM 'array' OR jsonb_array_length(plan.meals_included)=0
  OR NOT plan.meals_included <@ '["breakfast","lunch","snacks","dinner"]'::JSONB
  THEN RAISE EXCEPTION 'FIXED_PLAN_REQUIRED'; END IF;
 amount:=(plan.price_monthly*100)::BIGINT;
 IF p_input->'expectedTerms' IS DISTINCT FROM jsonb_build_object('name',plan.name,'pricePaise',amount,'meals',plan.meals_included)
  THEN RAISE EXCEPTION 'PLAN_CHANGED'; END IF;
 INSERT INTO public.profiles(id,org_id,name,phone) VALUES(person,p_org,btrim(p_input->>'name'),NULLIF(btrim(p_input->>'phone'),''));
 INSERT INTO public.subscribers(id,mess_id,profile_id,plan_id,start_date,end_date,status,billing_mode)
  VALUES(member,site_id,person,template,starts,ends,CASE WHEN credit IS NULL THEN 'paused' ELSE 'active' END,'fixed_period_v1');
 INSERT INTO public.invoices(id,subscriber_id,mess_id,month,amount_due,credits,status)
  VALUES(bill,member,site_id,date_trunc('month',starts)::DATE,amount::NUMERIC/100,0,'generated');
 INSERT INTO public.member_fixed_contracts(org_id,mess_id,subscriber_id,invoice_id,plan_id,actor_id,request_key,request,
  plan_name,price_paise,meals,starts_on,ends_on,credit_reason,credit_approved_by)
  VALUES(p_org,site_id,member,bill,template,p_actor,key,p_input,plan.name,amount,plan.meals_included,starts,ends,
   credit,CASE WHEN credit IS NULL THEN NULL ELSE p_actor END) RETURNING * INTO result;
 RETURN public.fixed_contract_receipt(result,false);
END; $$;
REVOKE ALL ON FUNCTION public.create_fixed_member_contract(UUID,UUID,JSONB) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_fixed_member_contract(UUID,UUID,JSONB) TO service_role;

-- No repricing or extra monthly invoices for a new fixed-period member.
CREATE FUNCTION public.guard_fixed_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE contract public.member_fixed_contracts;
BEGIN
 IF TG_OP='INSERT' THEN
  IF EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=NEW.subscriber_id) THEN
   RAISE EXCEPTION 'FIXED_BILL_ALREADY_ISSUED'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO contract FROM public.member_fixed_contracts WHERE invoice_id=OLD.id;
 IF NOT FOUND THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN
  RAISE EXCEPTION 'FIXED_BILL_IMMUTABLE'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND (NEW.status IS DISTINCT FROM 'paid' OR
   (SELECT COALESCE(sum(amount*100),0) FROM public.payments WHERE invoice_id=OLD.id)<>contract.price_paise)
  THEN RAISE EXCEPTION 'FIXED_BILL_STATUS_INVALID'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER fixed_invoice_guard BEFORE INSERT OR UPDATE OR DELETE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.guard_fixed_invoice();

CREATE FUNCTION public.guard_fixed_subscriber() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.billing_mode IS DISTINCT FROM OLD.billing_mode THEN RAISE EXCEPTION 'LEGACY_CONVERSION_REQUIRES_REVIEW'; END IF;
 IF OLD.billing_mode='legacy' THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN RAISE EXCEPTION 'FIXED_TERMS_IMMUTABLE'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status='paused' AND NEW.status='active' AND EXISTS(
  SELECT 1 FROM public.member_fixed_contracts c JOIN public.invoices i ON i.id=c.invoice_id
  WHERE c.subscriber_id=OLD.id AND i.status='paid')) THEN RAISE EXCEPTION 'FIXED_STATUS_REQUIRES_WORKFLOW'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER fixed_subscriber_guard BEFORE UPDATE ON public.subscribers FOR EACH ROW EXECUTE FUNCTION public.guard_fixed_subscriber();

CREATE FUNCTION public.activate_paid_fixed_member() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='paid' AND OLD.status IS DISTINCT FROM NEW.status THEN
  UPDATE public.subscribers s SET status='active' FROM public.member_fixed_contracts c
   WHERE c.invoice_id=NEW.id AND c.subscriber_id=s.id AND s.status='paused';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER activate_paid_fixed_member AFTER UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.activate_paid_fixed_member();

-- Snapshot checks also protect direct attendance writes, not just the user interface.
CREATE FUNCTION public.guard_fixed_attendance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE contract public.member_fixed_contracts;
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=OLD.subscriber_id)
  AND ROW(NEW.subscriber_id,NEW.mess_id,NEW.date,NEW.meal_type) IS DISTINCT FROM ROW(OLD.subscriber_id,OLD.mess_id,OLD.date,OLD.meal_type)
  THEN RAISE EXCEPTION 'FIXED_ATTENDANCE_IDENTITY_IMMUTABLE'; END IF;
 SELECT * INTO contract FROM public.member_fixed_contracts WHERE subscriber_id=NEW.subscriber_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NEW.mess_id IS DISTINCT FROM contract.mess_id OR NEW.date IS NULL OR NEW.meal_type IS NULL
  OR NEW.status IS NULL OR NEW.status NOT IN ('present','absent') OR NEW.date NOT BETWEEN contract.starts_on AND contract.ends_on
  OR NOT contract.meals ? NEW.meal_type OR (contract.credit_approved_by IS NULL AND NOT EXISTS(
    SELECT 1 FROM public.invoices WHERE id=contract.invoice_id AND status='paid')) THEN RAISE EXCEPTION 'FIXED_ENTITLEMENT_REQUIRED'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER fixed_attendance_guard BEFORE INSERT OR UPDATE ON public.subscriber_attendance FOR EACH ROW EXECUTE FUNCTION public.guard_fixed_attendance();
REVOKE ALL ON FUNCTION public.guard_fixed_invoice(),public.guard_fixed_subscriber(),public.activate_paid_fixed_member(),public.guard_fixed_attendance() FROM PUBLIC,anon,authenticated,service_role;
-- Serialize collection and activation with location commitment writers to avoid lock upgrades.
CREATE OR REPLACE FUNCTION public.record_member_collection(p_org UUID,p_actor UUID,p_invoice UUID,p_key UUID,p_amount_paise BIGINT,p_method TEXT,p_reference TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; bill public.invoices; site public.messes; previous public.member_collection_requests;
 amount_due NUMERIC; paid NUMERIC; payment UUID; receipt JSONB; subscription public.product_subscriptions;
BEGIN
 IF p_org IS NULL OR p_actor IS NULL OR p_invoice IS NULL OR p_key IS NULL OR p_amount_paise IS NULL
   OR p_amount_paise NOT BETWEEN 1 AND 1000000000 OR p_method IS NULL OR p_method NOT IN ('cash','upi','card','bank_transfer')
   OR length(COALESCE(p_reference,''))>100 THEN RAISE EXCEPTION 'COLLECTION_INPUT_INVALID'; END IF;
 p_reference:=NULLIF(btrim(p_reference),'');
 IF p_method<>'cash' AND p_reference IS NULL THEN RAISE EXCEPTION 'REFERENCE_REQUIRED'; END IF;
 -- Role assignment takes the organization lock exclusively; do not race a grant replacement.
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status<>'active' THEN RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED'; END IF;
 SELECT m.* INTO site FROM public.messes m JOIN public.invoices i ON i.mess_id=m.id WHERE i.id=p_invoice AND m.org_id=p_org FOR UPDATE OF m;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_NOT_FOUND'; END IF;
 IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
   SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
   WHERE u.user_id=p_actor AND u.mess_id=site.id AND lower(r.name) IN ('admin','manager')
     AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true))
 ) THEN RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':'||p_key::TEXT,0));
 SELECT * INTO previous FROM public.member_collection_requests WHERE org_id=p_org AND request_key=p_key;
 IF FOUND THEN
   IF previous.actor_id<>p_actor OR previous.invoice_id<>p_invoice OR previous.amount_paise<>p_amount_paise
     OR previous.method<>p_method OR previous.reference IS DISTINCT FROM p_reference THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
   RETURN previous.receipt||jsonb_build_object('replayed',true);
 END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status NOT IN ('active','trial') OR subscription.current_period_end IS NULL
   OR subscription.current_period_end<=now() THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state NOT IN ('active','closing') THEN RAISE EXCEPTION 'LOCATION_INACTIVE'; END IF;
 SELECT * INTO bill FROM public.invoices WHERE id=p_invoice AND mess_id=site.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_NOT_FOUND'; END IF;
 IF bill.status IS NULL OR bill.status NOT IN ('generated','sent','partial','paid') THEN RAISE EXCEPTION 'INVOICE_NOT_COLLECTIBLE'; END IF;
 amount_due:=bill.amount_due*100;
 IF amount_due IS NULL OR amount_due<0 OR amount_due>9007199254740991 OR amount_due<>trunc(amount_due)
   OR EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=p_invoice AND
     (amount IS NULL OR amount<=0 OR amount*100<>trunc(amount*100) OR amount::TEXT IN ('NaN','Infinity','-Infinity')))
   THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 SELECT COALESCE(sum(amount*100),0) INTO paid FROM public.payments WHERE invoice_id=p_invoice;
 IF paid>amount_due OR bill.amount_due::TEXT IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 IF paid+p_amount_paise>amount_due THEN RAISE EXCEPTION 'AMOUNT_EXCEEDS_BALANCE'; END IF;
 INSERT INTO public.payments(invoice_id,amount,method,reference,recorded_by,paid_at)
 VALUES(p_invoice,p_amount_paise::NUMERIC/100,p_method,p_reference,p_actor,now()) RETURNING id INTO payment;
 paid:=paid+p_amount_paise;
 IF paid=amount_due THEN UPDATE public.invoices SET status='paid' WHERE id=p_invoice; END IF;
 receipt:=jsonb_build_object('paymentId',payment,'invoiceId',p_invoice,'key',p_key,'amountPaise',p_amount_paise,
   'totalPaidPaise',paid::BIGINT,'invoiceAmountPaise',amount_due::BIGINT,'remainingPaise',(amount_due-paid)::BIGINT,
   'status',CASE WHEN paid=amount_due THEN 'paid' ELSE 'partial' END,'evidence','staff_recorded','replayed',false);
 INSERT INTO public.member_collection_requests(org_id,actor_id,invoice_id,payment_id,request_key,amount_paise,method,reference,receipt)
 VALUES(p_org,p_actor,p_invoice,payment,p_key,p_amount_paise,p_method,p_reference,receipt);
 RETURN receipt;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
