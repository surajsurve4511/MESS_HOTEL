-- Fixed-pilot windows, as-of cutoff roster and atomic consumption. Codex, 2026-10-16.
BEGIN;
-- Future history timestamps reflect the write after acquiring the location lock.
ALTER TABLE public.member_collection_requests ALTER COLUMN created_at SET DEFAULT clock_timestamp();
ALTER TABLE public.member_fixed_contracts ALTER COLUMN created_at SET DEFAULT clock_timestamp();
ALTER TABLE public.member_contract_cancellations ALTER COLUMN created_at SET DEFAULT clock_timestamp();
ALTER TABLE public.member_invoice_credit_notes ALTER COLUMN created_at SET DEFAULT clock_timestamp();
CREATE TABLE public.mess_meal_sessions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id),service_date DATE NOT NULL,
 meal_type TEXT NOT NULL CHECK(meal_type IN ('breakfast','lunch','snacks','dinner')),
 opens_at TIMESTAMPTZ NOT NULL,cutoff_at TIMESTAMPTZ NOT NULL,closes_at TIMESTAMPTZ NOT NULL,
 late_capacity INTEGER NOT NULL DEFAULT 0 CHECK(late_capacity BETWEEN 0 AND 100000),closed_at TIMESTAMPTZ,preparation_members JSONB,frozen_at TIMESTAMPTZ,actor_id UUID NOT NULL REFERENCES public.profiles(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),deleted_at TIMESTAMPTZ,
 UNIQUE(mess_id,service_date,meal_type),CHECK(opens_at<closes_at AND cutoff_at<=closes_at),CHECK((preparation_members IS NULL)=(frozen_at IS NULL)));
CREATE TABLE public.member_meal_redemptions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id),session_id UUID NOT NULL REFERENCES public.mess_meal_sessions(id),
 subscriber_id UUID NOT NULL REFERENCES public.subscribers(id),contract_id UUID NOT NULL REFERENCES public.member_fixed_contracts(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),request_key UUID NOT NULL,late BOOLEAN NOT NULL,receipt JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),deleted_at TIMESTAMPTZ,
 UNIQUE(session_id,subscriber_id),UNIQUE(org_id,request_key));
DO $$ DECLARE t TEXT; c TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['mess_meal_sessions','member_meal_redemptions'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 EXECUTE format('GRANT SELECT ON public.%I TO service_role',t);
 FOREACH c IN ARRAY ARRAY['org_id','mess_id','actor_id'] LOOP
 EXECUTE format('CREATE INDEX ON public.%I(%I)',t,c); END LOOP; END LOOP;
END; $$;
CREATE INDEX ON public.member_meal_redemptions(subscriber_id);
CREATE INDEX ON public.member_meal_redemptions(contract_id);
CREATE TRIGGER immutable_meal_redemption BEFORE UPDATE OR DELETE ON public.member_meal_redemptions FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
CREATE FUNCTION public.fixed_meal_authority(p_org UUID,p_actor UUID,p_mess UUID,p_manage BOOLEAN DEFAULT false,p_read BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 -- Team grant changes and archive take the organization lock exclusively.
 PERFORM 1 FROM public.organizations WHERE id=p_org AND approval_status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MEAL_ACCESS_DENIED'; END IF;
 IF p_read THEN
  PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org FOR SHARE;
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
-- Staff skip decisions affect kitchen quantity, never purchased fees or validity.
CREATE TABLE public.fixed_meal_participation_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 session_id UUID NOT NULL REFERENCES public.mess_meal_sessions(id),subscriber_id UUID NOT NULL REFERENCES public.subscribers(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),request_key UUID NOT NULL,participating BOOLEAN NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),deleted_at TIMESTAMPTZ,
 UNIQUE(org_id,request_key));
