-- Staff statements and owner archive with retained histories. Codex, 2026-10-16. Requires 035/036.
BEGIN;
CREATE FUNCTION public.read_fixed_member_statement(p_org UUID,p_actor UUID,p_member UUID,p_page INTEGER DEFAULT 1) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE site UUID; result JSONB;
BEGIN
 SELECT s.mess_id INTO site FROM public.subscribers s JOIN public.messes m ON m.id=s.mess_id
 WHERE s.id=p_member AND m.org_id=p_org AND s.billing_mode='fixed_period_v1';
 IF NOT FOUND THEN RAISE EXCEPTION 'STATEMENT_NOT_FOUND'; END IF;
 PERFORM public.member_refund_authority(p_org,p_actor,site,false,NULL,false);
 IF p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000 THEN RAISE EXCEPTION 'STATEMENT_INPUT_INVALID'; END IF;
 SELECT jsonb_build_object('memberId',p_member,'locationId',site,'generatedAt',statement_timestamp(),'page',p_page,'pageSize',25,
 'total',(SELECT count(*) FROM public.member_fixed_contracts WHERE subscriber_id=p_member),
 'contracts',COALESCE(jsonb_agg(row.value ORDER BY row.starts_on,row.id),'[]'::JSONB)) INTO result FROM (
 SELECT c.id,c.starts_on,jsonb_build_object('id',c.id,'planName',c.plan_name,'startsOn',c.starts_on,'endsOn',c.ends_on,'pricePaise',c.price_paise,
 'meals',c.meals,'creditReason',c.credit_reason,'invoiceId',c.invoice_id,'amounts',public.member_refund_amounts(c.invoice_id),
 'cancellations',(SELECT COALESCE(jsonb_agg(to_jsonb(x)-'receipt'),'[]'::JSONB) FROM public.member_contract_cancellations x WHERE x.contract_id=c.id),
 'collections',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',r.id,'amountPaise',r.amount_paise,'method',r.method,'reference',r.reference,'recordedAt',r.created_at) ORDER BY r.created_at),'[]'::JSONB) FROM public.member_collection_requests r WHERE r.invoice_id=c.invoice_id),
 'creditNotes',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',n.id,'amountPaise',n.amount_paise,'reason',n.reason,'createdAt',n.created_at)),'[]'::JSONB) FROM public.member_invoice_credit_notes n WHERE n.invoice_id=c.invoice_id),
 'refunds',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',f.id,'amountPaise',f.amount_paise,'reason',f.reason,'status',e.state,'version',e.version)),'[]'::JSONB)
 FROM public.member_refund_cases f JOIN LATERAL (SELECT state,version FROM public.member_refund_events WHERE case_id=f.id ORDER BY version DESC LIMIT 1)e ON true WHERE f.invoice_id=c.invoice_id)) value
 FROM public.member_fixed_contracts c WHERE c.subscriber_id=p_member ORDER BY c.starts_on,c.id LIMIT 25 OFFSET (p_page-1)*25) row;
 RETURN result;
