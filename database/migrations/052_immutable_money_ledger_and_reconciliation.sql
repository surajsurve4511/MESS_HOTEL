-- Migration 052: Immutable Money Ledger, Linked Reversals, and Reconciliation (IMP-10)
-- Implements: OPS-04, OPS-05, OPS-06, OPS-07, OPS-08, ACC-20, ACC-26, DEC-07, DEC-11
-- Author: Codex, 2026-11-24

BEGIN;

-- 0. Reversal-compatible invoice guard for fixed-period contracts
CREATE OR REPLACE FUNCTION public.guard_fixed_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  contract public.member_fixed_contracts;
  net_paid BIGINT;
BEGIN
  IF TG_OP = 'INSERT' THEN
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

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    SELECT COALESCE(sum(round(amount*100)),0)::BIGINT INTO net_paid FROM public.payments WHERE invoice_id=OLD.id;
    IF NEW.status = 'paid' AND net_paid <> contract.price_paise THEN
      RAISE EXCEPTION 'FIXED_BILL_STATUS_INVALID';
    ELSIF NEW.status IN ('generated', 'partial') AND net_paid = contract.price_paise THEN
      RAISE EXCEPTION 'FIXED_BILL_STATUS_INVALID';
    ELSIF NEW.status NOT IN ('generated', 'partial', 'paid') THEN
      RAISE EXCEPTION 'FIXED_BILL_STATUS_INVALID';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 0b. Reversal-compatible balance calculation
CREATE OR REPLACE FUNCTION public.member_invoice_amounts(p_invoice UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE billed NUMERIC; paid NUMERIC; credit NUMERIC; net NUMERIC;
BEGIN
 SELECT amount_due*100 INTO billed FROM public.invoices WHERE id=p_invoice;
 IF NOT FOUND OR billed IS NULL OR billed::TEXT IN ('NaN','Infinity','-Infinity') OR billed<0
  OR billed>9007199254740991 OR billed<>trunc(billed) OR EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=p_invoice
   AND (amount IS NULL OR amount::TEXT IN ('NaN','Infinity','-Infinity') OR (amount<=0 AND reversal_of IS NULL) OR (amount>=0 AND reversal_of IS NOT NULL) OR amount*100<>trunc(amount*100)))
  THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 SELECT COALESCE(sum(amount*100),0) INTO paid FROM public.payments WHERE invoice_id=p_invoice;
 SELECT COALESCE(sum(amount_paise),0) INTO credit FROM public.member_invoice_credit_notes WHERE invoice_id=p_invoice;
 IF paid>billed OR credit>billed OR paid<0 THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 net:=billed-credit;
 RETURN jsonb_build_object('billedPaise',billed::BIGINT,'paidPaise',paid::BIGINT,'creditPaise',credit::BIGINT,
  'netBilledPaise',net::BIGINT,'remainingPaise',GREATEST(net-paid,0)::BIGINT,'memberCreditPaise',GREATEST(paid-net,0)::BIGINT);
END; $$;

-- 0c. Reversal-compatible member collection
CREATE OR REPLACE FUNCTION public.record_member_collection(p_org UUID,p_actor UUID,p_invoice UUID,p_key UUID,p_amount_paise BIGINT,p_method TEXT,p_reference TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; bill public.invoices; site public.messes; previous public.member_collection_requests;
 amount_due NUMERIC; paid NUMERIC; payment UUID; receipt JSONB; subscription public.product_subscriptions;
 evidence_label TEXT;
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
     (amount IS NULL OR (amount<=0 AND reversal_of IS NULL) OR (amount>=0 AND reversal_of IS NOT NULL) OR amount*100<>trunc(amount*100) OR amount::TEXT IN ('NaN','Infinity','-Infinity')))
   THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 SELECT COALESCE(sum(amount*100),0) INTO paid FROM public.payments WHERE invoice_id=p_invoice;
 IF paid>amount_due OR paid<0 OR bill.amount_due::TEXT IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 IF paid+p_amount_paise>amount_due THEN RAISE EXCEPTION 'AMOUNT_EXCEEDS_BALANCE'; END IF;
 evidence_label := CASE WHEN p_method='cash' THEN 'cash_handed' ELSE 'manual_' || p_method END;
 INSERT INTO public.payments(invoice_id,amount,method,reference,recorded_by,paid_at,evidence_type)
 VALUES(p_invoice,p_amount_paise::NUMERIC/100,p_method,p_reference,p_actor,now(),evidence_label)
 RETURNING id INTO payment;
 paid:=paid+p_amount_paise;
 IF paid=amount_due THEN UPDATE public.invoices SET status='paid' WHERE id=p_invoice; END IF;
 receipt:=jsonb_build_object('paymentId',payment,'invoiceId',p_invoice,'key',p_key,'amountPaise',p_amount_paise,
   'totalPaidPaise',paid::BIGINT,'invoiceAmountPaise',amount_due::BIGINT,'remainingPaise',(amount_due-paid)::BIGINT,
   'status',CASE WHEN paid=amount_due THEN 'paid' ELSE 'partial' END,'evidence',evidence_label,'replayed',false);
 INSERT INTO public.member_collection_requests(org_id,actor_id,invoice_id,payment_id,request_key,amount_paise,method,reference,receipt,evidence_type)
 VALUES(p_org,p_actor,p_invoice,payment,p_key,p_amount_paise,p_method,p_reference,receipt,evidence_label);
 RETURN receipt;
