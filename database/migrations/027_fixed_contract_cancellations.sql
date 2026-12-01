-- Owner-approved service cancellation, separate from debt or returned money.
-- Author: Codex, 2026-10-06. Forward-only; never rewrite purchased terms or receipts.
BEGIN;
CREATE TABLE public.member_contract_cancellations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id UUID NOT NULL REFERENCES public.organizations(id),
 contract_id UUID NOT NULL UNIQUE REFERENCES public.member_fixed_contracts(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),
 request_key UUID NOT NULL, effective_on DATE NOT NULL, reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),
 receipt JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ,
 UNIQUE(org_id,request_key)
);
CREATE INDEX idx_member_contract_cancellations_actor ON public.member_contract_cancellations(actor_id);
ALTER TABLE public.member_contract_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_contract_cancellations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.member_contract_cancellations TO service_role;
CREATE TRIGGER retained_contract_cancellation BEFORE UPDATE OR DELETE ON public.member_contract_cancellations
 FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();

-- A saved request replays its original decision, not a fresh decision under today's dates.
CREATE FUNCTION public.cancel_fixed_member_contract(p_org UUID,p_actor UUID,p_input JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; site public.messes; contract public.member_fixed_contracts;
 previous public.member_contract_cancellations; subscription public.product_subscriptions;
 contract_id UUID; key UUID; effective DATE; reason TEXT; result JSONB; cancellation UUID:=gen_random_uuid();
BEGIN
 IF p_input IS NULL OR jsonb_typeof(p_input)<>'object'
  OR NOT p_input ?& ARRAY['key','contractId','effectiveOn','reason']
  OR (p_input-ARRAY['key','contractId','effectiveOn','reason'])<>'{}'::JSONB
  THEN RAISE EXCEPTION 'CANCELLATION_INPUT_INVALID'; END IF;
 contract_id:=(p_input->>'contractId')::UUID; key:=(p_input->>'key')::UUID;
 effective:=(p_input->>'effectiveOn')::DATE; reason:=btrim(p_input->>'reason');
 IF contract_id IS NULL OR key IS NULL OR effective IS NULL OR effective::TEXT<>p_input->>'effectiveOn'
  OR COALESCE(length(reason),0) NOT BETWEEN 5 AND 500 OR jsonb_typeof(p_input->'reason')<>'string'
  THEN RAISE EXCEPTION 'CANCELLATION_INPUT_INVALID'; END IF;
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status<>'active' OR account.owner_id IS DISTINCT FROM p_actor
  THEN RAISE EXCEPTION 'CANCELLATION_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANCELLATION_ACCESS_DENIED'; END IF;
 -- Site lock also serializes attendance, collection, renewal and location closing.
 SELECT m.* INTO site FROM public.messes m JOIN public.member_fixed_contracts c ON c.mess_id=m.id
  WHERE c.id=contract_id AND c.org_id=p_org AND m.org_id=p_org FOR UPDATE OF m;
 IF NOT FOUND THEN RAISE EXCEPTION 'CANCELLATION_ACCESS_DENIED'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':cancel:'||key::TEXT,0));
 SELECT * INTO previous FROM public.member_contract_cancellations c WHERE c.org_id=p_org AND c.request_key=key;
 IF FOUND THEN
  IF previous.actor_id<>p_actor OR previous.contract_id<>contract_id OR previous.effective_on<>effective OR previous.reason<>reason
   THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN previous.receipt||jsonb_build_object('replayed',true);
 END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state NOT IN ('active','closing')
  THEN RAISE EXCEPTION 'CANCELLATION_LOCATION_UNAVAILABLE'; END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status NOT IN ('active','trial') OR subscription.current_period_end IS NULL
  OR subscription.current_period_end<=now() THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 SELECT * INTO contract FROM public.member_fixed_contracts WHERE id=contract_id AND org_id=p_org FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.member_contract_cancellations c WHERE c.contract_id=contract.id)
  THEN RAISE EXCEPTION 'CONTRACT_ALREADY_CANCELLED'; END IF;
 IF effective<(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE OR effective<contract.starts_on OR effective>contract.ends_on
  THEN RAISE EXCEPTION 'CANCELLATION_DATE_INVALID'; END IF;
 -- Do not reinterpret any existing present/absent marks as invalid service history.
 IF EXISTS(SELECT 1 FROM public.subscriber_attendance a WHERE a.subscriber_id=contract.subscriber_id
  AND a.date BETWEEN effective AND contract.ends_on)
  THEN RAISE EXCEPTION 'CANCELLATION_ATTENDANCE_CONFLICT'; END IF;
 result:=jsonb_build_object('cancellationId',cancellation,'contractId',contract.id,'subscriberId',contract.subscriber_id,
  'invoiceId',contract.invoice_id,'key',key,'effectiveOn',effective,'reason',reason,'actorId',p_actor,
  'financialsUnchanged',true,'replayed',false);
 INSERT INTO public.member_contract_cancellations(id,org_id,contract_id,actor_id,request_key,effective_on,reason,receipt)
  VALUES(cancellation,p_org,contract.id,p_actor,key,effective,reason,result);
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.cancel_fixed_member_contract(UUID,UUID,JSONB) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cancel_fixed_member_contract(UUID,UUID,JSONB) TO service_role;

-- Hold the same site lock before checking cancellation, so either attendance or cancellation wins, never both.
CREATE OR REPLACE FUNCTION public.guard_fixed_attendance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=OLD.subscriber_id)
  AND ROW(NEW.subscriber_id,NEW.mess_id,NEW.date,NEW.meal_type) IS DISTINCT FROM ROW(OLD.subscriber_id,OLD.mess_id,OLD.date,OLD.meal_type)
  THEN RAISE EXCEPTION 'FIXED_ATTENDANCE_IDENTITY_IMMUTABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.subscribers WHERE id=NEW.subscriber_id AND billing_mode='fixed_period_v1') THEN RETURN NEW; END IF;
 PERFORM 1 FROM public.messes WHERE id=NEW.mess_id FOR UPDATE;
 IF NEW.date IS NULL OR NEW.meal_type IS NULL OR NEW.status IS NULL OR NEW.status NOT IN ('present','absent') OR NOT EXISTS(
  SELECT 1 FROM public.member_fixed_contracts c JOIN public.invoices i ON i.id=c.invoice_id
  WHERE c.subscriber_id=NEW.subscriber_id AND c.mess_id=NEW.mess_id AND NEW.date BETWEEN c.starts_on AND c.ends_on
   AND c.meals ? NEW.meal_type AND (c.credit_approved_by IS NOT NULL OR i.status='paid')
   AND NOT EXISTS(SELECT 1 FROM public.member_contract_cancellations x WHERE x.contract_id=c.id AND x.effective_on<=NEW.date))
  THEN RAISE EXCEPTION 'FIXED_ENTITLEMENT_REQUIRED'; END IF;
 RETURN NEW;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
