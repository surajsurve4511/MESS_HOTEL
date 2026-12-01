-- Migration 049: Product Entitlements, One-Time Trial Identity, Expiry & Closeout Lifecycle
-- Requirements: SUB-01, SUB-02, SUB-05, SUB-11, DEC-04, DEC-05, ACC-06, ACC-09, ACC-11
-- Author: Codex, 2026-11-24.

BEGIN;

-- 1. Permanent, immutable one-time trial identity registry
CREATE TABLE IF NOT EXISTS public.product_trial_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id),
    product_id TEXT NOT NULL CHECK (product_id IN ('mess','restaurant','room_service')),
    trial_days INTEGER NOT NULL CHECK (trial_days = 14),
    started_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    period_end TIMESTAMPTZ NOT NULL,
    granted_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (org_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_product_trial_grants_org ON public.product_trial_grants(org_id);
ALTER TABLE public.product_trial_grants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_trial_grants_read ON public.product_trial_grants;
CREATE POLICY product_trial_grants_read ON public.product_trial_grants FOR SELECT TO authenticated
    USING (org_id IN (SELECT org_id FROM public.profiles WHERE id = auth.uid()));

-- Trial grants are strictly append-only and immutable
CREATE OR REPLACE FUNCTION public.reject_trial_grant_mutation()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
    RAISE EXCEPTION 'TRIAL_GRANT_IMMUTABLE';
END; $$;

DROP TRIGGER IF EXISTS immutable_product_trial_grants ON public.product_trial_grants;
CREATE TRIGGER immutable_product_trial_grants BEFORE UPDATE OR DELETE ON public.product_trial_grants
FOR EACH ROW EXECUTE FUNCTION public.reject_trial_grant_mutation();
REVOKE ALL ON FUNCTION public.reject_trial_grant_mutation() FROM PUBLIC, anon, authenticated, service_role;

-- Ensure product_subscriptions has trial_started_at column
ALTER TABLE public.product_subscriptions ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;

-- Backfill existing recorded trials into product_trial_grants
INSERT INTO public.product_trial_grants(org_id, product_id, trial_days, started_at, period_end)
SELECT org_id, product_id, 14, trial_started_at, COALESCE(current_period_end, trial_started_at + interval '14 days')
FROM public.product_subscriptions
WHERE trial_started_at IS NOT NULL
ON CONFLICT (org_id, product_id) DO NOTHING;

-- 2. Update start_product_trial RPC to enforce business status and trial grant immutability
CREATE OR REPLACE FUNCTION public.start_product_trial(p_org_id UUID, p_product_id TEXT, p_trial_days INTEGER)
RETURNS public.product_subscriptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    result public.product_subscriptions;
    account public.organizations;
    started TIMESTAMPTZ := clock_timestamp();
    period_end TIMESTAMPTZ;
BEGIN
    IF p_product_id NOT IN ('mess','restaurant','room_service') OR p_trial_days <> 14 THEN
        RAISE EXCEPTION 'INVALID_TRIAL';
    END IF;

    SELECT * INTO account FROM public.organizations WHERE id = p_org_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND';
    END IF;
    IF account.approval_status = 'suspended' THEN
        RAISE EXCEPTION 'BUSINESS_SUSPENDED';
    END IF;
    IF account.approval_status <> 'active' THEN
        RAISE EXCEPTION 'ORG_NOT_ACTIVE';
    END IF;

    -- Check permanent trial grants registry
    PERFORM 1 FROM public.product_trial_grants WHERE org_id = p_org_id AND product_id = p_product_id;
    IF FOUND THEN
        RAISE EXCEPTION 'TRIAL_ALREADY_USED';
    END IF;

    -- Check existing subscription record
    SELECT * INTO result FROM public.product_subscriptions WHERE org_id = p_org_id AND product_id = p_product_id FOR UPDATE;
    IF FOUND AND result.trial_started_at IS NOT NULL THEN
        RAISE EXCEPTION 'TRIAL_ALREADY_USED';
    END IF;

    period_end := started + make_interval(days => p_trial_days);

    INSERT INTO public.product_trial_grants(org_id, product_id, trial_days, started_at, period_end, granted_by)
    VALUES(p_org_id, p_product_id, p_trial_days, started, period_end, auth.uid());

    IF result.id IS NOT NULL THEN
        UPDATE public.product_subscriptions
        SET status = 'trial',
            trial_started_at = started,
            current_period_end = period_end,
            updated_at = started
        WHERE id = result.id
        RETURNING * INTO result;
    ELSE
        INSERT INTO public.product_subscriptions(org_id, product_id, status, trial_started_at, current_period_end)
        VALUES(p_org_id, p_product_id, 'trial', started, period_end)
        RETURNING * INTO result;
    END IF;

    RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.start_product_trial(UUID,TEXT,INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_product_trial(UUID,TEXT,INTEGER) TO service_role;

-- 3. Update record_member_collection to permit existing-obligation closeout after subscription expiry
-- but strictly enforce active business approval status (suspension denies closeout).
CREATE OR REPLACE FUNCTION public.record_member_collection(
    p_org UUID,
    p_actor UUID,
    p_invoice UUID,
    p_key UUID,
    p_amount_paise BIGINT,
    p_method TEXT,
    p_reference TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    account public.organizations;
    bill public.invoices;
    site public.messes;
    previous public.member_collection_requests;
    amount_due NUMERIC;
    paid NUMERIC;
    payment UUID;
    receipt JSONB;
    subscription public.product_subscriptions;
BEGIN
    IF p_org IS NULL OR p_actor IS NULL OR p_invoice IS NULL OR p_key IS NULL OR p_amount_paise IS NULL
      OR p_amount_paise NOT BETWEEN 1 AND 1000000000 OR p_method IS NULL OR p_method NOT IN ('cash','upi','card','bank_transfer')
      OR length(COALESCE(p_reference,''))>100 THEN
        RAISE EXCEPTION 'COLLECTION_INPUT_INVALID';
    END IF;
    p_reference := NULLIF(btrim(p_reference),'');
    IF p_method <> 'cash' AND p_reference IS NULL THEN
        RAISE EXCEPTION 'REFERENCE_REQUIRED';
    END IF;

    SELECT * INTO account FROM public.organizations WHERE id = p_org FOR SHARE;
    IF NOT FOUND OR account.approval_status <> 'active' THEN
        RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED';
    END IF;

    PERFORM 1 FROM public.profiles WHERE id = p_actor AND org_id = p_org FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED';
    END IF;

    SELECT m.* INTO site FROM public.messes m JOIN public.invoices i ON i.mess_id = m.id
    WHERE i.id = p_invoice AND m.org_id = p_org FOR SHARE OF m;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'INVOICE_NOT_FOUND';
    END IF;

    IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
        SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id = u.role_id
        WHERE u.user_id = p_actor AND u.mess_id = site.id AND lower(r.name) IN ('admin','manager')
          AND (r.org_id = p_org OR (r.org_id IS NULL AND r.is_system = true))
    ) THEN
        RAISE EXCEPTION 'COLLECTION_ACCESS_DENIED';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':'||p_key::TEXT,0));
    SELECT * INTO previous FROM public.member_collection_requests WHERE org_id = p_org AND request_key = p_key;
    IF FOUND THEN
        IF previous.actor_id <> p_actor OR previous.invoice_id <> p_invoice OR previous.amount_paise <> p_amount_paise
          OR previous.method <> p_method OR previous.reference IS DISTINCT FROM p_reference THEN
            RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
        END IF;
        RETURN previous.receipt || jsonb_build_object('replayed', true);
    END IF;

    -- Existing-obligation closeout: requires product subscription existence, but allows
    -- collecting on pre-existing invoices even if subscription period is expired.
    SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id = p_org AND product_id = 'mess' FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PRODUCT_NOT_ACTIVATED';
    END IF;

    IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state NOT IN ('active','closing') THEN
        RAISE EXCEPTION 'LOCATION_INACTIVE';
    END IF;

    SELECT * INTO bill FROM public.invoices WHERE id = p_invoice AND mess_id = site.id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'INVOICE_NOT_FOUND';
    END IF;
    IF bill.status IS NULL OR bill.status NOT IN ('generated','sent','partial','paid') THEN
        RAISE EXCEPTION 'INVOICE_NOT_COLLECTIBLE';
    END IF;

    amount_due := bill.amount_due * 100;
    IF amount_due IS NULL OR amount_due < 0 OR amount_due > 9007199254740991 OR amount_due <> trunc(amount_due)
      OR EXISTS(SELECT 1 FROM public.payments WHERE invoice_id = p_invoice AND
        (amount IS NULL OR amount <= 0 OR amount*100 <> trunc(amount*100) OR amount::TEXT IN ('NaN','Infinity','-Infinity')))
      THEN
        RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED';
    END IF;

    SELECT COALESCE(sum(amount*100),0) INTO paid FROM public.payments WHERE invoice_id = p_invoice;
    IF paid > amount_due OR bill.amount_due::TEXT IN ('NaN','Infinity','-Infinity') THEN
        RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED';
    END IF;
    IF paid + p_amount_paise > amount_due THEN
        RAISE EXCEPTION 'AMOUNT_EXCEEDS_BALANCE';
    END IF;

    INSERT INTO public.payments(invoice_id, amount, method, reference, recorded_by, paid_at)
    VALUES(p_invoice, p_amount_paise::NUMERIC/100, p_method, p_reference, p_actor, clock_timestamp())
    RETURNING id INTO payment;

    paid := paid + p_amount_paise;
    IF paid = amount_due THEN
        UPDATE public.invoices SET status = 'paid' WHERE id = p_invoice;
    END IF;

    receipt := jsonb_build_object(
        'paymentId', payment,
        'invoiceId', p_invoice,
        'key', p_key,
        'amountPaise', p_amount_paise,
        'totalPaidPaise', paid::BIGINT,
        'invoiceAmountPaise', amount_due::BIGINT,
        'remainingPaise', (amount_due - paid)::BIGINT,
        'status', CASE WHEN paid = amount_due THEN 'paid' ELSE 'partial' END,
        'evidence', 'staff_recorded',
        'replayed', false
    );

    INSERT INTO public.member_collection_requests(org_id, actor_id, invoice_id, payment_id, request_key, amount_paise, method, reference, receipt)
    VALUES(p_org, p_actor, p_invoice, payment, p_key, p_amount_paise, p_method, p_reference, receipt);

    RETURN receipt;
