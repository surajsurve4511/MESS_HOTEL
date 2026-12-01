-- Independent recurring products, secure trials and payment event replay protection.
-- Codex, 2026-10-01. Apply only to the intended development database first.
BEGIN;

CREATE TABLE IF NOT EXISTS public.product_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id),
    product_id TEXT NOT NULL CHECK (product_id IN ('mess','restaurant','room_service')),
    plan_id TEXT NOT NULL DEFAULT 'starter' CHECK (plan_id IN ('starter','pro')),
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','authenticated','trial','active','pending','halted','cancelled','completed','paused')),
    trial_started_at TIMESTAMPTZ,
    current_period_end TIMESTAMPTZ,
    provider_subscription_id TEXT UNIQUE,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
    last_event_at TIMESTAMPTZ,
    checkout_claim UUID,
    checkout_claimed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_product_subscriptions_org ON public.product_subscriptions(org_id);
ALTER TABLE public.product_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_subscription_read ON public.product_subscriptions;
CREATE POLICY product_subscription_read ON public.product_subscriptions FOR SELECT TO authenticated
    USING (org_id IN (SELECT org_id FROM public.profiles WHERE id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.product_payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id),
    subscription_id UUID NOT NULL REFERENCES public.product_subscriptions(id),
    provider_event_id TEXT NOT NULL UNIQUE,
    provider_payment_id TEXT UNIQUE,
    event_type TEXT NOT NULL,
    amount_paise BIGINT CHECK (amount_paise >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    occurred_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_product_payment_events_org ON public.product_payment_events(org_id);
CREATE INDEX IF NOT EXISTS idx_product_payment_events_subscription ON public.product_payment_events(subscription_id);
ALTER TABLE public.product_payment_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_payment_read ON public.product_payment_events;
CREATE POLICY product_payment_read ON public.product_payment_events FOR SELECT TO authenticated
    USING (org_id IN (SELECT org_id FROM public.profiles WHERE id = auth.uid()));

CREATE OR REPLACE FUNCTION public.start_product_trial(p_org_id UUID, p_product_id TEXT, p_trial_days INTEGER)
RETURNS public.product_subscriptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE result public.product_subscriptions;
BEGIN
    IF p_product_id NOT IN ('mess','restaurant','room_service') OR p_trial_days <> 14 THEN RAISE EXCEPTION 'INVALID_TRIAL'; END IF;
    PERFORM 1 FROM organizations WHERE id = p_org_id AND approval_status = 'active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ORG_NOT_ACTIVE'; END IF;
    SELECT * INTO result FROM product_subscriptions WHERE org_id = p_org_id AND product_id = p_product_id FOR UPDATE;
    IF FOUND THEN RAISE EXCEPTION 'TRIAL_ALREADY_USED'; END IF;
    INSERT INTO product_subscriptions(org_id,product_id,status,trial_started_at,current_period_end)
      VALUES(p_org_id,p_product_id,'trial',now(),now()+make_interval(days=>p_trial_days)) RETURNING * INTO result;
    RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.start_product_trial(UUID,TEXT,INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_product_trial(UUID,TEXT,INTEGER) TO service_role;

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
REVOKE ALL ON FUNCTION public.apply_product_payment_event(TEXT,TEXT,TEXT,TEXT,TEXT,TIMESTAMPTZ,BIGINT,TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_product_payment_event(TEXT,TEXT,TEXT,TEXT,TEXT,TIMESTAMPTZ,BIGINT,TIMESTAMPTZ) TO service_role;

-- Serialize claims. Uncertain external creates require reconciliation, not a blind retry.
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
 IF result.checkout_claim IS NOT NULL THEN RAISE EXCEPTION 'CHECKOUT_RECONCILIATION_REQUIRED'; END IF;
 UPDATE product_subscriptions SET checkout_claim=p_claim,checkout_claimed_at=now(),plan_id=p_plan_id,updated_at=now()
 WHERE id=result.id RETURNING * INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.claim_product_checkout(UUID,TEXT,TEXT,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_product_checkout(UUID,TEXT,TEXT,UUID) TO service_role;

-- Preserve valid paid access during migration. No new free trial is granted to a paid legacy account.
INSERT INTO product_subscriptions(org_id,product_id,plan_id,status,current_period_end)
SELECT s.org_id,CASE WHEN o.type='restaurant' THEN 'restaurant' ELSE 'mess' END,
 CASE WHEN s.plan_name='pro' THEN 'pro' ELSE 'starter' END,'active',s.current_period_end
FROM saas_subscriptions s JOIN organizations o ON o.id=s.org_id
WHERE s.status='active' AND s.current_period_end>now()
ON CONFLICT(org_id,product_id) DO NOTHING;
COMMIT;