CREATE INDEX ON public.fixed_meal_participation_events(session_id,subscriber_id,created_at);
CREATE INDEX ON public.fixed_meal_participation_events(subscriber_id);
CREATE INDEX ON public.fixed_meal_participation_events(actor_id);
ALTER TABLE public.fixed_meal_participation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fixed_meal_participation_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.fixed_meal_participation_events TO service_role;
CREATE TRIGGER immutable_participation BEFORE UPDATE OR DELETE ON public.fixed_meal_participation_events FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
CREATE FUNCTION public.fixed_meal_roster(p_session UUID,p_at TIMESTAMPTZ) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT COALESCE(jsonb_agg(c.subscriber_id ORDER BY c.subscriber_id),'[]'::JSONB)
 FROM public.mess_meal_sessions s JOIN public.member_fixed_contracts c ON c.mess_id=s.mess_id
 WHERE s.id=p_session AND s.service_date BETWEEN c.starts_on AND c.ends_on AND c.created_at<=p_at AND c.meals ? s.meal_type
 AND COALESCE((SELECT e.participating FROM public.fixed_meal_participation_events e WHERE e.session_id=s.id
 AND e.subscriber_id=c.subscriber_id AND e.created_at<=p_at ORDER BY e.created_at DESC,e.id DESC LIMIT 1),true)
 AND NOT EXISTS(SELECT 1 FROM public.member_contract_cancellations x WHERE x.contract_id=c.id AND x.effective_on<=s.service_date AND x.created_at<=p_at)
 AND (c.credit_approved_by IS NOT NULL OR
 COALESCE((SELECT sum(r.amount_paise) FROM public.member_collection_requests r WHERE r.invoice_id=c.invoice_id AND r.created_at<=p_at),0)
 +COALESCE((SELECT sum(n.amount_paise) FROM public.member_invoice_credit_notes n WHERE n.invoice_id=c.invoice_id AND n.created_at<=p_at),0)>=c.price_paise);
$$;
CREATE FUNCTION public.freeze_fixed_meal_session(p_session UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.mess_meal_sessions SET preparation_members=public.fixed_meal_roster(id,cutoff_at),frozen_at=cutoff_at,updated_at=clock_timestamp()
 WHERE id=p_session AND frozen_at IS NULL AND cutoff_at<=clock_timestamp();
END; $$;
CREATE FUNCTION public.configure_fixed_meal_session(p_org UUID,p_actor UUID,p_mess UUID,p_date DATE,p_meal TEXT,p_open TIMESTAMPTZ,p_cutoff TIMESTAMPTZ,p_close TIMESTAMPTZ,p_late_capacity INTEGER DEFAULT 0)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.mess_meal_sessions; zone TEXT;
BEGIN
 PERFORM public.fixed_meal_authority(p_org,p_actor,p_mess,true);
 SELECT * INTO s FROM public.mess_meal_sessions WHERE mess_id=p_mess AND service_date=p_date AND meal_type=p_meal;
 IF FOUND THEN
 IF ROW(s.opens_at,s.cutoff_at,s.closes_at,s.late_capacity) IS DISTINCT FROM ROW(p_open,p_cutoff,p_close,p_late_capacity) THEN RAISE EXCEPTION 'SESSION_TERMS_CONFLICT'; END IF;
 PERFORM public.freeze_fixed_meal_session(s.id); RETURN (SELECT to_jsonb(t) FROM public.mess_meal_sessions t WHERE id=s.id); END IF;
 SELECT timezone INTO zone FROM public.messes WHERE id=p_mess;
 IF p_late_capacity IS NULL OR p_late_capacity NOT BETWEEN 0 AND 100000 OR p_date IS NULL OR p_meal IS NULL OR p_meal NOT IN ('breakfast','lunch','snacks','dinner') OR p_open IS NULL OR p_cutoff IS NULL OR p_close IS NULL
 OR p_open>=p_close OR p_cutoff>p_close OR p_cutoff<clock_timestamp() OR (p_open AT TIME ZONE zone)::DATE<>p_date
 OR (p_close AT TIME ZONE zone)::DATE<>p_date THEN RAISE EXCEPTION 'SESSION_INPUT_INVALID'; END IF;
 INSERT INTO public.mess_meal_sessions(org_id,mess_id,service_date,meal_type,opens_at,cutoff_at,closes_at,actor_id,late_capacity)
 VALUES(p_org,p_mess,p_date,p_meal,p_open,p_cutoff,p_close,p_actor,p_late_capacity) RETURNING * INTO s; RETURN to_jsonb(s);
END; $$;
CREATE FUNCTION public.read_fixed_meal_sessions(p_org UUID,p_actor UUID,p_mess UUID,p_date DATE) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.fixed_meal_authority(p_org,p_actor,p_mess,false,true);
 PERFORM public.freeze_fixed_meal_session(id) FROM public.mess_meal_sessions WHERE mess_id=p_mess AND service_date=p_date;
 RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(s)||jsonb_build_object('preparationQuantity',CASE WHEN frozen_at IS NULL THEN NULL ELSE jsonb_array_length(preparation_members) END,
 'redeemedCount',(SELECT count(*) FROM public.member_meal_redemptions r WHERE r.session_id=s.id),
 'lateCount',(SELECT count(*) FROM public.member_meal_redemptions r WHERE r.session_id=s.id AND r.late),
 'participation',(SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.created_at),'[]'::JSONB) FROM public.fixed_meal_participation_events e WHERE e.session_id=s.id)) ORDER BY opens_at),'[]'::JSONB)
 FROM public.mess_meal_sessions s WHERE mess_id=p_mess AND service_date=p_date);
