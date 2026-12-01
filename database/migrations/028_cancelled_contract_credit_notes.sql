-- Explicit owner credit notes on already-effective cancellations. No automatic proration or refund.
-- Author: Codex, 2026-10-07. Forward-only; preserves original bills, payments and service entitlement.
BEGIN;
CREATE TABLE public.member_invoice_credit_notes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id),invoice_id UUID NOT NULL REFERENCES public.invoices(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),request_key UUID NOT NULL,
 amount_paise BIGINT NOT NULL CHECK(amount_paise BETWEEN 1 AND 1000000000),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 source_product TEXT NOT NULL DEFAULT 'mess' CHECK(source_product='mess'),receipt JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),deleted_at TIMESTAMPTZ,
 UNIQUE(org_id,request_key)
);
CREATE INDEX idx_member_invoice_credit_notes_invoice ON public.member_invoice_credit_notes(invoice_id);
CREATE INDEX idx_member_invoice_credit_notes_mess ON public.member_invoice_credit_notes(mess_id);
CREATE INDEX idx_member_invoice_credit_notes_actor ON public.member_invoice_credit_notes(actor_id);
ALTER TABLE public.member_invoice_credit_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_invoice_credit_notes FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.member_invoice_credit_notes TO service_role;
CREATE TRIGGER retained_invoice_credit_note BEFORE UPDATE OR DELETE ON public.member_invoice_credit_notes
 FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();

-- Caller must hold site and invoice locks before using this result for a write.
CREATE FUNCTION public.member_invoice_amounts(p_invoice UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE billed NUMERIC; paid NUMERIC; credit NUMERIC; net NUMERIC;
BEGIN
 SELECT amount_due*100 INTO billed FROM public.invoices WHERE id=p_invoice;
 IF NOT FOUND OR billed IS NULL OR billed::TEXT IN ('NaN','Infinity','-Infinity') OR billed<0
  OR billed>9007199254740991 OR billed<>trunc(billed) OR EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=p_invoice
   AND (amount IS NULL OR amount::TEXT IN ('NaN','Infinity','-Infinity') OR amount<=0 OR amount*100<>trunc(amount*100)))
  THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 SELECT COALESCE(sum(amount*100),0) INTO paid FROM public.payments WHERE invoice_id=p_invoice;
 SELECT COALESCE(sum(amount_paise),0) INTO credit FROM public.member_invoice_credit_notes WHERE invoice_id=p_invoice;
 IF paid>billed OR credit>billed THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 net:=billed-credit;
 RETURN jsonb_build_object('billedPaise',billed::BIGINT,'paidPaise',paid::BIGINT,'creditPaise',credit::BIGINT,
  'netBilledPaise',net::BIGINT,'remainingPaise',GREATEST(net-paid,0)::BIGINT,'memberCreditPaise',GREATEST(paid-net,0)::BIGINT);
END; $$;
REVOKE ALL ON FUNCTION public.member_invoice_amounts(UUID) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.issue_member_credit_note(p_org UUID,p_actor UUID,p_input JSONB) RETURNS JSONB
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
  WHERE c.invoice_id=invoice AND c.org_id=p_org AND x.effective_on<=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE)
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
REVOKE ALL ON FUNCTION public.issue_member_credit_note(UUID,UUID,JSONB) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.issue_member_credit_note(UUID,UUID,JSONB) TO service_role;

