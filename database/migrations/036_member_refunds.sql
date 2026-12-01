-- Fixed-contract manual refund ledger. Codex, 2026-10-16. Promoted from reviewed proposal; installation pending.
BEGIN;
CREATE TABLE public.member_refund_cases (
 id UUID PRIMARY KEY,org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
 mess_id UUID NOT NULL REFERENCES public.messes(id) ON DELETE RESTRICT,
 invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
 requested_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 amount_paise BIGINT NOT NULL CHECK(amount_paise BETWEEN 1 AND 1000000000),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX member_refund_cases_invoice_idx ON public.member_refund_cases(invoice_id);
CREATE TABLE public.member_refund_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
 case_id UUID NOT NULL REFERENCES public.member_refund_cases(id) ON DELETE RESTRICT,
 actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 request_key UUID NOT NULL,input JSONB NOT NULL,receipt JSONB NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),
 state TEXT NOT NULL CHECK(state IN ('requested','approved','rejected','withdrawn','dispatched','returned','failed_reconciled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),UNIQUE(org_id,request_key),UNIQUE(case_id,version)
);
ALTER TABLE public.member_refund_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_refund_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_refund_cases,public.member_refund_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.member_refund_cases,public.member_refund_events TO service_role;
CREATE TRIGGER retained_member_refund_case BEFORE UPDATE OR DELETE ON public.member_refund_cases
 FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();
CREATE TRIGGER retained_member_refund_event BEFORE UPDATE OR DELETE ON public.member_refund_events
 FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();

CREATE FUNCTION public.member_refund_amounts(p_invoice UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE amounts JSONB; returned NUMERIC; reserved NUMERIC; owed BIGINT;
BEGIN
 amounts:=public.member_invoice_amounts(p_invoice);
 SELECT COALESCE(sum(c.amount_paise) FILTER(WHERE e.state='returned'),0),
        COALESCE(sum(c.amount_paise) FILTER(WHERE e.state IN ('approved','dispatched')),0)
 INTO returned,reserved FROM public.member_refund_cases c
 JOIN LATERAL (SELECT state FROM public.member_refund_events WHERE case_id=c.id ORDER BY version DESC LIMIT 1) e ON true
 WHERE c.invoice_id=p_invoice;
 owed:=(amounts->>'memberCreditPaise')::BIGINT;
 IF returned+reserved>owed THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 RETURN amounts||jsonb_build_object('returnedPaise',returned::BIGINT,'reservedPaise',reserved::BIGINT,
  'memberCreditPaise',owed-returned::BIGINT,'availableRefundPaise',owed-returned::BIGINT-reserved::BIGINT);
END; $$;

CREATE FUNCTION public.member_refund_authority(p_org UUID,p_actor UUID,p_mess UUID,p_owner BOOLEAN,p_assurance JSONB,p_write BOOLEAN DEFAULT true)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; verified TIMESTAMPTZ; expiry TIMESTAMPTZ;
BEGIN
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM auth.users WHERE id=p_actor AND email IS NOT NULL AND email_confirmed_at IS NOT NULL
  AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=clock_timestamp()) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 IF account.owner_id IS DISTINCT FROM p_actor THEN
  IF p_owner OR NOT EXISTS(SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
   WHERE u.user_id=p_actor AND u.mess_id=p_mess AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true))
   AND lower(btrim(r.name)) IN ('admin','manager')) THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.messes WHERE id=p_mess AND org_id=p_org
  AND (NOT p_write OR (is_active=true AND lifecycle_state IN ('active','closing'))))
 THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess'
  AND (NOT p_write OR (status IN ('active','trial') AND current_period_end>clock_timestamp())) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 IF p_owner THEN
  IF p_assurance IS NULL OR jsonb_typeof(p_assurance) IS DISTINCT FROM 'object'
   OR p_assurance->>'actorId' IS DISTINCT FROM p_actor::TEXT
   OR NOT p_assurance ?& ARRAY['actorId','verifiedAt','expiresAt']
   OR (p_assurance-ARRAY['actorId','verifiedAt','expiresAt'])<>'{}'::JSONB
   THEN RAISE EXCEPTION 'REFUND_MFA_REQUIRED'; END IF;
  BEGIN verified:=(p_assurance->>'verifiedAt')::TIMESTAMPTZ;expiry:=(p_assurance->>'expiresAt')::TIMESTAMPTZ;
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RAISE EXCEPTION 'REFUND_MFA_REQUIRED'; END;
  IF verified IS NULL OR expiry IS NULL OR verified>clock_timestamp() OR expiry<=clock_timestamp()
   OR expiry IS DISTINCT FROM verified+interval '900 seconds' THEN RAISE EXCEPTION 'REFUND_MFA_REQUIRED'; END IF;
 END IF;