END; $$;
CREATE FUNCTION public.close_fixed_meal_session(p_org UUID,p_actor UUID,p_mess UUID,p_session UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.mess_meal_sessions;
BEGIN
 PERFORM public.fixed_meal_authority(p_org,p_actor,p_mess,true);
 SELECT * INTO s FROM public.mess_meal_sessions WHERE id=p_session AND mess_id=p_mess FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND'; END IF;
 IF clock_timestamp()<s.cutoff_at THEN RAISE EXCEPTION 'SESSION_CUTOFF_PENDING'; END IF;
 PERFORM public.freeze_fixed_meal_session(s.id);
 UPDATE public.mess_meal_sessions SET closed_at=COALESCE(closed_at,clock_timestamp()) WHERE id=s.id RETURNING * INTO s; RETURN to_jsonb(s);
END; $$;
CREATE FUNCTION public.redeem_fixed_member_meal(p_org UUID,p_actor UUID,p_mess UUID,p_subscriber UUID,p_session UUID,p_key UUID,p_late_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.mess_meal_sessions; previous public.member_meal_redemptions; c public.member_fixed_contracts;
 result JSONB; redemption UUID:=gen_random_uuid(); is_late BOOLEAN;
BEGIN
 PERFORM public.fixed_meal_authority(p_org,p_actor,p_mess);
 IF p_key IS NULL OR p_subscriber IS NULL THEN RAISE EXCEPTION 'SESSION_INPUT_INVALID'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':meal:'||p_key::TEXT,0));
 SELECT * INTO previous FROM public.member_meal_redemptions WHERE org_id=p_org AND request_key=p_key;
 IF FOUND THEN
 IF ROW(previous.actor_id,previous.mess_id,previous.subscriber_id,previous.session_id,previous.receipt->>'lateReason') IS DISTINCT FROM ROW(p_actor,p_mess,p_subscriber,p_session,p_late_reason) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
 RETURN previous.receipt||'{"replayed":true}'::JSONB; END IF;
 SELECT * INTO s FROM public.mess_meal_sessions WHERE id=p_session AND mess_id=p_mess AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND'; END IF;
 SELECT * INTO previous FROM public.member_meal_redemptions WHERE session_id=p_session AND subscriber_id=p_subscriber;
 IF FOUND THEN RETURN previous.receipt||'{"replayed":true,"alreadyRedeemed":true}'::JSONB; END IF;
 IF s.closed_at IS NOT NULL OR clock_timestamp()<s.opens_at OR clock_timestamp()>=s.closes_at THEN RAISE EXCEPTION 'SESSION_WINDOW_CLOSED'; END IF;
 SELECT * INTO c FROM public.member_fixed_contracts WHERE mess_id=p_mess AND subscriber_id=p_subscriber AND s.service_date BETWEEN starts_on AND ends_on AND meals ? s.meal_type;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.invoices WHERE id=c.invoice_id AND (status='paid' OR c.credit_approved_by IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.member_contract_cancellations WHERE contract_id=c.id AND effective_on<=s.service_date)
 THEN RAISE EXCEPTION 'FIXED_ENTITLEMENT_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.subscriber_attendance WHERE mess_id=p_mess AND subscriber_id=p_subscriber AND date=s.service_date AND meal_type=s.meal_type)
 THEN RAISE EXCEPTION 'EXISTING_ATTENDANCE_REVIEW_REQUIRED'; END IF;
 PERFORM public.freeze_fixed_meal_session(s.id); is_late:=clock_timestamp()>=s.cutoff_at;
 SELECT * INTO s FROM public.mess_meal_sessions WHERE id=p_session;
 IF NOT public.fixed_meal_roster(s.id,clock_timestamp()) ? p_subscriber::TEXT OR
 (is_late AND NOT s.preparation_members ? p_subscriber::TEXT) THEN
 IF NOT is_late THEN RAISE EXCEPTION 'MEMBER_SKIPPED_SESSION'; END IF;
 IF p_late_reason IS NULL OR length(btrim(p_late_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'LATE_ADMISSION_REASON_REQUIRED'; END IF;
 IF (SELECT count(*) FROM public.member_meal_redemptions r WHERE r.session_id=s.id AND NOT s.preparation_members ? r.subscriber_id::TEXT)>=s.late_capacity
 THEN RAISE EXCEPTION 'LATE_CAPACITY_EXHAUSTED'; END IF;
 END IF;
 result:=jsonb_build_object('id',redemption,'sessionId',s.id,'subscriberId',p_subscriber,'key',p_key,'late',is_late,'lateReason',p_late_reason,'replayed',false,'alreadyRedeemed',false,'redeemedAt',clock_timestamp());
 INSERT INTO public.member_meal_redemptions(id,org_id,mess_id,session_id,subscriber_id,contract_id,actor_id,request_key,late,receipt)
 VALUES(redemption,p_org,p_mess,s.id,p_subscriber,c.id,p_actor,p_key,is_late,result);
 INSERT INTO public.subscriber_attendance(mess_id,subscriber_id,date,meal_type,status,marked_by,marked_at)
 VALUES(p_mess,p_subscriber,s.service_date,s.meal_type,'present',p_actor,clock_timestamp()); RETURN result;
END; $$;
CREATE FUNCTION public.guard_fixed_redemption_attendance() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.subscribers WHERE id=NEW.subscriber_id AND billing_mode='fixed_period_v1') THEN
 IF TG_OP='UPDATE' OR NEW.status<>'present' OR EXISTS(SELECT 1 FROM public.subscriber_attendance WHERE mess_id=NEW.mess_id AND subscriber_id=NEW.subscriber_id AND date=NEW.date AND meal_type=NEW.meal_type) OR NOT EXISTS(SELECT 1 FROM public.member_meal_redemptions r JOIN public.mess_meal_sessions s ON s.id=r.session_id
 WHERE r.subscriber_id=NEW.subscriber_id AND r.mess_id=NEW.mess_id AND s.service_date=NEW.date AND s.meal_type=NEW.meal_type AND r.actor_id=NEW.marked_by)
 THEN RAISE EXCEPTION 'FIXED_REDEMPTION_REQUIRED'; END IF; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER fixed_redemption_required BEFORE INSERT OR UPDATE ON public.subscriber_attendance FOR EACH ROW EXECUTE FUNCTION public.guard_fixed_redemption_attendance();
CREATE FUNCTION public.set_fixed_meal_participation(p_org UUID,p_actor UUID,p_mess UUID,p_session UUID,p_subscriber UUID,p_key UUID,p_participating BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.mess_meal_sessions; e public.fixed_meal_participation_events;
BEGIN
 PERFORM public.fixed_meal_authority(p_org,p_actor,p_mess);
 IF p_key IS NULL OR p_participating IS NULL THEN RAISE EXCEPTION 'SESSION_INPUT_INVALID'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':part:'||p_key::TEXT,0));
 SELECT * INTO s FROM public.mess_meal_sessions WHERE id=p_session AND mess_id=p_mess;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND'; END IF;
 SELECT * INTO e FROM public.fixed_meal_participation_events WHERE org_id=p_org AND request_key=p_key;
 IF FOUND THEN
 IF ROW(e.actor_id,e.session_id,e.subscriber_id,e.participating) IS DISTINCT FROM ROW(p_actor,p_session,p_subscriber,p_participating) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
 RETURN to_jsonb(e); END IF;
 IF clock_timestamp()>=s.cutoff_at OR s.closed_at IS NOT NULL THEN RAISE EXCEPTION 'SESSION_CUTOFF_PASSED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.member_fixed_contracts c JOIN public.invoices i ON i.id=c.invoice_id
 WHERE c.subscriber_id=p_subscriber AND c.mess_id=p_mess AND s.service_date BETWEEN c.starts_on AND c.ends_on AND c.meals ? s.meal_type
 AND (c.credit_approved_by IS NOT NULL OR i.status='paid') AND NOT EXISTS(SELECT 1 FROM public.member_contract_cancellations x WHERE x.contract_id=c.id AND x.effective_on<=s.service_date))
 THEN RAISE EXCEPTION 'FIXED_ENTITLEMENT_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.member_meal_redemptions WHERE session_id=p_session AND subscriber_id=p_subscriber) THEN RAISE EXCEPTION 'MEAL_ALREADY_REDEEMED'; END IF;
 INSERT INTO public.fixed_meal_participation_events(org_id,session_id,subscriber_id,actor_id,request_key,participating)
 VALUES(p_org,p_session,p_subscriber,p_actor,p_key,p_participating) RETURNING * INTO e; RETURN to_jsonb(e);
