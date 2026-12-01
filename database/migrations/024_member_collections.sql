-- Atomic, replay-safe manual receipts, exact paise and persisted location authority.
-- Codex, 2026-10-03. No financial backfill, refund policy or subscription grace change.
BEGIN;
CREATE TABLE public.member_collection_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),invoice_id UUID NOT NULL REFERENCES public.invoices(id),
 payment_id UUID NOT NULL UNIQUE REFERENCES public.payments(id),request_key UUID NOT NULL,
 amount_paise BIGINT NOT NULL CHECK(amount_paise>0),method TEXT NOT NULL,reference TEXT,
 receipt JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),deleted_at TIMESTAMPTZ,
 UNIQUE(org_id,request_key)
);
CREATE INDEX idx_member_collection_actor ON public.member_collection_requests(actor_id);
CREATE INDEX idx_member_collection_invoice ON public.member_collection_requests(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON public.payments(invoice_id);
ALTER TABLE public.member_collection_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_collection_requests FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.member_collection_requests TO service_role;
-- Existing receipts remain readable. New receipts must pass the service-only transaction.
REVOKE INSERT,UPDATE,DELETE ON public.payments FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.reject_receipt_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'RECEIPT_IMMUTABLE'; END; $$;
CREATE TRIGGER retained_payment BEFORE UPDATE OR DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
CREATE TRIGGER retained_collection_request BEFORE UPDATE OR DELETE ON public.member_collection_requests FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
REVOKE ALL ON FUNCTION public.reject_receipt_mutation() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.record_member_collection(p_org UUID,p_actor UUID,p_invoice UUID,p_key UUID,p_amount_paise BIGINT,p_method TEXT,p_reference TEXT)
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
 SELECT m.* INTO site FROM public.messes m JOIN public.invoices i ON i.mess_id=m.id WHERE i.id=p_invoice AND m.org_id=p_org FOR SHARE OF m;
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
REVOKE ALL ON FUNCTION public.record_member_collection(UUID,UUID,UUID,UUID,BIGINT,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_member_collection(UUID,UUID,UUID,UUID,BIGINT,TEXT,TEXT) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