END; $$;

CREATE FUNCTION public.transition_member_refund(p_org UUID,p_actor UUID,p_input JSONB,p_assurance JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE loc_zone TEXT; site UUID; bill UUID; key UUID; refund UUID; action TEXT; reason TEXT; amount BIGINT;
 case_row public.member_refund_cases; last_event public.member_refund_events; previous public.member_refund_events;
 amounts JSONB; next_state TEXT; next_version INTEGER; event_id UUID:=gen_random_uuid();output JSONB; occurred TIMESTAMPTZ;
 returned BIGINT; reserved BIGINT; gross BIGINT;
BEGIN
 IF p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
 OR NOT p_input ?& ARRAY['key','invoiceId','refundId','action','amountPaise','reason','expectedVersion','expected','method','reference','evidence','occurredAt','recipientConfirmed','exceptionReason']
 OR (p_input-ARRAY['key','invoiceId','refundId','action','amountPaise','reason','expectedVersion','expected','method','reference','evidence','occurredAt','recipientConfirmed','exceptionReason'])<>'{}'::JSONB
 THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 BEGIN bill:=(p_input->>'invoiceId')::UUID;key:=(p_input->>'key')::UUID;refund:=(p_input->>'refundId')::UUID;
 EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END;
 action:=p_input->>'action';reason:=btrim(p_input->>'reason');
 IF bill IS NULL OR key IS NULL OR refund IS NULL OR action IS NULL OR action NOT IN ('request','approve','reject','withdraw','dispatch','return','reconcile_failure')
 OR jsonb_typeof(p_input->'amountPaise') IS DISTINCT FROM 'number' OR (p_input->>'amountPaise')::NUMERIC NOT BETWEEN 1 AND 1000000000
 OR (p_input->>'amountPaise')::NUMERIC<>trunc((p_input->>'amountPaise')::NUMERIC)
 OR jsonb_typeof(p_input->'reason') IS DISTINCT FROM 'string' OR COALESCE(length(reason),0) NOT BETWEEN 5 AND 500
 OR p_input->>'reason' IS DISTINCT FROM reason
 OR (p_input->'recipientConfirmed') NOT IN ('true'::JSONB,'false'::JSONB)
 THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 amount:=(p_input->>'amountPaise')::BIGINT;
 IF action='request' THEN
  IF p_input->'expectedVersion'<>'null'::JSONB OR p_input->'expected'<>'null'::JSONB THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 ELSE
  IF jsonb_typeof(p_input->'expectedVersion') IS DISTINCT FROM 'number' OR (p_input->>'expectedVersion')::NUMERIC NOT BETWEEN 1 AND 2147483646
   OR (p_input->>'expectedVersion')::NUMERIC<>trunc((p_input->>'expectedVersion')::NUMERIC) THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 END IF;
 IF action='approve' THEN
  IF jsonb_typeof(p_input->'expected') IS DISTINCT FROM 'object' OR NOT (p_input->'expected') ?& ARRAY['billedPaise','paidPaise','creditPaise','returnedPaise','reservedPaise']
   OR ((p_input->'expected')-ARRAY['billedPaise','paidPaise','creditPaise','returnedPaise','reservedPaise'])<>'{}'::JSONB
   THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 ELSIF p_input->'expected'<>'null'::JSONB THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 IF action IN ('dispatch','return','reconcile_failure') OR action='withdraw' THEN
  IF jsonb_typeof(p_input->'evidence') IS DISTINCT FROM 'string' OR length(btrim(p_input->>'evidence')) NOT BETWEEN 10 AND 500
  THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 ELSIF p_input->'evidence'<>'null'::JSONB THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 IF action IN ('dispatch','return') THEN
  IF p_input->>'method' IS NULL OR p_input->>'method' NOT IN ('cash','upi','card','bank_transfer')
   OR (p_input->'reference'<>'null'::JSONB AND (jsonb_typeof(p_input->'reference') IS DISTINCT FROM 'string' OR length(btrim(p_input->>'reference')) NOT BETWEEN 1 AND 100))
   OR (p_input->'exceptionReason'<>'null'::JSONB AND (jsonb_typeof(p_input->'exceptionReason') IS DISTINCT FROM 'string' OR length(btrim(p_input->>'exceptionReason')) NOT BETWEEN 10 AND 500))
   THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 ELSE
  IF p_input->'method'<>'null'::JSONB OR p_input->'reference'<>'null'::JSONB OR p_input->'exceptionReason'<>'null'::JSONB THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 END IF;
 IF action='return' THEN
  IF p_input->'recipientConfirmed'<>'true'::JSONB OR jsonb_typeof(p_input->'occurredAt') IS DISTINCT FROM 'string'
   OR (p_input->>'method'<>'cash' AND p_input->'reference'='null'::JSONB) THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
  BEGIN occurred:=(p_input->>'occurredAt')::TIMESTAMPTZ;
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END;
  IF occurred IS NULL OR occurred>clock_timestamp() THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 ELSE
  IF p_input->'occurredAt'<>'null'::JSONB OR p_input->'recipientConfirmed'<>'false'::JSONB THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 END IF;
 SELECT i.mess_id,COALESCE(m.timezone,'Asia/Kolkata') INTO site,loc_zone FROM public.invoices i JOIN public.messes m ON m.id=i.mess_id WHERE i.id=bill AND m.org_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 PERFORM public.member_refund_authority(p_org,p_actor,site,action<>'request',p_assurance);
 PERFORM 1 FROM public.messes WHERE id=site FOR UPDATE;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::TEXT||':refund:'||key::TEXT,0));
 PERFORM 1 FROM public.invoices WHERE id=bill AND mess_id=site FOR UPDATE;
 PERFORM public.member_refund_authority(p_org,p_actor,site,action<>'request',p_assurance);
 SELECT * INTO previous FROM public.member_refund_events WHERE org_id=p_org AND request_key=key;
 IF FOUND THEN
  IF previous.actor_id IS DISTINCT FROM p_actor OR previous.input IS DISTINCT FROM p_input THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN previous.receipt||jsonb_build_object('replayed',true);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.member_fixed_contracts c JOIN public.member_contract_cancellations x ON x.contract_id=c.id
  WHERE c.invoice_id=bill AND c.org_id=p_org AND x.effective_on<=(clock_timestamp() AT TIME ZONE loc_zone)::DATE)
 THEN RAISE EXCEPTION 'REFUND_CANCELLED_CONTRACT_REQUIRED'; END IF;
 SELECT * INTO case_row FROM public.member_refund_cases WHERE id=refund;
 IF action='request' THEN
  IF FOUND THEN RAISE EXCEPTION 'REFUND_STATE_CONFLICT'; END IF;
  INSERT INTO public.member_refund_cases(id,org_id,mess_id,invoice_id,requested_by,amount_paise,reason)
   VALUES(refund,p_org,site,bill,p_actor,amount,reason);
  next_state:='requested';next_version:=1;
 ELSE
  IF NOT FOUND OR case_row.org_id IS DISTINCT FROM p_org OR case_row.invoice_id IS DISTINCT FROM bill OR case_row.amount_paise<>amount
   THEN RAISE EXCEPTION 'REFUND_STATE_CONFLICT'; END IF;
  SELECT * INTO last_event FROM public.member_refund_events WHERE case_id=refund ORDER BY version DESC LIMIT 1;
  IF NOT FOUND OR last_event.version<>(p_input->>'expectedVersion')::INTEGER THEN RAISE EXCEPTION 'REFUND_STATE_CONFLICT'; END IF;
  next_version:=last_event.version+1;
  IF action='approve' AND last_event.state='requested' THEN
   amounts:=public.member_refund_amounts(bill);
   IF p_input->'expected' IS DISTINCT FROM jsonb_build_object('billedPaise',amounts->'billedPaise','paidPaise',amounts->'paidPaise',
     'creditPaise',amounts->'creditPaise','returnedPaise',amounts->'returnedPaise','reservedPaise',amounts->'reservedPaise')
     THEN RAISE EXCEPTION 'REFUND_BALANCE_CHANGED'; END IF;
   IF amount>(amounts->>'availableRefundPaise')::BIGINT THEN RAISE EXCEPTION 'REFUND_EXCEEDS_AVAILABLE'; END IF;
   next_state:='approved';
  ELSIF action='reject' AND last_event.state='requested' THEN next_state:='rejected';
  ELSIF action='withdraw' AND last_event.state IN ('requested','approved') THEN next_state:='withdrawn';
  ELSIF action='dispatch' AND last_event.state='approved' THEN next_state:='dispatched';
  ELSIF action='return' AND last_event.state='dispatched' THEN
   IF occurred<case_row.created_at THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
   -- Same tender is preferred; every cash/different-tender exception has a recorded owner reason.
   IF (p_input->>'method'='cash' OR EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=bill AND method IS DISTINCT FROM p_input->>'method'))
    AND p_input->'exceptionReason'='null'::JSONB THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
   next_state:='returned';
  ELSIF action='reconcile_failure' AND last_event.state='dispatched' THEN next_state:='failed_reconciled';
  ELSE RAISE EXCEPTION 'REFUND_STATE_CONFLICT'; END IF;
 END IF;
 amounts:=public.member_refund_amounts(bill);
 gross:=(amounts->>'memberCreditPaise')::BIGINT+(amounts->>'returnedPaise')::BIGINT;
 returned:=(amounts->>'returnedPaise')::BIGINT+CASE WHEN next_state='returned' THEN amount ELSE 0 END;
 reserved:=(amounts->>'reservedPaise')::BIGINT
  +CASE WHEN next_state IN ('approved','dispatched') THEN amount ELSE 0 END
  -CASE WHEN last_event.state IN ('approved','dispatched') THEN amount ELSE 0 END;
 IF returned+reserved>gross OR reserved<0 THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 amounts:=amounts||jsonb_build_object('returnedPaise',returned,'reservedPaise',reserved,
  'memberCreditPaise',gross-returned,'availableRefundPaise',gross-returned-reserved);
 output:=amounts||jsonb_build_object('key',key,'invoiceId',bill,'refundId',refund,'eventId',event_id,'actorId',p_actor,
  'action',action,'amountPaise',amount,'status',next_state,'version',next_version,'request',p_input,'replayed',false);
 INSERT INTO public.member_refund_events(id,org_id,case_id,actor_id,request_key,input,receipt,version,state)
  VALUES(event_id,p_org,refund,p_actor,key,p_input,output,next_version,next_state);
 IF public.member_refund_amounts(bill) IS DISTINCT FROM amounts THEN RAISE EXCEPTION 'BALANCE_REVIEW_REQUIRED'; END IF;
 RETURN output;