END; $$;

-- 1. Schema Enhancements on Payments and Collections
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS evidence_type TEXT
  CHECK(evidence_type IN ('provider_verified', 'manual_upi', 'manual_card', 'manual_bank', 'cash_handed'))
  DEFAULT 'manual_upi';

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reversal_of UUID REFERENCES public.payments(id);

ALTER TABLE public.member_collection_requests ADD COLUMN IF NOT EXISTS evidence_type TEXT DEFAULT 'manual_upi';

-- Linked Reversals Table (Append-only immutable record of financial corrections)
CREATE TABLE IF NOT EXISTS public.payment_reversals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id),
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  original_payment_id UUID NOT NULL REFERENCES public.payments(id),
  reversal_payment_id UUID NOT NULL REFERENCES public.payments(id),
  request_key UUID NOT NULL,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),
  receipt JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(org_id, request_key)
);

CREATE INDEX IF NOT EXISTS idx_payment_reversals_original ON public.payment_reversals(original_payment_id);
CREATE INDEX IF NOT EXISTS idx_payments_reversal_of ON public.payments(reversal_of);
CREATE INDEX IF NOT EXISTS idx_payments_reference ON public.payments(reference) WHERE reference IS NOT NULL;

ALTER TABLE public.payment_reversals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_reversals FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.payment_reversals TO service_role;

-- Enforce append-only immutability on payment_reversals
DROP TRIGGER IF EXISTS retained_payment_reversal ON public.payment_reversals;
CREATE TRIGGER retained_payment_reversal
  BEFORE UPDATE OR DELETE ON public.payment_reversals
  FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();

