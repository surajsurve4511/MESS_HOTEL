-- Atomic staff acceptance/retry receipts, legacy invoicing, and untruncated order numbers.
-- Codex, 2026-10-13. Forward migration; run only through the guarded numbered installer.
-- Source proposals were rehearsed together; no business functions or backfills execute here.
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



-- Verified service identity and persisted scope are required even for an existing bill.
-- Returns {invoiceId,created}; ambiguous retained history requires review, never repair here.
CREATE OR REPLACE FUNCTION public.generate_legacy_member_invoice(p_org UUID,p_actor UUID,p_mess UUID,p_subscriber UUID,p_month DATE)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account public.organizations; site public.messes; member public.subscribers;
 plan public.subscription_plans; subscription public.product_subscriptions; existing UUID; invoice UUID;
 monthly NUMERIC; per_meal NUMERIC; credit NUMERIC; due NUMERIC;
 present BIGINT; absent BIGINT; invalid_attendance BOOLEAN; month_end DATE;
BEGIN
 IF p_org IS NULL OR p_actor IS NULL OR p_mess IS NULL OR p_subscriber IS NULL OR p_month IS NULL
  OR NOT isfinite(p_month) OR p_month<DATE '0001-01-01' OR p_month>DATE '9999-12-01'
  OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'LEGACY_MONTH_INVALID'; END IF;
 month_end:=(p_month+INTERVAL '1 month')::DATE;
 SELECT * INTO account FROM public.organizations WHERE id=p_org FOR SHARE;
 IF NOT FOUND OR account.approval_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_actor AND org_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 -- Closing and billing take the location lock in the same order as collections/contracts.
 SELECT * INTO site FROM public.messes WHERE id=p_mess AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 IF account.owner_id IS DISTINCT FROM p_actor AND NOT EXISTS(
  SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
  WHERE u.user_id=p_actor AND u.mess_id=site.id AND lower(r.name) IN ('admin','manager')
   AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true)))
  THEN RAISE EXCEPTION 'LEGACY_BILLING_ACCESS_DENIED'; END IF;
 IF site.is_active IS DISTINCT FROM true OR site.lifecycle_state IS NULL OR site.lifecycle_state NOT IN ('active','closing')
  THEN RAISE EXCEPTION 'LOCATION_INACTIVE'; END IF;
 SELECT * INTO subscription FROM public.product_subscriptions WHERE org_id=p_org AND product_id='mess' FOR SHARE;
 IF NOT FOUND OR subscription.status IS NULL OR subscription.status NOT IN ('active','trial')
  OR subscription.current_period_end IS NULL OR subscription.current_period_end<=now()
  THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 SELECT * INTO member FROM public.subscribers WHERE id=p_subscriber AND mess_id=site.id FOR UPDATE;
 IF NOT FOUND OR member.billing_mode IS DISTINCT FROM 'legacy' OR member.status IS DISTINCT FROM 'active'
  THEN RAISE EXCEPTION 'LEGACY_MEMBER_REQUIRED'; END IF;

 -- A noncanonical historical interval may overlap this month. Refuse the whole history
 -- instead of inventing a boundary, silently skipping duplicates, or changing old amounts.
 IF EXISTS(SELECT 1 FROM public.invoices i WHERE i.subscriber_id=p_subscriber AND (
    i.mess_id IS DISTINCT FROM site.id OR i.month IS NULL OR NOT isfinite(i.month)
    OR i.month<DATE '0001-01-01' OR i.month>DATE '9999-12-01' OR extract(day FROM i.month)<>1
    OR i.status IS NULL OR i.status NOT IN ('generated','sent','partial','paid','overdue')
    OR i.amount_due IS NULL OR i.credits IS NULL OR i.amount_due::TEXT IN ('NaN','Infinity','-Infinity')
    OR i.credits::TEXT IN ('NaN','Infinity','-Infinity') OR i.amount_due*100 NOT BETWEEN 0 AND 9007199254740991
    OR i.credits*100 NOT BETWEEN 0 AND 9007199254740991 OR i.amount_due*100<>trunc(i.amount_due*100)
    OR i.credits*100<>trunc(i.credits*100) OR i.total_slots IS NULL OR i.present_count IS NULL OR i.absent_count IS NULL
    OR i.total_slots<0 OR i.present_count<0 OR i.absent_count<0 OR i.total_slots::BIGINT<>i.present_count::BIGINT+i.absent_count::BIGINT))
   OR EXISTS(SELECT 1 FROM public.invoices WHERE subscriber_id=p_subscriber GROUP BY month HAVING count(*)>1)
   OR EXISTS(SELECT 1 FROM public.member_fixed_contracts WHERE subscriber_id=p_subscriber)
  THEN RAISE EXCEPTION 'LEGACY_INVOICE_REVIEW_REQUIRED'; END IF;
 SELECT id INTO existing FROM public.invoices WHERE subscriber_id=p_subscriber AND month=p_month;
 IF FOUND THEN RETURN jsonb_build_object('invoiceId',existing,'created',false); END IF;

 SELECT * INTO plan FROM public.subscription_plans WHERE id=member.plan_id AND mess_id=site.id FOR SHARE;
 IF NOT FOUND OR (plan.price_monthly IS NULL AND plan.price_per_meal IS NULL)
  THEN RAISE EXCEPTION 'LEGACY_PLAN_REVIEW_REQUIRED'; END IF;
 monthly:=COALESCE(plan.price_monthly,0)*100; per_meal:=COALESCE(plan.price_per_meal,0)*100;
 IF monthly::TEXT IN ('NaN','Infinity','-Infinity') OR per_meal::TEXT IN ('NaN','Infinity','-Infinity')
  OR monthly NOT BETWEEN 0 AND 9007199254740991 OR per_meal NOT BETWEEN 0 AND 9007199254740991
  OR monthly<>trunc(monthly) OR per_meal<>trunc(per_meal) THEN RAISE EXCEPTION 'LEGACY_PLAN_REVIEW_REQUIRED'; END IF;

 -- One database snapshot includes every attendance row, independent of REST row limits.
 -- Historical credit rows remain ignored by the existing present/absent billing policy.
 SELECT count(*) FILTER(WHERE a.status='present'),count(*) FILTER(WHERE a.status='absent'),
  COALESCE(bool_or(a.mess_id IS DISTINCT FROM site.id OR a.date IS NULL OR a.status IS NULL
    OR a.status NOT IN ('present','absent','credit') OR a.meal_type IS NULL
    OR a.meal_type NOT IN ('breakfast','lunch','snacks','dinner') OR a.duplicates>1),false)
 INTO present,absent,invalid_attendance FROM (
  SELECT x.*,count(*) OVER(PARTITION BY x.date,x.meal_type) AS duplicates FROM public.subscriber_attendance x
  WHERE x.subscriber_id=p_subscriber AND (x.date IS NULL OR (x.date>=p_month AND x.date<month_end))) a;
 IF invalid_attendance OR present+absent>2147483647 THEN RAISE EXCEPTION 'LEGACY_ATTENDANCE_REVIEW_REQUIRED'; END IF;
 credit:=CASE WHEN monthly>0 AND plan.absence_credit IS TRUE THEN absent*per_meal ELSE 0 END;
 due:=CASE WHEN monthly>0 THEN greatest(monthly-credit,0) ELSE present*per_meal END;
 IF credit NOT BETWEEN 0 AND 9007199254740991 OR due NOT BETWEEN 0 AND 9007199254740991
  THEN RAISE EXCEPTION 'LEGACY_AMOUNT_REVIEW_REQUIRED'; END IF;
 INSERT INTO public.invoices(subscriber_id,mess_id,month,total_slots,present_count,absent_count,credits,amount_due,status)
 VALUES(p_subscriber,site.id,p_month,present+absent,present,absent,credit/100,due/100,'generated') RETURNING id INTO invoice;
 RETURN jsonb_build_object('invoiceId',invoice,'created',true);
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE EXCEPTION 'LEGACY_AMOUNT_REVIEW_REQUIRED';
END; $$;
REVOKE ALL ON FUNCTION public.generate_legacy_member_invoice(UUID,UUID,UUID,UUID,DATE) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.generate_legacy_member_invoice(UUID,UUID,UUID,UUID,DATE) TO service_role;
NOTIFY pgrst,'reload schema';


