-- Forward repairs to immutable baseline functions.
BEGIN;
CREATE OR REPLACE FUNCTION public.fixed_meal_authority(p_org UUID,p_actor UUID,p_mess UUID,p_manage BOOLEAN DEFAULT false,p_read BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 -- Team grant changes and archive take the organization lock exclusively.
 PERFORM 1 FROM public.organizations WHERE id=p_org AND approval_status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;
 IF p_read THEN
  -- Read authorization uses MVCC; a location row lock would block redemption.
  PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org;
 ELSE
 PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org AND is_active AND lifecycle_state IN ('active','closing') FOR UPDATE;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_LOCATION_UNAVAILABLE'; END IF;
 PERFORM 1 FROM public.organizations o JOIN public.profiles p ON p.org_id=o.id JOIN auth.users u ON u.id=p.id
 WHERE o.id=p_org AND o.approval_status='active' AND p.id=p_actor AND u.email_confirmed_at IS NOT NULL
 AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
 AND (o.owner_id=p_actor OR EXISTS(SELECT 1 FROM public.user_mess_roles g JOIN public.roles r ON r.id=g.role_id
 WHERE g.user_id=p_actor AND g.mess_id=p_mess AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system))
 AND lower(btrim(r.name))=ANY(CASE WHEN p_manage THEN ARRAY['admin','manager'] ELSE ARRAY['admin','manager','staff'] END)));
 IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' AND (p_read OR (status IN ('active','trial') AND current_period_end>clock_timestamp())) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.cancel_fixed_member_contract(p_org UUID,p_actor UUID,p_input JSONB)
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
 IF effective<(clock_timestamp() AT TIME ZONE COALESCE(site.timezone, 'Asia/Kolkata'))::DATE OR effective<contract.starts_on OR effective>contract.ends_on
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

CREATE OR REPLACE FUNCTION public.issue_member_credit_note(p_org UUID,p_actor UUID,p_input JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; site public.messes; bill public.invoices; previous public.member_invoice_credit_notes;
 subscription public.product_subscriptions; invoice UUID; key UUID; amount BIGINT; reason TEXT; amounts JSONB; receipt JSONB;
 note UUID:=gen_random_uuid(); credit BIGINT; net BIGINT; paid BIGINT;
BEGIN
 IF p_input IS NULL OR jsonb_typeof(p_input)<>'object' OR NOT p_input ?& ARRAY['key','invoiceId','amountPaise','reason','expected']
  OR (p_input-ARRAY['key','invoiceId','amountPaise','reason','expected'])<>'{}'::JSONB
  THEN RAISE EXCEPTION 'CREDIT_INPUT_INVALID'; END IF;
 invoice:=(p_input->>'invoiceId')::UUID; key:=(p_input->>'key')::UUID; reason:=btrim(p_input->>'reason');
 IF invoice IS NULL OR key IS NULL OR jsonb_typeof(p_input->'amountPaise') IS DISTINCT FROM 'number'
  OR (p_input->>'amountPaise')::NUMERIC NOT BETWEEN 1 AND 1000000000
  OR (p_input->>'amountPaise')::NUMERIC<>trunc((p_input->>'amountPaise')::NUMERIC)
  OR jsonb_typeof(p_input->'reason') IS DISTINCT FROM 'string' OR COALESCE(length(reason),0) NOT BETWEEN 5 AND 500
  THEN RAISE EXCEPTION 'CREDIT_INPUT_INVALID'; END IF;
 amount:=(p_input->>'amountPaise')::BIGINT;
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status<>'active' OR account.owner_id IS DISTINCT FROM p_actor
  THEN RAISE EXCEPTION 'CREDIT_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CREDIT_ACCESS_DENIED'; END IF;
 SELECT m.* INTO site FROM public.messes m JOIN public.invoices i ON i.mess_id=m.id
  WHERE i.id=invoice AND m.org_id=p_org FOR UPDATE OF m;
 IF NOT FOUND THEN RAISE EXCEPTION 'CREDIT_ACCESS_DENIED'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':credit:'||key::TEXT,0));
 SELECT * INTO previous FROM public.member_invoice_credit_notes WHERE org_id=p_org AND request_key=key;
 IF FOUND THEN
  IF previous.actor_id<>p_actor OR previous.invoice_id<>invoice OR previous.amount_paise<>amount OR previous.reason<>reason
   OR p_input->'expected' IS DISTINCT FROM jsonb_build_object('billedPaise',previous.receipt->'billedPaise',
    'paidPaise',previous.receipt->'paidPaise','creditPaise',(previous.receipt->>'creditPaise')::BIGINT-previous.amount_paise)
   THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN previous.receipt||jsonb_build_object('replayed',true);
 END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state NOT IN ('active','closing') THEN RAISE EXCEPTION 'CREDIT_LOCATION_UNAVAILABLE'; END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status NOT IN ('active','trial') OR subscription.current_period_end IS NULL
  OR subscription.current_period_end<=now() THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 SELECT * INTO bill FROM public.invoices WHERE id=invoice AND mess_id=site.id FOR UPDATE;
 IF bill.status IS NULL OR bill.status NOT IN ('generated','sent','partial','paid') THEN RAISE EXCEPTION 'CREDIT_BILL_UNAVAILABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.member_fixed_contracts c JOIN public.member_contract_cancellations x ON x.contract_id=c.id
  WHERE c.invoice_id=invoice AND c.org_id=p_org AND x.effective_on<=(clock_timestamp() AT TIME ZONE COALESCE(site.timezone, 'Asia/Kolkata'))::DATE)
  THEN RAISE EXCEPTION 'EFFECTIVE_CANCELLATION_REQUIRED'; END IF;
 amounts:=public.member_invoice_amounts(invoice);
 IF p_input->'expected' IS DISTINCT FROM (amounts-ARRAY['netBilledPaise','remainingPaise','memberCreditPaise'])
  THEN RAISE EXCEPTION 'CREDIT_BALANCE_CHANGED'; END IF;
 IF amount>(amounts->>'netBilledPaise')::BIGINT THEN RAISE EXCEPTION 'CREDIT_EXCEEDS_BILL'; END IF;
 credit:=(amounts->>'creditPaise')::BIGINT+amount; net:=(amounts->>'billedPaise')::BIGINT-credit; paid:=(amounts->>'paidPaise')::BIGINT;
 receipt:=amounts||jsonb_build_object('creditNoteId',note,'invoiceId',invoice,'key',key,'actorId',p_actor,'amountPaise',amount,
  'reason',reason,'creditPaise',credit,'netBilledPaise',net,'remainingPaise',GREATEST(net-paid,0),'memberCreditPaise',GREATEST(paid-net,0),
  'moneyReturned',false,'replayed',false);
 INSERT INTO public.member_invoice_credit_notes(id,org_id,mess_id,invoice_id,actor_id,request_key,amount_paise,reason,receipt)
  VALUES(note,p_org,site.id,invoice,p_actor,key,amount,reason,receipt);
 RETURN receipt;