-- Same authority and immutable retry semantics as 025; only new collections use the adjusted debt.
CREATE OR REPLACE FUNCTION public.record_member_collection(p_org UUID,p_actor UUID,p_invoice UUID,p_key UUID,p_amount_paise BIGINT,p_method TEXT,p_reference TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; bill public.invoices; site public.messes; previous public.member_collection_requests;
 amounts JSONB; paid BIGINT; billed BIGINT; credit BIGINT; remaining BIGINT; payment UUID; receipt JSONB; subscription public.product_subscriptions;
BEGIN
 IF p_org IS NULL OR p_actor IS NULL OR p_invoice IS NULL OR p_key IS NULL OR p_amount_paise IS NULL
  OR p_amount_paise NOT BETWEEN 1 AND 1000000000 OR p_method IS NULL OR p_method NOT IN ('cash','upi','card','bank_transfer')
  OR length(COALESCE(p_reference,''))>100 THEN RAISE EXCEPTION 'COLLECTION_INPUT_INVALID'; END IF;
 p_reference:=NULLIF(btrim(p_reference),'');
 IF p_method<>'cash' AND p_reference IS NULL THEN RAISE EXCEPTION 'REFERENCE_REQUIRED'; END IF;
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status<>'active' THEN RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED'; END IF;
 SELECT m.* INTO site FROM public.messes m JOIN public.invoices i ON i.mess_id=m.id WHERE i.id=p_invoice AND m.org_id=p_org FOR UPDATE OF m;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_NOT_FOUND'; END IF;
 IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
  SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id WHERE u.user_id=p_actor AND u.mess_id=site.id
  AND lower(r.name) IN ('admin','manager') AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true)))
  THEN RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':'||p_key::TEXT,0));
 SELECT * INTO previous FROM public.member_collection_requests WHERE org_id=p_org AND request_key=p_key;
 IF FOUND THEN
  IF previous.actor_id<>p_actor OR previous.invoice_id<>p_invoice OR previous.amount_paise<>p_amount_paise OR previous.method<>p_method
   OR previous.reference IS DISTINCT FROM p_reference THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN previous.receipt||jsonb_build_object('replayed',true);
 END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status NOT IN ('active','trial') OR subscription.current_period_end IS NULL
  OR subscription.current_period_end<=now() THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state NOT IN ('active','closing') THEN RAISE EXCEPTION 'LOCATION_INACTIVE'; END IF;
 SELECT * INTO bill FROM public.invoices WHERE id=p_invoice AND mess_id=site.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVOICE_NOT_FOUND'; END IF;
 IF bill.status IS NULL OR bill.status NOT IN ('generated','sent','partial','paid') THEN RAISE EXCEPTION 'INVOICE_NOT_COLLECTIBLE'; END IF;
 amounts:=public.member_invoice_amounts(p_invoice);
 remaining:=(amounts->>'remainingPaise')::BIGINT;
 IF p_amount_paise>remaining THEN RAISE EXCEPTION 'AMOUNT_EXCEEDS_BALANCE'; END IF;
 paid:=(amounts->>'paidPaise')::BIGINT+p_amount_paise; billed:=(amounts->>'billedPaise')::BIGINT; credit:=(amounts->>'creditPaise')::BIGINT;
 INSERT INTO public.payments(invoice_id,amount,method,reference,recorded_by,paid_at)
  VALUES(p_invoice,p_amount_paise::NUMERIC/100,p_method,p_reference,p_actor,now()) RETURNING id INTO payment;
 -- Preserve original full-payment status/activation semantics. Credits never grant service.
 IF paid=billed THEN UPDATE public.invoices SET status='paid' WHERE id=p_invoice; END IF;
 receipt:=jsonb_build_object('paymentId',payment,'invoiceId',p_invoice,'key',p_key,'amountPaise',p_amount_paise,
  'totalPaidPaise',paid,'invoiceAmountPaise',billed,'creditPaise',credit,'remainingPaise',remaining-p_amount_paise,
  'status',CASE WHEN remaining=p_amount_paise THEN 'paid' ELSE 'partial' END,'evidence','staff_recorded','replayed',false);
 INSERT INTO public.member_collection_requests(org_id,actor_id,invoice_id,payment_id,request_key,amount_paise,method,reference,receipt)
  VALUES(p_org,p_actor,p_invoice,payment,p_key,p_amount_paise,p_method,p_reference,receipt);
 RETURN receipt;
END; $$;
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
       AND (i.amount_due IS NULL OR i.amount_due-(SELECT COALESCE(sum(n.amount_paise),0)::NUMERIC/100 FROM public.member_invoice_credit_notes n WHERE n.invoice_id=i.id)<>(SELECT COALESCE(sum(p.amount),0) FROM public.payments p WHERE p.invoice_id=i.id))),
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
NOTIFY pgrst,'reload schema';
COMMIT;