END; $$;
CREATE FUNCTION public.read_member_refunds(p_org UUID,p_actor UUID,p_invoice UUID,p_page INTEGER DEFAULT 1)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE site UUID; count_cases BIGINT; amounts JSONB; cases JSONB;
BEGIN
 IF p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000 THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 SELECT i.mess_id INTO site FROM public.invoices i JOIN public.messes m ON m.id=i.mess_id WHERE i.id=p_invoice AND m.org_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
 PERFORM public.member_refund_authority(p_org,p_actor,site,false,NULL,false);
 -- One statement snapshot covers page and whole-invoice totals; detail does not disclose destinations.
 SELECT public.member_refund_amounts(p_invoice),
  (SELECT count(*) FROM public.member_refund_cases WHERE invoice_id=p_invoice),
  (SELECT COALESCE(jsonb_agg(row.value ORDER BY row.created_at DESC,row.id DESC),'[]'::JSONB) FROM (
    SELECT c.id,c.created_at,jsonb_build_object('id',c.id,'amountPaise',c.amount_paise,'reason',c.reason,'requestedBy',c.requested_by,
     'createdAt',c.created_at,'status',e.state,'version',e.version) value
    FROM public.member_refund_cases c JOIN LATERAL (SELECT state,version FROM public.member_refund_events WHERE case_id=c.id ORDER BY version DESC LIMIT 1) e ON true
    WHERE c.invoice_id=p_invoice ORDER BY c.created_at DESC,c.id DESC LIMIT 25 OFFSET (p_page-1)*25
   ) row)
 INTO amounts,count_cases,cases;
 RETURN jsonb_build_object('invoiceId',p_invoice,'locationId',site,'amounts',amounts,'cases',cases,'page',p_page,'total',count_cases,'pageSize',25);