DO $sequence_width_preflight$
BEGIN
 IF to_regprocedure('public.create_qr_order(uuid,uuid,jsonb,text,text,text)') IS NULL
  OR to_regprocedure('public.create_session_qr_order(uuid,jsonb,text,text,text,boolean)') IS NULL
  OR to_regprocedure('public.restaurant_price_items(uuid,jsonb)') IS NULL
 THEN RAISE EXCEPTION 'RESTAURANT_INTEGRITY_BASELINE_REQUIRED'; END IF;
END;
$sequence_width_preflight$;

CREATE OR REPLACE FUNCTION public.create_qr_order(
    p_mess_id UUID,
    p_table_id UUID,
    p_items JSONB,
    p_customer_name TEXT DEFAULT 'QR Customer',
    p_customer_phone TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog
AS $body$
DECLARE
    v_lines JSONB;
    v_order_id UUID;
    v_order_number TEXT;
    v_subtotal NUMERIC := 0;
    v_tax_amount NUMERIC;
    v_total_amount NUMERIC;
    v_item JSONB;
    v_item_price NUMERIC;
    v_item_subtotal NUMERIC;
    v_item_quantity INTEGER;
    v_date_str TEXT;
    v_seq_val BIGINT;
    v_existing_id UUID;
    v_existing_order_num TEXT;
    v_existing_status TEXT;
    v_table_status VARCHAR;
    v_table_mess_id UUID;
    v_dish_name VARCHAR;
    v_dish_price NUMERIC;
BEGIN
    -- STEP 0: Idempotency check
    IF p_idempotency_key IS NOT NULL THEN
        v_existing_id := (
            SELECT id FROM public.restaurant_orders
            WHERE idempotency_key = p_idempotency_key LIMIT 1
        );

        IF v_existing_id IS NOT NULL THEN
            v_existing_order_num := (
                SELECT order_number FROM public.restaurant_orders
                WHERE id = v_existing_id
            );
            v_existing_status := (
                SELECT status FROM public.restaurant_orders
                WHERE id = v_existing_id
            );

            RETURN jsonb_build_object(
                'order_id', v_existing_id,
                'order_number', v_existing_order_num,
                'status', v_existing_status,
                'deduplicated', true
            );
        END IF;
    END IF;

    -- STEP 1: Validate table
    v_table_status := (
        SELECT status FROM public.restaurant_tables WHERE id = p_table_id
    );
    v_table_mess_id := (
        SELECT mess_id FROM public.restaurant_tables WHERE id = p_table_id
    );

    IF v_table_status IS NULL THEN
        RAISE EXCEPTION 'TABLE_NOT_FOUND: Table does not exist'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_table_mess_id != p_mess_id THEN
        RAISE EXCEPTION 'TABLE_MISMATCH: Table does not belong to this restaurant'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_table_status IN ('blocked', 'dirty') THEN
        RAISE EXCEPTION 'TABLE_UNAVAILABLE: Table is currently unavailable'
            USING ERRCODE = 'P0001';
    END IF;

    -- Price and snapshot exactly the allowed selections at this location.
    v_lines := public.restaurant_price_items(p_mess_id,p_items);
    SELECT sum((line->>'subtotal')::NUMERIC) INTO v_subtotal FROM jsonb_array_elements(v_lines) line;

    -- STEP 3: Totals
    v_tax_amount := ROUND(v_subtotal * 0.05, 2);
    v_total_amount := v_subtotal + v_tax_amount;

    -- STEP 4: Order number (atomic sequence)
    v_date_str := to_char(now(), 'MMDD');
    v_seq_val := nextval('public.restaurant_order_seq');
    v_order_number := 'ORD-' || v_date_str || '-' || lpad(v_seq_val::TEXT, GREATEST(4, length(v_seq_val::TEXT)), '0');

    -- STEP 5: Insert order as PENDING (no KOT yet)
    -- KOT is created only when staff confirms the order
    INSERT INTO public.restaurant_orders (
        mess_id, order_number, order_type, table_id,
        customer_name, customer_phone,
        subtotal, tax_amount, total_amount,
        status, payment_status,
        idempotency_key, created_by, created_at
    ) VALUES (
        p_mess_id, v_order_number, 'dine_in', p_table_id,
        COALESCE(p_customer_name, 'QR Customer'), p_customer_phone,
        v_subtotal, v_tax_amount, v_total_amount,
        'pending', 'unpaid',
        p_idempotency_key, NULL, now()
    )
    RETURNING id INTO v_order_id;

    -- STEP 6: Insert order items as PENDING (not sent to kitchen)
    -- No kot_number, no sent_to_kitchen_at — those are set on confirmation
    INSERT INTO public.restaurant_order_items (
        order_id, dish_id, variant_name,
        quantity, unit_price, subtotal,
        modifiers, cooking_notes,
        status
    )
    SELECT
        v_order_id,
        (elem->>'dish_id')::UUID,
        elem->>'variant_name',
        (elem->>'quantity')::INTEGER,
        (elem->>'unit_price')::NUMERIC,
        (elem->>'subtotal')::NUMERIC,
        elem->'modifiers',
        elem->>'cooking_notes',
        'pending'
    FROM jsonb_array_elements(v_lines) AS elem;


    -- STEP 7: Update table status (mark as occupied even for pending)
    UPDATE public.restaurant_tables
    SET status = 'occupied',
        current_order_id = v_order_id
    WHERE id = p_table_id
      AND status IN ('available', 'occupied', 'reserved');

    -- NO KOT CREATED HERE — deferred to staff confirmation

    -- Return result
    RETURN jsonb_build_object(
        'order_id', v_order_id,
        'order_number', v_order_number,
        'status', 'pending',
        'subtotal', v_subtotal,
        'tax_amount', v_tax_amount,
        'total_amount', v_total_amount,
        'deduplicated', false
    );
END;
$body$;

REVOKE ALL ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT) TO service_role;


COMMIT;