END; $$;
REVOKE ALL ON FUNCTION public.set_fixed_meal_participation(UUID,UUID,UUID,UUID,UUID,UUID,BOOLEAN) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_fixed_meal_participation(UUID,UUID,UUID,UUID,UUID,UUID,BOOLEAN) TO service_role;
-- Replay-safe bounded cutoff sweep. Writers and the sweep share location locks.
CREATE FUNCTION public.freeze_due_fixed_meal_sessions() RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE session RECORD; total INTEGER:=0;
BEGIN
 FOR session IN SELECT id,mess_id FROM public.mess_meal_sessions WHERE frozen_at IS NULL AND cutoff_at<=clock_timestamp() ORDER BY mess_id,id LIMIT 100 LOOP
 PERFORM 1 FROM public.messes WHERE id=session.mess_id FOR UPDATE;
 PERFORM public.freeze_fixed_meal_session(session.id); total:=total+1;
 END LOOP; RETURN total;
END; $$;
REVOKE ALL ON FUNCTION public.freeze_due_fixed_meal_sessions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.freeze_due_fixed_meal_sessions() TO service_role;
REVOKE ALL ON FUNCTION public.fixed_meal_authority(UUID,UUID,UUID,BOOLEAN,BOOLEAN),public.fixed_meal_roster(UUID,TIMESTAMPTZ),public.freeze_fixed_meal_session(UUID),public.guard_fixed_redemption_attendance(),
 public.configure_fixed_meal_session(UUID,UUID,UUID,DATE,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,TIMESTAMPTZ,INTEGER),public.read_fixed_meal_sessions(UUID,UUID,UUID,DATE),public.close_fixed_meal_session(UUID,UUID,UUID,UUID),public.redeem_fixed_member_meal(UUID,UUID,UUID,UUID,UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.configure_fixed_meal_session(UUID,UUID,UUID,DATE,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,TIMESTAMPTZ,INTEGER),public.read_fixed_meal_sessions(UUID,UUID,UUID,DATE),public.close_fixed_meal_session(UUID,UUID,UUID,UUID),public.redeem_fixed_member_meal(UUID,UUID,UUID,UUID,UUID,UUID,TEXT) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