END; $$;
CREATE FUNCTION public.read_member_refund_balances(p_org UUID,p_actor UUID,p_invoices UUID[]) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE invoice UUID; site UUID; amounts JSONB; output JSONB:='[]'::JSONB;
BEGIN
 IF p_invoices IS NULL OR cardinality(p_invoices)>100 OR EXISTS(SELECT 1 FROM unnest(p_invoices) x WHERE x IS NULL)
 OR (SELECT count(DISTINCT x) FROM unnest(p_invoices) x)<>cardinality(p_invoices) THEN RAISE EXCEPTION 'REFUND_INPUT_INVALID'; END IF;
 FOREACH invoice IN ARRAY p_invoices LOOP
  SELECT i.mess_id INTO site FROM public.invoices i JOIN public.messes m ON m.id=i.mess_id WHERE i.id=invoice AND m.org_id=p_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_ACCESS_DENIED'; END IF;
  PERFORM public.member_refund_authority(p_org,p_actor,site,false,NULL,false);
 END LOOP;
 -- Authority checks complete first; all balances share one SQL statement snapshot.
 SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId',i,'amounts',public.member_refund_amounts(i)) ORDER BY ordinal),'[]'::JSONB)
 INTO output FROM unnest(p_invoices) WITH ORDINALITY row(i,ordinal);
 RETURN output;