END; $$;

CREATE OR REPLACE FUNCTION public.claim_product_checkout(p_org_id UUID,p_product_id TEXT,p_plan_id TEXT,p_claim UUID)
RETURNS public.product_subscriptions LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result public.product_subscriptions;
BEGIN
 IF p_product_id NOT IN ('mess','restaurant','room_service') OR p_plan_id NOT IN ('starter','pro') THEN RAISE EXCEPTION 'INVALID_PRODUCT'; END IF;
 PERFORM 1 FROM organizations WHERE id=p_org_id AND approval_status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORG_NOT_ACTIVE'; END IF;
 INSERT INTO product_subscriptions(org_id,product_id,plan_id) VALUES(p_org_id,p_product_id,p_plan_id) ON CONFLICT DO NOTHING;
 SELECT * INTO result FROM product_subscriptions WHERE org_id=p_org_id AND product_id=p_product_id FOR UPDATE;
 IF result.provider_subscription_id IS NOT NULL THEN RETURN result; END IF;
 IF result.checkout_claim IS NOT NULL AND result.checkout_claimed_at > clock_timestamp()-interval '15 minutes' THEN RAISE EXCEPTION 'CHECKOUT_RECONCILIATION_REQUIRED'; END IF;
 UPDATE product_subscriptions SET checkout_claim=p_claim,checkout_claimed_at=clock_timestamp(),plan_id=p_plan_id,updated_at=now()
 WHERE id=result.id RETURNING * INTO result;
 RETURN result;
END; $$;

CREATE OR REPLACE FUNCTION public.apply_product_payment_event(
    p_provider_subscription_id TEXT, p_event_id TEXT, p_payment_id TEXT, p_event_type TEXT,
    p_status TEXT, p_period_end TIMESTAMPTZ, p_amount BIGINT, p_occurred_at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE subscription public.product_subscriptions; event_record UUID;
BEGIN
    SELECT * INTO subscription FROM product_subscriptions WHERE provider_subscription_id=p_provider_subscription_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_SUBSCRIPTION'; END IF;
    INSERT INTO product_payment_events(org_id,subscription_id,provider_event_id,provider_payment_id,event_type,amount_paise,occurred_at)
      VALUES(subscription.org_id,subscription.id,p_event_id,p_payment_id,p_event_type,p_amount,p_occurred_at)
      ON CONFLICT DO NOTHING RETURNING id INTO event_record;
    IF event_record IS NULL THEN RETURN jsonb_build_object('duplicate',true); END IF;
    IF p_event_type='subscription.charged' THEN
      UPDATE product_subscriptions SET current_period_end=GREATEST(current_period_end,p_period_end),updated_at=clock_timestamp() WHERE id=subscription.id;
    END IF;
    -- Store late events for audit, but do not let them regress a newer subscription state.
    IF subscription.last_event_at IS NULL OR p_occurred_at >= subscription.last_event_at THEN
      UPDATE product_subscriptions SET status=CASE
          WHEN p_status IN ('created','authenticated') AND subscription.status IN ('trial','active') THEN subscription.status
          ELSE p_status END,
        current_period_end=CASE WHEN p_event_type='subscription.charged' THEN GREATEST(current_period_end,p_period_end)
          ELSE current_period_end END,
        last_event_at=p_occurred_at,updated_at=now() WHERE id=subscription.id;
    END IF;
    RETURN jsonb_build_object('recorded',true);
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
