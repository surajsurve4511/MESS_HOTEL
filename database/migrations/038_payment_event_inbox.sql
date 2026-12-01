-- Signed provider webhook inbox with leases and atomic application. Codex, 2026-10-16.
BEGIN;
CREATE TABLE public.payment_events_inbox (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),provider_event_id TEXT NOT NULL UNIQUE,raw_payload TEXT NOT NULL,
 payload_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','processed','failed','dead_letter')),
 attempts INTEGER NOT NULL DEFAULT 0,lease_token UUID,lease_until TIMESTAMPTZ,next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 processed_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),deleted_at TIMESTAMPTZ);
CREATE INDEX ON public.payment_events_inbox(next_attempt_at) WHERE status IN ('received','failed');
ALTER TABLE public.payment_events_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_events_inbox FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.receive_payment_webhook(p_event TEXT,p_raw TEXT,p_hash TEXT) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE row public.payment_events_inbox;
BEGIN
 IF p_event IS NULL OR length(p_event) NOT BETWEEN 1 AND 200 OR p_raw IS NULL OR octet_length(p_raw)>262144
 OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'WEBHOOK_INPUT_INVALID'; END IF;
 INSERT INTO public.payment_events_inbox(provider_event_id,raw_payload,payload_hash) VALUES(p_event,p_raw,p_hash) ON CONFLICT(provider_event_id) DO NOTHING;
 SELECT * INTO row FROM public.payment_events_inbox WHERE provider_event_id=p_event;
 IF row.payload_hash<>p_hash OR row.raw_payload<>p_raw THEN RAISE EXCEPTION 'WEBHOOK_ID_CONFLICT'; END IF;
 RETURN row.id;
END; $$;
CREATE FUNCTION public.claim_payment_webhooks() RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB;
BEGIN
 WITH ready AS (SELECT id FROM public.payment_events_inbox WHERE status IN ('received','failed') AND next_attempt_at<=clock_timestamp()
 AND (lease_until IS NULL OR lease_until<=clock_timestamp()) ORDER BY next_attempt_at LIMIT 10 FOR UPDATE SKIP LOCKED),
 claimed AS (UPDATE public.payment_events_inbox i SET lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '2 minutes',
 attempts=attempts+1,updated_at=clock_timestamp() FROM ready WHERE i.id=ready.id RETURNING i.*)
 SELECT COALESCE(jsonb_agg(to_jsonb(claimed)),'[]'::JSONB) INTO result FROM claimed; RETURN result;
END; $$;
CREATE FUNCTION public.fail_payment_webhook(p_id UUID,p_lease UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.payment_events_inbox SET status=CASE WHEN attempts>=10 THEN 'dead_letter' ELSE 'failed' END,lease_until=NULL,lease_token=NULL,
 next_attempt_at=clock_timestamp()+(LEAST(power(2, LEAST(attempts,12))*30*(0.75+random()*0.25),86400)*interval '1 second'),updated_at=clock_timestamp()
 WHERE id=p_id AND lease_token=p_lease AND status IN ('received','failed') AND lease_until>clock_timestamp();
END; $$;
CREATE FUNCTION public.complete_payment_webhook(p_id UUID,p_lease UUID,p_verified JSONB) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE row public.payment_events_inbox; event JSONB;
BEGIN
 SELECT * INTO row FROM public.payment_events_inbox WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p_lease IS NULL OR row.lease_token IS NULL OR row.lease_until IS NULL OR row.lease_token IS DISTINCT FROM p_lease OR row.lease_until<=clock_timestamp() OR row.status='processed' THEN RAISE EXCEPTION 'WEBHOOK_LEASE_LOST'; END IF;
 event:=row.raw_payload::JSONB;
 IF p_verified IS NOT NULL THEN
 PERFORM public.apply_product_payment_event(event#>>'{payload,subscription,entity,id}',row.provider_event_id,
 p_verified->>'paymentId',event->>'event',p_verified->>'status',(p_verified->>'periodEnd')::TIMESTAMPTZ,
 (p_verified->>'amount')::BIGINT,to_timestamp((event->>'created_at')::BIGINT));
 END IF;
 UPDATE public.payment_events_inbox SET status='processed',processed_at=clock_timestamp(),lease_until=NULL,lease_token=NULL,updated_at=clock_timestamp() WHERE id=p_id;
END; $$;
REVOKE ALL ON FUNCTION public.receive_payment_webhook(TEXT,TEXT,TEXT),public.claim_payment_webhooks(),public.fail_payment_webhook(UUID,UUID),public.complete_payment_webhook(UUID,UUID,JSONB) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.receive_payment_webhook(TEXT,TEXT,TEXT),public.claim_payment_webhooks(),public.fail_payment_webhook(UUID,UUID),public.complete_payment_webhook(UUID,UUID,JSONB) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