END; $$;
CREATE TABLE public.location_archive_receipts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),mess_id UUID NOT NULL UNIQUE REFERENCES public.messes(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),request_key UUID NOT NULL,reason TEXT NOT NULL,receipt JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),deleted_at TIMESTAMPTZ,UNIQUE(org_id,request_key));
CREATE INDEX ON public.location_archive_receipts(actor_id);
ALTER TABLE public.location_archive_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_archive_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.location_archive_receipts TO service_role;
CREATE TRIGGER immutable_archive_receipt BEFORE UPDATE OR DELETE ON public.location_archive_receipts FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
CREATE FUNCTION public.fixed_location_closeout(p_org UUID,p_actor UUID,p_mess UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE legacy JSONB; counts JSONB; loc_zone TEXT;
BEGIN
 SELECT COALESCE(timezone,'Asia/Kolkata') INTO loc_zone FROM public.messes WHERE id=p_mess AND org_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
 legacy:=public.location_closure_checklist(p_org,p_actor,p_mess);
 counts:=(legacy->'counts')||jsonb_build_object(
 'active_members',(SELECT count(*) FROM public.subscribers s WHERE s.mess_id=p_mess AND
 CASE WHEN s.billing_mode='fixed_period_v1' THEN EXISTS(SELECT 1 FROM public.member_fixed_contracts c
 WHERE c.subscriber_id=s.id AND c.ends_on>=(clock_timestamp() AT TIME ZONE loc_zone)::DATE
 AND NOT EXISTS(SELECT 1 FROM public.member_contract_cancellations x WHERE x.contract_id=c.id AND x.effective_on<=(clock_timestamp() AT TIME ZONE loc_zone)::DATE))
 ELSE COALESCE(s.status,'unknown') NOT IN ('cancelled','expired') END),
 'staff_assignments',(SELECT count(*) FROM public.user_mess_roles WHERE mess_id=p_mess AND user_id<>p_actor),
 'pending_invitations',(SELECT count(*) FROM public.staff_invitations WHERE mess_id=p_mess AND status='pending' AND expires_at>clock_timestamp()),
 'open_meal_sessions',(SELECT count(*) FROM public.mess_meal_sessions WHERE mess_id=p_mess AND closed_at IS NULL AND closes_at>clock_timestamp()));
 RETURN jsonb_build_object('locationId',p_mess,'counts',counts,'canArchive',NOT EXISTS(SELECT 1 FROM jsonb_each_text(counts) x WHERE x.value::BIGINT<>0));
END; $$;
CREATE TABLE public.location_access_closeouts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),mess_id UUID NOT NULL REFERENCES public.messes(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),request_key UUID NOT NULL,reason TEXT NOT NULL,receipt JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),deleted_at TIMESTAMPTZ,UNIQUE(org_id,request_key));
CREATE INDEX ON public.location_access_closeouts(mess_id);
CREATE INDEX ON public.location_access_closeouts(actor_id);
ALTER TABLE public.location_access_closeouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_access_closeouts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.location_access_closeouts TO service_role;
CREATE TRIGGER immutable_access_closeout BEFORE UPDATE OR DELETE ON public.location_access_closeouts FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
CREATE FUNCTION public.resolve_fixed_location_access(p_org UUID,p_actor UUID,p_mess UUID,p_key UUID,p_reason TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous public.location_access_closeouts; output JSONB; assignments JSONB; invitations JSONB;
BEGIN
 PERFORM 1 FROM public.organizations WHERE id=p_org AND owner_id=p_actor AND approval_status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 IF p_key IS NULL OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'ARCHIVE_INPUT_INVALID'; END IF;
 SELECT * INTO previous FROM public.location_access_closeouts WHERE org_id=p_org AND request_key=p_key;
 IF FOUND THEN
 IF ROW(previous.actor_id,previous.mess_id,previous.reason) IS DISTINCT FROM ROW(p_actor,p_mess,btrim(p_reason)) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
 RETURN previous.receipt||'{"replayed":true}'::JSONB; END IF;
 PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org AND lifecycle_state='closing' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_CLOSING'; END IF;
 LOCK TABLE public.user_mess_roles,public.staff_invitations IN SHARE ROW EXCLUSIVE MODE;
 SELECT COALESCE(jsonb_agg(to_jsonb(g)),'[]'::JSONB) INTO assignments FROM public.user_mess_roles g WHERE mess_id=p_mess AND user_id<>p_actor;
 SELECT COALESCE(jsonb_agg(id),'[]'::JSONB) INTO invitations FROM public.staff_invitations WHERE mess_id=p_mess AND status='pending';
 output:=jsonb_build_object('locationId',p_mess,'assignments',assignments,'revokedInvitationIds',invitations,'replayed',false);
 INSERT INTO public.location_access_closeouts(org_id,mess_id,actor_id,request_key,reason,receipt) VALUES(p_org,p_mess,p_actor,p_key,btrim(p_reason),output);
 DELETE FROM public.user_mess_roles WHERE mess_id=p_mess AND user_id<>p_actor;
 UPDATE public.staff_invitations SET status='revoked' WHERE mess_id=p_mess AND status='pending';
 RETURN output;
END; $$;
REVOKE ALL ON FUNCTION public.resolve_fixed_location_access(UUID,UUID,UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.resolve_fixed_location_access(UUID,UUID,UUID,UUID,TEXT) TO service_role;
CREATE FUNCTION public.archive_fixed_location(p_org UUID,p_actor UUID,p_mess UUID,p_key UUID,p_reason TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous public.location_archive_receipts; checklist JSONB; output JSONB; event UUID:=gen_random_uuid();
BEGIN
 PERFORM 1 FROM public.organizations WHERE id=p_org AND owner_id=p_actor AND approval_status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 IF p_key IS NULL OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'ARCHIVE_INPUT_INVALID'; END IF;
 SELECT * INTO previous FROM public.location_archive_receipts WHERE org_id=p_org AND request_key=p_key;
 IF FOUND THEN
 IF ROW(previous.actor_id,previous.mess_id,previous.reason) IS DISTINCT FROM ROW(p_actor,p_mess,btrim(p_reason)) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
 RETURN previous.receipt||'{"replayed":true}'::JSONB; END IF;
 PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org AND lifecycle_state='closing' AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_CLOSING'; END IF;
 -- Block concurrent grant/invitation changes while validating staff closeout.
 LOCK TABLE public.user_mess_roles,public.staff_invitations IN SHARE ROW EXCLUSIVE MODE;
 checklist:=public.fixed_location_closeout(p_org,p_actor,p_mess);
 IF (checklist->>'canArchive')::BOOLEAN IS DISTINCT FROM true THEN RAISE EXCEPTION 'ARCHIVE_OBLIGATIONS_REMAIN'; END IF;
 -- Expired guest capabilities are revoked too; retained stay/order history is untouched.
 UPDATE public.table_sessions SET is_active=false WHERE mess_id=p_mess AND is_active;
 UPDATE public.hotel_stays s SET guest_token_hash=replace(gen_random_uuid()::TEXT,'-','')||replace(gen_random_uuid()::TEXT,'-','')
 FROM public.hotel_rooms r WHERE r.id=s.room_id AND r.mess_id=p_mess AND s.org_id=p_org;
 output:=jsonb_build_object('locationId',p_mess,'state','archived','eventId',event,'replayed',false,'archivedAt',clock_timestamp());
 INSERT INTO public.location_archive_receipts(id,org_id,mess_id,actor_id,request_key,reason,receipt) VALUES(event,p_org,p_mess,p_actor,p_key,btrim(p_reason),output);
 UPDATE public.messes SET lifecycle_state='archived',is_active=false WHERE id=p_mess;
 RETURN output;
END; $$;
REVOKE ALL ON FUNCTION public.read_fixed_member_statement(UUID,UUID,UUID,INTEGER),public.fixed_location_closeout(UUID,UUID,UUID),public.archive_fixed_location(UUID,UUID,UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_fixed_member_statement(UUID,UUID,UUID,INTEGER),public.fixed_location_closeout(UUID,UUID,UUID),public.archive_fixed_location(UUID,UUID,UUID,UUID,TEXT) TO service_role;
CREATE OR REPLACE FUNCTION public.protect_location_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.lifecycle_state='closing' AND NEW.lifecycle_state='archived' AND NOT NEW.is_active AND NEW.org_id=OLD.org_id
 AND ROW(NEW.closing_at,NEW.closing_by,NEW.closing_event_id) IS NOT DISTINCT FROM ROW(OLD.closing_at,OLD.closing_by,OLD.closing_event_id)
 AND EXISTS(SELECT 1 FROM public.location_archive_receipts WHERE mess_id=NEW.id AND org_id=NEW.org_id) THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.lifecycle_state<>'active' OR NEW.closing_at IS NOT NULL OR NEW.closing_by IS NOT NULL OR NEW.closing_event_id IS NOT NULL THEN
   RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
  END IF;
 ELSIF ROW(NEW.is_active,NEW.org_id) IS DISTINCT FROM ROW(OLD.is_active,OLD.org_id) THEN
  RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
 ELSIF ROW(NEW.lifecycle_state,NEW.closing_at,NEW.closing_by,NEW.closing_event_id)
       IS DISTINCT FROM ROW(OLD.lifecycle_state,OLD.closing_at,OLD.closing_by,OLD.closing_event_id) THEN
  IF OLD.lifecycle_state<>'active' OR NEW.lifecycle_state<>'closing' OR NOT EXISTS(
   SELECT 1 FROM public.location_lifecycle_events e WHERE e.id=NEW.closing_event_id AND e.org_id=NEW.org_id
    AND e.mess_id=NEW.id AND e.actor_id=NEW.closing_by AND e.created_at=NEW.closing_at
    AND e.from_state=OLD.lifecycle_state AND e.to_state=NEW.lifecycle_state
  ) THEN RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED'; END IF;
 END IF;
 RETURN NEW;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