END; $$;
REVOKE ALL ON FUNCTION public.record_member_collection(UUID,UUID,UUID,UUID,BIGINT,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_member_collection(UUID,UUID,UUID,UUID,BIGINT,TEXT,TEXT) TO service_role;

-- 4. Update issue_member_credit_note to permit existing-obligation closeout after expiry
CREATE OR REPLACE FUNCTION public.issue_member_credit_note(p_org UUID, p_actor UUID, p_input JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    account public.organizations;
    site public.messes;
    bill public.invoices;
    previous public.member_invoice_credit_notes;
    subscription public.product_subscriptions;
    invoice UUID;
    key UUID;
    amount BIGINT;
    reason TEXT;
    amounts JSONB;
    receipt JSONB;
    note UUID := gen_random_uuid();
    credit BIGINT;
    net BIGINT;
    paid BIGINT;
BEGIN
    IF p_input IS NULL OR jsonb_typeof(p_input)<>'object' OR NOT p_input ?& ARRAY['key','invoiceId','amountPaise','reason','expected']
      OR (p_input-ARRAY['key','invoiceId','amountPaise','reason','expected'])<>'{}'::JSONB THEN
        RAISE EXCEPTION 'CREDIT_INPUT_INVALID';
    END IF;
    invoice := (p_input->>'invoiceId')::UUID;
    key := (p_input->>'key')::UUID;
    reason := btrim(p_input->>'reason');
    IF invoice IS NULL OR key IS NULL OR jsonb_typeof(p_input->'amountPaise') IS DISTINCT FROM 'number'
      OR (p_input->>'amountPaise')::NUMERIC NOT BETWEEN 1 AND 1000000000
      OR (p_input->>'amountPaise')::NUMERIC <> trunc((p_input->>'amountPaise')::NUMERIC)
      OR jsonb_typeof(p_input->'reason') IS DISTINCT FROM 'string' OR COALESCE(length(reason),0) NOT BETWEEN 5 AND 500 THEN
        RAISE EXCEPTION 'CREDIT_INPUT_INVALID';
    END IF;
    amount := (p_input->>'amountPaise')::BIGINT;

    SELECT * INTO account FROM public.organizations WHERE id = p_org FOR SHARE;
    IF NOT FOUND OR account.approval_status <> 'active' OR account.owner_id IS DISTINCT FROM p_actor THEN
        RAISE EXCEPTION 'CREDIT_ACCESS_DENIED';
    END IF;

    PERFORM 1 FROM public.profiles WHERE id = p_actor AND org_id = p_org FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'CREDIT_ACCESS_DENIED';
    END IF;

    SELECT m.* INTO site FROM public.messes m JOIN public.invoices i ON i.mess_id = m.id
    WHERE i.id = invoice AND m.org_id = p_org FOR UPDATE OF m;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'CREDIT_ACCESS_DENIED';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':credit:'||key::TEXT,0));
    SELECT * INTO previous FROM public.member_invoice_credit_notes WHERE org_id = p_org AND request_key = key;
    IF FOUND THEN
        IF previous.actor_id <> p_actor OR previous.invoice_id <> invoice OR previous.amount_paise <> amount OR previous.reason <> reason
          OR p_input->'expected' IS DISTINCT FROM jsonb_build_object('billedPaise',previous.receipt->'billedPaise',
            'paidPaise',previous.receipt->'paidPaise','creditPaise',(previous.receipt->>'creditPaise')::BIGINT-previous.amount_paise) THEN
            RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
        END IF;
        RETURN previous.receipt || jsonb_build_object('replayed', true);
    END IF;

    IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state NOT IN ('active','closing') THEN
        RAISE EXCEPTION 'CREDIT_LOCATION_UNAVAILABLE';
    END IF;

    -- Existing-obligation closeout: credit note on cancelled contract is permitted after expiry
    SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id = p_org AND product_id = 'mess' FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PRODUCT_NOT_ACTIVATED';
    END IF;

    SELECT * INTO bill FROM public.invoices WHERE id = invoice AND mess_id = site.id FOR UPDATE;
    IF bill.status IS NULL OR bill.status NOT IN ('generated','sent','partial','paid') THEN
        RAISE EXCEPTION 'CREDIT_BILL_UNAVAILABLE';
    END IF;

    IF NOT EXISTS(SELECT 1 FROM public.member_fixed_contracts c JOIN public.member_contract_cancellations x ON x.contract_id = c.id
      WHERE c.invoice_id = invoice AND c.org_id = p_org AND x.effective_on <= (clock_timestamp() AT TIME ZONE COALESCE(site.timezone, 'Asia/Kolkata'))::DATE) THEN
        RAISE EXCEPTION 'EFFECTIVE_CANCELLATION_REQUIRED';
    END IF;

    amounts := public.member_invoice_amounts(invoice);
    IF p_input->'expected' IS DISTINCT FROM (amounts-ARRAY['netBilledPaise','remainingPaise','memberCreditPaise']) THEN
        RAISE EXCEPTION 'CREDIT_BALANCE_CHANGED';
    END IF;
    IF amount > (amounts->>'netBilledPaise')::BIGINT THEN
        RAISE EXCEPTION 'CREDIT_EXCEEDS_BILL';
    END IF;

    credit := (amounts->>'creditPaise')::BIGINT + amount;
    net := (amounts->>'billedPaise')::BIGINT - credit;
    paid := (amounts->>'paidPaise')::BIGINT;

    receipt := amounts || jsonb_build_object(
        'creditNoteId', note,
        'invoiceId', invoice,
        'key', key,
        'actorId', p_actor,
        'amountPaise', amount,
        'reason', reason,
        'creditPaise', credit,
        'netBilledPaise', net,
        'remainingPaise', GREATEST(net - paid, 0),
        'memberCreditPaise', GREATEST(paid - net, 0),
        'moneyReturned', false,
        'replayed', false
    );

    INSERT INTO public.member_invoice_credit_notes(id, org_id, mess_id, invoice_id, actor_id, request_key, amount_paise, reason, receipt)
    VALUES(note, p_org, site.id, invoice, p_actor, key, amount, reason, receipt);

    RETURN receipt;