END; $$;
CREATE FUNCTION public.member_invoice_refund_blocked(p_invoice UUID) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE amounts JSONB;
BEGIN
 amounts:=public.member_refund_amounts(p_invoice);
 RETURN (amounts->>'remainingPaise')::BIGINT>0 OR (amounts->>'memberCreditPaise')::BIGINT>0
  OR EXISTS(SELECT 1 FROM public.member_refund_cases c JOIN LATERAL
   (SELECT state FROM public.member_refund_events WHERE case_id=c.id ORDER BY version DESC LIMIT 1) e ON true
   WHERE c.invoice_id=p_invoice AND e.state IN ('requested','approved','dispatched'));
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM='BALANCE_REVIEW_REQUIRED' THEN RETURN true; END IF;
 RAISE;
END; $$;
REVOKE ALL ON FUNCTION public.member_refund_amounts(UUID),public.member_refund_authority(UUID,UUID,UUID,BOOLEAN,JSONB,BOOLEAN),
 public.transition_member_refund(UUID,UUID,JSONB,JSONB),public.read_member_refunds(UUID,UUID,UUID,INTEGER),public.member_invoice_refund_blocked(UUID),
 public.read_member_refund_balances(UUID,UUID,UUID[])
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.transition_member_refund(UUID,UUID,JSONB,JSONB),public.read_member_refunds(UUID,UUID,UUID,INTEGER),public.read_member_refund_balances(UUID,UUID,UUID[]) TO service_role;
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
       AND public.member_invoice_refund_blocked(i.id)),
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