-- 2. Atomic Payment Reversal RPC (OPS-05 / DEC-07 / ACC-20)
-- Appends a linked negative payment entry. Never mutates or deletes the original payment.
CREATE OR REPLACE FUNCTION public.record_payment_reversal(
  p_org UUID,
  p_actor UUID,
  p_payment_id UUID,
  p_key UUID,
  p_reason TEXT,
  p_evidence JSONB DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  account public.organizations;
  orig_pay public.payments;
  bill public.invoices;
  site public.messes;
  previous public.payment_reversals;
  reversal_pay UUID := gen_random_uuid();
  rev_id UUID := gen_random_uuid();
  clean_reason TEXT;
  orig_amount_paise BIGINT;
  rev_amount_paise BIGINT;
  net_paid NUMERIC;
  amount_due NUMERIC;
  receipt JSONB;
BEGIN
  IF p_org IS NULL OR p_actor IS NULL OR p_payment_id IS NULL OR p_key IS NULL OR p_reason IS NULL THEN
    RAISE EXCEPTION 'REVERSAL_INPUT_INVALID';
  END IF;

  clean_reason := btrim(p_reason);
  IF length(clean_reason) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'REVERSAL_INPUT_INVALID: reason length must be between 5 and 500 characters';
  END IF;

  -- Verify Organization and Caller Authority
  SELECT * INTO account FROM public.organizations WHERE id = p_org FOR SHARE;
  IF NOT FOUND OR account.approval_status <> 'active' THEN
    RAISE EXCEPTION 'REVERSAL_ACCESS_DENIED';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_actor AND org_id = p_org FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REVERSAL_ACCESS_DENIED';
  END IF;

  -- Advisory lock on request key
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT || ':reversal:' || p_key::TEXT, 0));

  -- Idempotency check
  SELECT * INTO previous FROM public.payment_reversals WHERE org_id = p_org AND request_key = p_key;
  IF FOUND THEN
    IF previous.actor_id <> p_actor OR previous.original_payment_id <> p_payment_id THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN previous.receipt || jsonb_build_object('replayed', true);
  END IF;

  -- Load original payment
  SELECT * INTO orig_pay FROM public.payments WHERE id = p_payment_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND';
  END IF;

  IF orig_pay.amount <= 0 THEN
    RAISE EXCEPTION 'CANNOT_REVERSE_REVERSAL: payment amount is not positive';
  END IF;

  -- Check if already reversed
  IF EXISTS (SELECT 1 FROM public.payments WHERE reversal_of = p_payment_id) THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_REVERSED';
  END IF;

  -- Load and lock invoice
  SELECT i.* INTO bill FROM public.invoices i
    JOIN public.messes m ON m.id = i.mess_id
    WHERE i.id = orig_pay.invoice_id AND m.org_id = p_org
    FOR UPDATE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVOICE_NOT_FOUND';
  END IF;

  -- Check location authority
  SELECT * INTO site FROM public.messes WHERE id = bill.mess_id AND org_id = p_org FOR SHARE;
  IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS (
    SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id = u.role_id
    WHERE u.user_id = p_actor AND u.mess_id = site.id AND lower(r.name) IN ('admin', 'manager')
      AND (r.org_id = p_org OR (r.org_id IS NULL AND r.is_system = true))
  ) THEN
    RAISE EXCEPTION 'REVERSAL_ACCESS_DENIED';
  END IF;

  orig_amount_paise := round(orig_pay.amount * 100)::BIGINT;
  rev_amount_paise := -orig_amount_paise;

  -- Append linked negative payment entry
  -- Bypass trigger retained_payment for insert (trigger is BEFORE UPDATE OR DELETE only)
  INSERT INTO public.payments(
    id, invoice_id, amount, method, reference, recorded_by, paid_at, evidence_type, reversal_of
  ) VALUES (
    reversal_pay, bill.id, rev_amount_paise::NUMERIC / 100, orig_pay.method,
    'REV:' || COALESCE(orig_pay.reference, orig_pay.id::TEXT),
    p_actor, now(), orig_pay.evidence_type, p_payment_id
  );

  -- Recalculate net paid
  SELECT COALESCE(sum(amount * 100), 0) INTO net_paid FROM public.payments WHERE invoice_id = bill.id;
  amount_due := round(bill.amount_due * 100);

  -- Update invoice status
  IF net_paid >= amount_due THEN
    UPDATE public.invoices SET status = 'paid' WHERE id = bill.id;
  ELSIF net_paid > 0 THEN
    UPDATE public.invoices SET status = 'partial' WHERE id = bill.id;
  ELSE
    UPDATE public.invoices SET status = 'generated' WHERE id = bill.id;
  END IF;

  receipt := jsonb_build_object(
    'reversalId', rev_id,
    'originalPaymentId', p_payment_id,
    'reversalPaymentId', reversal_pay,
    'invoiceId', bill.id,
    'key', p_key,
    'actorId', p_actor,
    'amountPaise', rev_amount_paise,
    'method', orig_pay.method,
    'reason', clean_reason,
    'remainingPaidPaise', net_paid::BIGINT,
    'invoiceStatus', CASE WHEN net_paid >= amount_due THEN 'paid' WHEN net_paid > 0 THEN 'partial' ELSE 'generated' END,
    'disclosure', 'Commercial Bill / Receipt for services rendered. Not a certified GST Tax Invoice. Subject to DEC-11 qualified legal and accounting review.',
    'replayed', false
  );

  INSERT INTO public.payment_reversals(
    id, org_id, actor_id, original_payment_id, reversal_payment_id, request_key, reason, receipt
  ) VALUES (
    rev_id, p_org, p_actor, p_payment_id, reversal_pay, p_key, clean_reason, receipt
  );

  RETURN receipt;
END;
$$;