END; $$;
REVOKE ALL ON FUNCTION public.issue_member_credit_note(UUID,UUID,JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_member_credit_note(UUID,UUID,JSONB) TO service_role;

-- 5. Update member_refund_authority to permit refund closeout on existing contracts after expiry
CREATE OR REPLACE FUNCTION public.member_refund_authority(
    p_org UUID,
    p_actor UUID,
    p_mess UUID,
    p_owner BOOLEAN,
    p_assurance JSONB,
    p_write BOOLEAN DEFAULT true
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    account public.organizations;
    verified TIMESTAMPTZ;
    expiry TIMESTAMPTZ;
BEGIN
    SELECT * INTO account FROM public.organizations WHERE id = p_org FOR SHARE;
    IF NOT FOUND OR account.approval_status IS DISTINCT FROM 'active' THEN
        RAISE EXCEPTION 'REFUND_ACCESS_DENIED';
    END IF;

    PERFORM 1 FROM auth.users WHERE id = p_actor AND email IS NOT NULL AND email_confirmed_at IS NOT NULL
      AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until <= clock_timestamp()) FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'REFUND_ACCESS_DENIED';
    END IF;

    PERFORM 1 FROM public.profiles WHERE id = p_actor AND org_id = p_org FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'REFUND_ACCESS_DENIED';
    END IF;

    IF account.owner_id IS DISTINCT FROM p_actor THEN
        IF p_owner OR NOT EXISTS(
            SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id = u.role_id
            WHERE u.user_id = p_actor AND u.mess_id = p_mess AND (r.org_id = p_org OR (r.org_id IS NULL AND r.is_system = true))
              AND lower(btrim(r.name)) IN ('admin','manager')
        ) THEN
            RAISE EXCEPTION 'REFUND_ACCESS_DENIED';
        END IF;
    END IF;

    IF NOT EXISTS(
        SELECT 1 FROM public.messes WHERE id = p_mess AND org_id = p_org
          AND (NOT p_write OR (is_active = true AND lifecycle_state IN ('active','closing')))
    ) THEN
        RAISE EXCEPTION 'REFUND_ACCESS_DENIED';
    END IF;

    -- Existing-obligation closeout: refunds on existing contracts are permitted after expiry
    PERFORM 1 FROM public.product_subscriptions WHERE org_id = p_org AND product_id = 'mess' FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PRODUCT_NOT_ACTIVATED';
    END IF;

    IF p_owner THEN
        IF p_assurance IS NULL OR jsonb_typeof(p_assurance) IS DISTINCT FROM 'object'
          OR p_assurance->>'actorId' IS DISTINCT FROM p_actor::TEXT
          OR NOT p_assurance ?& ARRAY['actorId','verifiedAt','expiresAt']
          OR (p_assurance-ARRAY['actorId','verifiedAt','expiresAt'])<>'{}'::JSONB THEN
            RAISE EXCEPTION 'REFUND_MFA_REQUIRED';
        END IF;
        BEGIN
            verified := (p_assurance->>'verifiedAt')::TIMESTAMPTZ;
            expiry := (p_assurance->>'expiresAt')::TIMESTAMPTZ;
        EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
            RAISE EXCEPTION 'REFUND_MFA_REQUIRED';
        END;
        IF verified IS NULL OR expiry IS NULL OR expiry <= verified
          OR clock_timestamp() NOT BETWEEN verified AND expiry
          OR expiry > verified + interval '900 seconds' THEN
            RAISE EXCEPTION 'REFUND_MFA_REQUIRED';
        END IF;
    END IF;
END; $$;
REVOKE ALL ON FUNCTION public.member_refund_authority(UUID,UUID,UUID,BOOLEAN,JSONB,BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_refund_authority(UUID,UUID,UUID,BOOLEAN,JSONB,BOOLEAN) TO service_role;

-- 6. SQL Helper: check_product_entitlement
CREATE OR REPLACE FUNCTION public.check_product_entitlement(p_org_id UUID, p_product_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    org_rec public.organizations;
    sub_rec public.product_subscriptions;
    now_ts TIMESTAMPTZ := clock_timestamp();
    is_exp BOOLEAN := false;
    ent_state TEXT;
    can_read BOOLEAN := false;
    can_close BOOLEAN := false;
    can_commit BOOLEAN := false;
    action_msg TEXT;
    denial_code TEXT;
    denial_msg TEXT;
BEGIN
    SELECT * INTO org_rec FROM public.organizations WHERE id = p_org_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('allowed', false, 'code', 'ORGANIZATION_NOT_FOUND', 'message', 'Organization not found');
    END IF;

    IF org_rec.approval_status = 'suspended' THEN
        RETURN jsonb_build_object(
            'productId', p_product_id,
            'state', 'suspended',
            'isActive', false,
            'isExpired', true,
            'canReadHistory', false,
            'canCloseoutObligations', false,
            'canCreateCommitments', false,
            'currentPeriodEnd', null,
            'graceDeadline', null,
            'nextAction', 'Contact platform administrator to review account security suspension.',
            'denialCode', 'BUSINESS_SUSPENDED',
            'denialReason', 'Business access suspended'
        );
    ELSIF org_rec.approval_status = 'rejected' THEN
        RETURN jsonb_build_object(
            'productId', p_product_id,
            'state', 'rejected',
            'isActive', false,
            'isExpired', true,
            'canReadHistory', false,
            'canCloseoutObligations', false,
            'canCreateCommitments', false,
            'currentPeriodEnd', null,
            'graceDeadline', null,
            'nextAction', 'Contact platform administrator regarding business application review.',
            'denialCode', 'BUSINESS_REJECTED',
            'denialReason', 'Business application not approved'
        );
    ELSIF org_rec.approval_status <> 'active' THEN
        RETURN jsonb_build_object(
            'productId', p_product_id,
            'state', 'pending_approval',
            'isActive', false,
            'isExpired', false,
            'canReadHistory', false,
            'canCloseoutObligations', false,
            'canCreateCommitments', false,
            'currentPeriodEnd', null,
            'graceDeadline', null,
            'nextAction', 'Awaiting platform review before operational access is available.',
            'denialCode', 'BUSINESS_PENDING_APPROVAL',
            'denialReason', 'Business approval required'
        );
    END IF;

    SELECT * INTO sub_rec FROM public.product_subscriptions
    WHERE org_id = p_org_id AND product_id = p_product_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'productId', p_product_id,
            'state', 'unactivated',
            'isActive', false,
            'isExpired', false,
            'canReadHistory', false,
            'canCloseoutObligations', false,
            'canCreateCommitments', false,
            'currentPeriodEnd', null,
            'graceDeadline', null,
            'nextAction', 'Activate a 14-day trial or subscribe to a plan in /platform.',
            'denialCode', 'PRODUCT_NOT_ACTIVATED',
            'denialReason', 'Product is not activated'
        );
    END IF;

    is_exp := (sub_rec.current_period_end IS NULL OR sub_rec.current_period_end <= now_ts);

    IF sub_rec.status = 'trial' THEN
        IF NOT is_exp THEN
            ent_state := 'trial_active';
            can_read := true;
            can_close := true;
            can_commit := true;
            action_msg := 'Operational (Trial).';
        ELSE
            ent_state := 'trial_expired';
            can_read := true;
            can_close := true;
            can_commit := false;
            action_msg := 'Your 14-day trial has ended. Subscribe to a plan to continue creating new commitments.';
            denial_code := 'TRIAL_EXPIRED';
            denial_msg := 'Trial has expired';
        END IF;
    ELSIF sub_rec.status = 'active' THEN
        IF NOT is_exp THEN
            IF sub_rec.cancel_at_period_end THEN
                ent_state := 'cancelled_pending_end';
                action_msg := 'Access active until billing period ends. Renewal cancelled.';
            ELSE
                ent_state := 'active';
                action_msg := 'Operational.';
            END IF;
            can_read := true;
            can_close := true;
            can_commit := true;
        ELSE
            IF sub_rec.cancel_at_period_end THEN
                ent_state := 'cancelled_effective';
                action_msg := 'Subscription cancelled and expired. Renew your plan to continue.';
            ELSE
                ent_state := 'period_expired';
                action_msg := 'Subscription period has expired. Renew your plan to continue.';
            END IF;
            can_read := true;
            can_close := true;
            can_commit := false;
            denial_code := 'PRODUCT_EXPIRED';
            denial_msg := 'Subscription period has expired';
        END IF;
    ELSIF sub_rec.status = 'halted' THEN
        ent_state := 'renewal_failed';
        can_read := true;
        can_close := true;
        can_commit := false;
        action_msg := 'Renewal payment failed. Update payment method in billing to reactivate.';
        denial_code := 'RENEWAL_FAILED';
        denial_msg := 'Renewal payment failed';
    ELSE
        ent_state := sub_rec.status;
        can_read := true;
        can_close := true;
        can_commit := false;
        action_msg := 'Subscription is ' || sub_rec.status || '. Reactivate in /platform.';
        denial_code := 'PRODUCT_INACTIVE';
        denial_msg := 'Subscription is inactive';
    END IF;

    RETURN jsonb_build_object(
        'productId', p_product_id,
        'planId', sub_rec.plan_id,
        'state', ent_state,
        'isActive', (can_commit),
        'isExpired', is_exp,
        'canReadHistory', can_read,
        'canCloseoutObligations', can_close,
        'canCreateCommitments', can_commit,
        'currentPeriodEnd', sub_rec.current_period_end,
        'trialStartedAt', sub_rec.trial_started_at,
        'cancelAtPeriodEnd', sub_rec.cancel_at_period_end,
        'graceDeadline', null,
        'nextAction', action_msg,
        'denialCode', denial_code,
        'denialReason', denial_msg
    );
END; $$;
REVOKE ALL ON FUNCTION public.check_product_entitlement(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_product_entitlement(UUID, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
