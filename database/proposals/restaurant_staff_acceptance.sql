-- Atomic staff acceptance correction, based on installed 032. Codex, 2026-10-12.
-- Unnumbered proposal: rehearse against the target catalogue before an approved rollout.
-- No existing orders are repaired, repriced or backfilled by this proposal.
BEGIN;

-- Durable staff-only receipts share the order's retention. Cancellation tombstones
-- also remain indefinitely so an old in-flight create can never resurrect a draft.
-- This is a separate namespace from guest/QR idempotency keys, with no backfill.
CREATE TABLE IF NOT EXISTS public.restaurant_staff_order_requests (
 id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 mess_id UUID NOT NULL,
 actor_id UUID NOT NULL,
 request_id UUID NOT NULL,
 state TEXT NOT NULL CHECK (state IN ('accepted','canceled')),
 request JSONB,
 result JSONB,
 order_id UUID UNIQUE REFERENCES public.restaurant_orders(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY (mess_id,actor_id,request_id),
 CHECK ((state='canceled' AND request IS NULL AND result IS NULL AND order_id IS NULL)
  OR (state='accepted' AND request IS NOT NULL AND result IS NOT NULL AND order_id IS NOT NULL
   AND jsonb_typeof(request)='object' AND jsonb_typeof(result)='object'
   AND result @> jsonb_build_object('order_id',order_id,'request_id',request_id,'deduplicated',false)))
);
COMMENT ON TABLE public.restaurant_staff_order_requests IS
 'Immutable staff acceptance receipts and cancellation tombstones; retain indefinitely, never publish via Realtime. Request payloads follow order data access and retention.';
ALTER TABLE public.restaurant_staff_order_requests ENABLE ROW LEVEL SECURITY;
-- No policies or publication membership. Only the function owner writes receipts;
-- service_role has RPC execution only, despite its usual RLS bypass privileges.
REVOKE ALL ON TABLE public.restaurant_staff_order_requests FROM PUBLIC,anon,authenticated,service_role;

-- Confirm a persisted pending snapshot without consulting current catalogue prices.
-- The order lock serializes confirmation, additions, rejection and settlement.
CREATE OR REPLACE FUNCTION public.restaurant_confirm_order(p_order UUID,p_mess UUID,p_actor UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ord RECORD; seating RECORD; ticket INTEGER; lines JSONB; amount NUMERIC;
BEGIN
 PERFORM public.restaurant_assert_action(p_mess,p_actor,'orders:manage');
 SELECT * INTO ord FROM public.restaurant_orders WHERE id=p_order AND mess_id=p_mess FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 -- A queued confirmation must not reuse authority from before its order lock,
 -- including the completed-dispatch retry path below.
 PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
 IF ord.status='confirmed' AND ord.payment_status='unpaid' THEN
  -- A historical half-write is an integrity conflict, never a successful retry.
  SELECT min(k.kot_number) INTO ticket FROM public.kitchen_order_tickets k
   WHERE k.order_id=p_order AND k.mess_id=p_mess AND k.status IN ('new','acknowledged','preparing','ready');
  IF ticket IS NULL OR NOT EXISTS(SELECT 1 FROM public.restaurant_order_items WHERE order_id=p_order AND status<>'cancelled')
   OR EXISTS(SELECT 1 FROM public.restaurant_order_items i WHERE i.order_id=p_order AND i.status IS DISTINCT FROM 'cancelled'
    AND (i.status IS NULL OR i.status='pending' OR i.sent_to_kitchen_at IS NULL OR NOT EXISTS(
      SELECT 1 FROM public.kitchen_order_tickets k WHERE k.order_id=p_order AND k.mess_id=p_mess
       AND k.kot_number=i.kot_number AND k.status IN ('new','acknowledged','preparing','ready'))))
  THEN RAISE EXCEPTION 'ORDER_DISPATCH_INCOMPLETE'; END IF;
  RETURN jsonb_build_object('order_id',ord.id,'order_number',ord.order_number,'kot_number',ticket,'deduplicated',true);
 END IF;
 IF ord.status IS DISTINCT FROM 'pending' OR ord.payment_status IS DISTINCT FROM 'unpaid'
 THEN RAISE EXCEPTION 'ORDER_CONFIRM_CLOSED'; END IF;
 IF ord.table_id IS NOT NULL THEN
  SELECT * INTO seating FROM public.restaurant_tables WHERE id=ord.table_id AND mess_id=p_mess FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TABLE_MISMATCH'; END IF;
  IF seating.status IS NULL OR seating.status NOT IN ('available','occupied','reserved') THEN RAISE EXCEPTION 'TABLE_UNAVAILABLE'; END IF;
 END IF;
 PERFORM 1 FROM public.restaurant_order_items WHERE order_id=p_order FOR UPDATE;
 -- Seating and item locks can also wait while the actor's authority is revoked.
 -- Recheck before allocating a ticket or committing any dispatch changes.
 PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
 IF EXISTS(SELECT 1 FROM public.kitchen_order_tickets WHERE order_id=p_order)
  OR NOT EXISTS(SELECT 1 FROM public.restaurant_order_items WHERE order_id=p_order)
  OR EXISTS(SELECT 1 FROM public.restaurant_order_items WHERE order_id=p_order AND
   (status IS DISTINCT FROM 'pending' OR kot_number IS NOT NULL OR quantity IS NULL OR quantity NOT BETWEEN 1 AND 99
    OR unit_price IS NULL OR unit_price<0 OR unit_price::TEXT IN ('NaN','Infinity','-Infinity')
    OR subtotal IS NULL OR subtotal IS DISTINCT FROM unit_price*quantity))
 THEN RAISE EXCEPTION 'ORDER_DISPATCH_INCOMPLETE'; END IF;
 SELECT sum(i.subtotal),jsonb_agg(jsonb_build_object('dishId',i.dish_id,'dishName',COALESCE(d.name,'Unknown'),
  'variant',i.variant_name,'quantity',i.quantity,'modifiers',i.modifiers,'notes',i.cooking_notes) ORDER BY i.id)
  INTO amount,lines FROM public.restaurant_order_items i LEFT JOIN public.dishes d ON d.id=i.dish_id WHERE i.order_id=p_order;
 IF ord.subtotal IS DISTINCT FROM amount THEN RAISE EXCEPTION 'ORDER_DISPATCH_INCOMPLETE'; END IF;
 ticket:=nextval('public.restaurant_kot_seq');
 INSERT INTO public.kitchen_order_tickets(mess_id,order_id,kot_number,station,status,items)
  VALUES(p_mess,p_order,ticket,'main','new',lines);
 UPDATE public.restaurant_order_items SET status='sent_to_kitchen',sent_to_kitchen_at=now(),kot_number=ticket WHERE order_id=p_order;
 UPDATE public.restaurant_orders SET status='confirmed' WHERE id=p_order;
 -- Multiple pending QR orders may share a seating: preserve the latest order pointer.
 UPDATE public.restaurant_tables SET status='occupied',current_order_id=p_order
  WHERE id=ord.table_id AND mess_id=p_mess AND (current_order_id IS NULL OR current_order_id=p_order);
 INSERT INTO public.order_status_log(order_id,from_status,to_status,changed_by,change_source,metadata)
  VALUES(p_order,'pending','confirmed',p_actor,'staff',jsonb_build_object('kot_number',ticket));
 RETURN jsonb_build_object('order_id',ord.id,'order_number',ord.order_number,'kot_number',ticket,'deduplicated',false);
END; $$;

-- Price, accept and dispatch a staff order, committing its retry receipt atomically.
-- Only requestId is removed for payload equality: ordering of JSON object keys is
-- immaterial, but changed item ordering, values or omitted fields are conflicts.
CREATE OR REPLACE FUNCTION public.restaurant_create_staff_order(p_mess UUID,p_actor UUID,p_request JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind TEXT; tid UUID; seating RECORD; lines JSONB; amount NUMERIC; tax NUMERIC; oid UUID; number TEXT; sequence TEXT; covers INTEGER;
 request_key UUID; payload JSONB; receipt public.restaurant_staff_order_requests%ROWTYPE; original RECORD; result JSONB;
BEGIN
 PERFORM public.restaurant_assert_action(p_mess,p_actor,'orders:manage');
 IF jsonb_typeof(p_request) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 IF jsonb_typeof(p_request->'requestId') IS DISTINCT FROM 'string'
  OR (p_request->>'requestId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'INVALID_REQUEST_ID'; END IF;
 request_key:=(p_request->>'requestId')::UUID;
 payload:=p_request-'requestId';
 -- Acquire the single scoped request lock before order/table locks. The matching
 -- cancellation RPC uses this exact namespace. Hash collisions only serialize.
 PERFORM pg_advisory_xact_lock(hashtextextended('restaurant_staff_order_request:'||p_mess::TEXT||':'||p_actor::TEXT||':'||request_key::TEXT,0));
 PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
 SELECT r.* INTO receipt FROM public.restaurant_staff_order_requests r
  WHERE r.mess_id=p_mess AND r.actor_id=p_actor AND r.request_id=request_key;
 IF FOUND THEN
  IF receipt.state='canceled' THEN RAISE EXCEPTION 'STAFF_ORDER_REQUEST_CANCELED'; END IF;
  IF receipt.request IS DISTINCT FROM payload THEN RAISE EXCEPTION 'STAFF_ORDER_REQUEST_CONFLICT'; END IF;
  SELECT o.id,o.mess_id,o.created_by INTO original FROM public.restaurant_orders o WHERE o.id=receipt.order_id FOR SHARE;
  IF NOT FOUND OR original.mess_id IS DISTINCT FROM p_mess OR original.created_by IS DISTINCT FROM p_actor
   OR receipt.result->>'order_id' IS DISTINCT FROM receipt.order_id::TEXT
   OR receipt.result->>'request_id' IS DISTINCT FROM request_key::TEXT
  THEN RAISE EXCEPTION 'STAFF_ORDER_REQUEST_REVIEW_REQUIRED'; END IF;
  -- The order lock can also wait; do not return a receipt using stale authority.
  PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
  -- Preserve the original acceptance after settlement, voiding or catalogue edits.
  RETURN receipt.result||jsonb_build_object('deduplicated',true);
 END IF;
 kind:=p_request->>'orderType';
 IF kind IS NULL OR kind NOT IN ('dine_in','takeaway','delivery') THEN RAISE EXCEPTION 'INVALID_ORDER_TYPE'; END IF;
 IF p_request ? 'covers' AND (jsonb_typeof(p_request->'covers') IS DISTINCT FROM 'number'
  OR (p_request->>'covers') !~ '^[0-9]{1,3}$') THEN RAISE EXCEPTION 'INVALID_COVERS'; END IF;
 covers:=COALESCE((p_request->>'covers')::INTEGER,1);
 IF covers NOT BETWEEN 1 AND 999 THEN RAISE EXCEPTION 'INVALID_COVERS'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_request) field WHERE field.key IN ('customerName','customerPhone','specialInstructions')
  AND jsonb_typeof(field.value) NOT IN ('string','null')) THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 IF length(p_request->>'customerName')>200 OR length(p_request->>'customerPhone')>50 OR length(p_request->>'specialInstructions')>2000
 THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 tid:=NULLIF(p_request->>'tableId','')::UUID;
 IF (kind='dine_in' AND tid IS NULL) OR (kind<>'dine_in' AND tid IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_ORDER_TABLE'; END IF;
 IF tid IS NOT NULL THEN
  SELECT * INTO seating FROM public.restaurant_tables WHERE id=tid AND mess_id=p_mess FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TABLE_MISMATCH'; END IF;
  -- Reject a revocation during seating contention before pricing or numbering.
  PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
  IF seating.status IS NULL OR seating.status NOT IN ('available','occupied','reserved') THEN RAISE EXCEPTION 'TABLE_UNAVAILABLE'; END IF;
  IF seating.current_order_id IS NOT NULL THEN RAISE EXCEPTION 'TABLE_HAS_ORDER'; END IF;
 END IF;
 lines:=public.restaurant_price_items(p_mess,p_request->'items');
 SELECT sum((line->>'subtotal')::NUMERIC) INTO amount FROM jsonb_array_elements(lines) line;
 -- Preserve the existing implementation's 5% calculation; no tax-policy change.
 tax:=round(amount*0.05,2);
 sequence:=nextval('public.restaurant_order_seq')::TEXT;
 number:='ORD-'||to_char(now(),'MMDD')||'-'||lpad(sequence,GREATEST(4,length(sequence)),'0');
 INSERT INTO public.restaurant_orders(mess_id,order_number,order_type,table_id,waiter_id,customer_name,customer_phone,covers,
  special_instructions,subtotal,tax_amount,total_amount,status,payment_status,created_by,created_at)
  VALUES(p_mess,number,kind,tid,p_actor,p_request->>'customerName',p_request->>'customerPhone',covers,
   p_request->>'specialInstructions',amount,tax,amount+tax,'pending','unpaid',p_actor,now()) RETURNING id INTO oid;
 INSERT INTO public.restaurant_order_items(order_id,dish_id,variant_name,quantity,unit_price,subtotal,modifiers,cooking_notes,status)
  SELECT oid,(line->>'dish_id')::UUID,line->>'variant_name',(line->>'quantity')::INTEGER,
   (line->>'unit_price')::NUMERIC,(line->>'subtotal')::NUMERIC,line->'modifiers',line->>'cooking_notes','pending'
  FROM jsonb_array_elements(lines) line;
 result:=public.restaurant_confirm_order(oid,p_mess,p_actor)||jsonb_build_object('request_id',request_key);
 INSERT INTO public.restaurant_staff_order_requests(mess_id,actor_id,request_id,state,request,result,order_id)
  VALUES(p_mess,p_actor,request_key,'accepted',payload,result,oid);
 RETURN result;
END; $$;

-- Cancel an unaccepted request before editing it. If acceptance won the same lock,
-- return that receipt instead. Never delete or rewrite an existing acceptance.
CREATE OR REPLACE FUNCTION public.restaurant_cancel_staff_order_request(p_mess UUID,p_actor UUID,p_request UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE receipt public.restaurant_staff_order_requests%ROWTYPE; original RECORD;
BEGIN
 PERFORM public.restaurant_assert_action(p_mess,p_actor,'orders:manage');
 IF p_request IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST_ID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('restaurant_staff_order_request:'||p_mess::TEXT||':'||p_actor::TEXT||':'||p_request::TEXT,0));
 PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
 SELECT r.* INTO receipt FROM public.restaurant_staff_order_requests r
  WHERE r.mess_id=p_mess AND r.actor_id=p_actor AND r.request_id=p_request;
 IF FOUND AND receipt.state='accepted' THEN
  SELECT o.id,o.mess_id,o.created_by INTO original FROM public.restaurant_orders o WHERE o.id=receipt.order_id FOR SHARE;
  IF NOT FOUND OR original.mess_id IS DISTINCT FROM p_mess OR original.created_by IS DISTINCT FROM p_actor
   OR receipt.result->>'order_id' IS DISTINCT FROM receipt.order_id::TEXT
   OR receipt.result->>'request_id' IS DISTINCT FROM p_request::TEXT
  THEN RAISE EXCEPTION 'STAFF_ORDER_REQUEST_REVIEW_REQUIRED'; END IF;
  PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,'orders:manage');
  RETURN receipt.result||jsonb_build_object('deduplicated',true,'canceled',false);
 END IF;
 IF NOT FOUND THEN
  INSERT INTO public.restaurant_staff_order_requests(mess_id,actor_id,request_id,state)
   VALUES(p_mess,p_actor,p_request,'canceled');
 END IF;
 RETURN jsonb_build_object('request_id',p_request,'canceled',true);
END; $$;

REVOKE ALL ON FUNCTION public.restaurant_confirm_order(UUID,UUID,UUID),public.restaurant_create_staff_order(UUID,UUID,JSONB),public.restaurant_cancel_staff_order_request(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_confirm_order(UUID,UUID,UUID),public.restaurant_create_staff_order(UUID,UUID,JSONB),public.restaurant_cancel_staff_order_request(UUID,UUID,UUID) TO service_role;
COMMIT;