-- 3. Payment Reconciliation Queue RPC (OPS-05 / OPS-06 / ACC-26)
CREATE OR REPLACE FUNCTION public.get_payment_reconciliation_queue(
  p_org UUID,
  p_mess UUID DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  account public.organizations;
  duplicate_refs JSONB;
  unsettled_refunds JSONB;
  overpayment_liabilities JSONB;
BEGIN
  SELECT * INTO account FROM public.organizations WHERE id = p_org;
  IF NOT FOUND OR account.approval_status <> 'active' THEN
    RAISE EXCEPTION 'RECONCILIATION_ACCESS_DENIED';
  END IF;

  -- 1. Duplicate payment references (e.g. repeated UPI UTR or bank references across payments)
  SELECT jsonb_agg(d) INTO duplicate_refs FROM (
    SELECT p.reference, p.method, count(*) as occurrence_count,
           jsonb_agg(jsonb_build_object(
             'paymentId', p.id,
             'invoiceId', p.invoice_id,
             'amount', p.amount,
             'paidAt', p.paid_at,
             'recordedBy', p.recorded_by,
             'evidenceType', p.evidence_type
           )) as payments
    FROM public.payments p
    JOIN public.invoices i ON i.id = p.invoice_id
    JOIN public.messes m ON m.id = i.mess_id
    WHERE m.org_id = p_org
      AND (p_mess IS NULL OR m.id = p_mess)
      AND p.reference IS NOT NULL
      AND p.amount > 0
      AND p.reversal_of IS NULL
    GROUP BY p.reference, p.method
    HAVING count(*) > 1
  ) d;

  -- 2. Unsettled Refunds (dispatched without return confirmation, or failed awaiting reconciliation)
  SELECT jsonb_agg(u) INTO unsettled_refunds FROM (
    SELECT c.id as case_id, c.invoice_id, c.amount_paise, c.reason,
           e.state, e.version, e.created_at as last_transition_at,
           e.receipt->>'method' as method,
           e.receipt->>'reference' as reference
    FROM public.member_refund_cases c
    JOIN public.invoices i ON i.id = c.invoice_id
    JOIN public.messes m ON m.id = i.mess_id
    JOIN LATERAL (
      SELECT state, version, created_at, receipt
      FROM public.member_refund_events
      WHERE case_id = c.id
      ORDER BY version DESC LIMIT 1
    ) e ON true
    WHERE m.org_id = p_org
      AND (p_mess IS NULL OR m.id = p_mess)
      AND e.state IN ('dispatched', 'failed_reconciled')
    ORDER BY c.created_at DESC
  ) u;

  -- 3. Overpayment Liabilities (Invoices where paid + credits > billed amount)
  SELECT jsonb_agg(o) INTO overpayment_liabilities FROM (
    SELECT i.id as invoice_id, i.subscriber_id, m.id as mess_id, m.name as mess_name,
           round(i.amount_due * 100)::BIGINT as billed_paise,
           round(COALESCE(i.credits, 0) * 100)::BIGINT as credit_paise,
           round(COALESCE(sum(p.amount), 0) * 100)::BIGINT as paid_paise,
           (round(COALESCE(sum(p.amount), 0) * 100)::BIGINT - (round(i.amount_due * 100)::BIGINT - round(COALESCE(i.credits, 0) * 100)::BIGINT)) as overpayment_liability_paise
    FROM public.invoices i
    JOIN public.messes m ON m.id = i.mess_id
    LEFT JOIN public.payments p ON p.invoice_id = i.id
    WHERE m.org_id = p_org
      AND (p_mess IS NULL OR m.id = p_mess)
    GROUP BY i.id, i.subscriber_id, m.id, m.name, i.amount_due, i.credits
    HAVING round(COALESCE(sum(p.amount), 0) * 100) > (round(i.amount_due * 100) - round(COALESCE(i.credits, 0) * 100))
  ) o;

  RETURN jsonb_build_object(
    'orgId', p_org,
    'messId', p_mess,
    'generatedAt', now(),
    'duplicateReferences', COALESCE(duplicate_refs, '[]'::jsonb),
    'unsettledRefunds', COALESCE(unsettled_refunds, '[]'::jsonb),
    'overpaymentLiabilities', COALESCE(overpayment_liabilities, '[]'::jsonb),
    'disclosure', 'Commercial reconciliation telemetry. Subject to DEC-11 qualified legal and accounting review.'
  );
END;
$$;

-- Permissions
REVOKE ALL ON FUNCTION public.record_payment_reversal(UUID, UUID, UUID, UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_reversal(UUID, UUID, UUID, UUID, TEXT, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.get_payment_reconciliation_queue(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_payment_reconciliation_queue(UUID, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
