-- StayServe transactional room-service vertical. Codex, 2026-10-01.
-- Staff-recorded settlements are NOT a bank payment gateway or accommodation PMS.
BEGIN;
CREATE TABLE public.hotel_rooms (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id), room_number TEXT NOT NULL CHECK(length(room_number) BETWEEN 1 AND 20),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ,
 UNIQUE(mess_id,room_number)
);
CREATE TABLE public.hotel_stays (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID NOT NULL REFERENCES public.organizations(id),
 room_id UUID NOT NULL REFERENCES public.hotel_rooms(id), guest_name TEXT NOT NULL CHECK(length(guest_name) BETWEEN 1 AND 100),
 guest_token_hash TEXT NOT NULL UNIQUE CHECK(length(guest_token_hash)=64), status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','checked_out')),
 checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, checked_out_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX idx_hotel_stays_active_room ON public.hotel_stays(room_id) WHERE status='active';
CREATE TABLE public.service_menu_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 price_paise INTEGER NOT NULL CHECK(price_paise BETWEEN 1 AND 10000000), available_servings INTEGER NOT NULL CHECK(available_servings BETWEEN 0 AND 100000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
CREATE TABLE public.service_orders (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID NOT NULL REFERENCES public.organizations(id),
 stay_id UUID NOT NULL REFERENCES public.hotel_stays(id), mess_id UUID NOT NULL REFERENCES public.messes(id),
 idempotency_key UUID NOT NULL, request_items JSONB NOT NULL, total_paise BIGINT NOT NULL CHECK(total_paise>0),
 status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','accepted','preparing','out_for_delivery','delivered','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(stay_id,idempotency_key)
);
CREATE TABLE public.service_order_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID NOT NULL REFERENCES public.service_orders(id),
 menu_item_id UUID NOT NULL REFERENCES public.service_menu_items(id), name TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 20), unit_price_paise INTEGER NOT NULL CHECK(unit_price_paise>0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.service_order_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID NOT NULL REFERENCES public.service_orders(id),
 actor_id UUID REFERENCES public.profiles(id), status TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.stay_folio_payments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), org_id UUID NOT NULL REFERENCES public.organizations(id), stay_id UUID NOT NULL REFERENCES public.hotel_stays(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id), idempotency_key UUID NOT NULL, amount_paise BIGINT NOT NULL CHECK(amount_paise>0),
 method TEXT NOT NULL CHECK(method IN ('cash','upi','card')), reference TEXT CHECK(length(reference)<=100),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(stay_id,idempotency_key)
);
CREATE INDEX idx_hotel_rooms_org ON public.hotel_rooms(org_id);
CREATE INDEX idx_hotel_rooms_mess ON public.hotel_rooms(mess_id);
CREATE INDEX idx_hotel_stays_org ON public.hotel_stays(org_id);
CREATE INDEX idx_service_menu_items_org ON public.service_menu_items(org_id);
CREATE INDEX idx_service_menu_items_mess ON public.service_menu_items(mess_id);
CREATE INDEX idx_service_orders_org ON public.service_orders(org_id);
CREATE INDEX idx_service_orders_stay ON public.service_orders(stay_id);
CREATE INDEX idx_service_orders_mess ON public.service_orders(mess_id);
CREATE INDEX idx_service_order_items_order ON public.service_order_items(order_id);
CREATE INDEX idx_service_order_items_menu ON public.service_order_items(menu_item_id);
CREATE INDEX idx_service_order_events_order ON public.service_order_events(order_id);
CREATE INDEX idx_service_order_events_actor ON public.service_order_events(actor_id);
CREATE INDEX idx_stay_folio_payments_org ON public.stay_folio_payments(org_id);
CREATE INDEX idx_stay_folio_payments_stay ON public.stay_folio_payments(stay_id);
CREATE INDEX idx_stay_folio_payments_actor ON public.stay_folio_payments(actor_id);
ALTER TABLE public.hotel_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotel_stays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stay_folio_payments ENABLE ROW LEVEL SECURITY;
-- No direct client policy: guests and staff access these sensitive records through authorized APIs only.

CREATE FUNCTION public.stayserve_add_room(p_org UUID,p_mess UUID,p_number TEXT,p_limit INTEGER)
RETURNS public.hotel_rooms LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result hotel_rooms;
BEGIN
 PERFORM 1 FROM organizations WHERE id=p_org FOR UPDATE;
 PERFORM 1 FROM messes WHERE id=p_mess AND org_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_NOT_FOUND'; END IF;
 IF p_limit NOT IN (30,100) OR (SELECT count(*) FROM hotel_rooms WHERE org_id=p_org AND deleted_at IS NULL)>=p_limit THEN RAISE EXCEPTION 'ROOM_LIMIT'; END IF;
 INSERT INTO hotel_rooms(org_id,mess_id,room_number) VALUES(p_org,p_mess,p_number) RETURNING * INTO result;
 RETURN result;
END; $$;

CREATE FUNCTION public.stayserve_check_in(p_org UUID,p_room UUID,p_name TEXT,p_hash TEXT,p_expiry TIMESTAMPTZ)
RETURNS public.hotel_stays LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result public.hotel_stays;
BEGIN
 PERFORM 1 FROM hotel_rooms r JOIN messes m ON m.id=r.mess_id WHERE r.id=p_room AND r.org_id=p_org AND m.org_id=p_org AND r.deleted_at IS NULL FOR UPDATE OF r;
 IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_NOT_FOUND'; END IF;
 IF p_expiry<=now() OR p_expiry>now()+interval '30 days' THEN RAISE EXCEPTION 'INVALID_EXPIRY'; END IF;
 INSERT INTO hotel_stays(org_id,room_id,guest_name,guest_token_hash,expires_at) VALUES(p_org,p_room,p_name,p_hash,p_expiry) RETURNING * INTO result;
 RETURN result;
END; $$;

CREATE FUNCTION public.stayserve_place_order(p_hash TEXT,p_key UUID,p_items JSONB)
RETURNS public.service_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE stay hotel_stays; room hotel_rooms; result service_orders; item JSONB; menu service_menu_items; qty INTEGER; amount BIGINT:=0;
BEGIN
 SELECT * INTO stay FROM hotel_stays WHERE guest_token_hash=p_hash FOR UPDATE;
 IF NOT FOUND OR stay.status<>'active' OR stay.expires_at<=now() THEN RAISE EXCEPTION 'STAY_INACTIVE'; END IF;
 SELECT * INTO room FROM hotel_rooms WHERE id=stay.room_id AND org_id=stay.org_id;
 PERFORM 1 FROM product_subscriptions WHERE org_id=stay.org_id AND product_id='room_service' AND status IN ('trial','active') AND current_period_end>now();
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 PERFORM 1 FROM organizations WHERE id=stay.org_id AND approval_status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_INACTIVE'; END IF;
 SELECT * INTO result FROM service_orders WHERE stay_id=stay.id AND idempotency_key=p_key;
 IF FOUND THEN
   IF result.request_items<>p_items THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
   RETURN result;
 END IF;
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(p_items))<>(SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_items) x) THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 -- Consistent lock order prevents two different stays' carts from deadlocking on menu stock.
 FOR item IN SELECT x FROM jsonb_array_elements(p_items) x ORDER BY x->>'id' LOOP
   qty:=(item->>'quantity')::INTEGER;
   IF qty NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
   SELECT * INTO menu FROM service_menu_items WHERE id=(item->>'id')::UUID AND org_id=stay.org_id AND mess_id=room.mess_id AND deleted_at IS NULL FOR UPDATE;
   IF NOT FOUND OR menu.available_servings<qty THEN RAISE EXCEPTION 'ITEM_UNAVAILABLE'; END IF;
   amount:=amount+menu.price_paise::BIGINT*qty;
 END LOOP;
 INSERT INTO service_orders(org_id,stay_id,mess_id,idempotency_key,request_items,total_paise) VALUES(stay.org_id,stay.id,room.mess_id,p_key,p_items,amount) RETURNING * INTO result;
 FOR item IN SELECT x FROM jsonb_array_elements(p_items) x LOOP
   qty:=(item->>'quantity')::INTEGER;
   SELECT * INTO menu FROM service_menu_items WHERE id=(item->>'id')::UUID;
   INSERT INTO service_order_items(order_id,menu_item_id,name,quantity,unit_price_paise) VALUES(result.id,menu.id,menu.name,qty,menu.price_paise);
   UPDATE service_menu_items SET available_servings=available_servings-qty,updated_at=now() WHERE id=menu.id;
 END LOOP;
 INSERT INTO service_order_events(order_id,status) VALUES(result.id,'submitted');
 RETURN result;
END; $$;

CREATE FUNCTION public.stayserve_transition(p_org UUID,p_actor UUID,p_order UUID,p_status TEXT)
RETURNS public.service_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result service_orders; item service_order_items;
BEGIN
 -- Same stay->order lock sequence as settlement/checkout, so guest debt cannot change mid-checkout.
 PERFORM 1 FROM hotel_stays WHERE id=(SELECT stay_id FROM service_orders WHERE id=p_order AND org_id=p_org) FOR UPDATE;
 SELECT * INTO result FROM service_orders WHERE id=p_order AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 IF result.status=p_status THEN RETURN result; END IF;
 IF NOT ((result.status='submitted' AND p_status IN ('accepted','cancelled')) OR (result.status='accepted' AND p_status IN ('preparing','cancelled')) OR (result.status='preparing' AND p_status='out_for_delivery') OR (result.status='out_for_delivery' AND p_status='delivered')) THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF;
 IF p_status='cancelled' THEN
  FOR item IN SELECT * FROM service_order_items WHERE order_id=result.id ORDER BY menu_item_id LOOP
   UPDATE service_menu_items SET available_servings=available_servings+item.quantity,updated_at=now() WHERE id=item.menu_item_id;
  END LOOP;
 END IF;
 UPDATE service_orders SET status=p_status,updated_at=now() WHERE id=result.id RETURNING * INTO result;
 INSERT INTO service_order_events(order_id,actor_id,status) VALUES(result.id,p_actor,p_status);
 RETURN result;
END; $$;

CREATE FUNCTION public.stayserve_settle(p_org UUID,p_actor UUID,p_stay UUID,p_key UUID,p_amount BIGINT,p_method TEXT,p_reference TEXT)
RETURNS public.stay_folio_payments LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result stay_folio_payments; due BIGINT;
BEGIN
 PERFORM 1 FROM hotel_stays WHERE id=p_stay AND org_id=p_org AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'STAY_INACTIVE'; END IF;
 SELECT * INTO result FROM stay_folio_payments WHERE stay_id=p_stay AND idempotency_key=p_key;
 IF FOUND THEN
  IF result.amount_paise<>p_amount OR result.method<>p_method OR result.reference IS DISTINCT FROM p_reference THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN result;
 END IF;
 IF EXISTS(SELECT 1 FROM service_orders WHERE stay_id=p_stay AND status NOT IN ('delivered','cancelled')) THEN RAISE EXCEPTION 'ORDERS_PENDING'; END IF;
 SELECT COALESCE(sum(total_paise),0)-(SELECT COALESCE(sum(amount_paise),0) FROM stay_folio_payments WHERE stay_id=p_stay) INTO due FROM service_orders WHERE stay_id=p_stay AND status<>'cancelled';
 IF p_amount<>due OR p_amount<=0 THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;
 IF p_method IN ('upi','card') AND COALESCE(length(trim(p_reference)),0)=0 THEN RAISE EXCEPTION 'REFERENCE_REQUIRED'; END IF;
 INSERT INTO stay_folio_payments(org_id,stay_id,actor_id,idempotency_key,amount_paise,method,reference) VALUES(p_org,p_stay,p_actor,p_key,p_amount,p_method,p_reference) RETURNING * INTO result;
 RETURN result;
END; $$;

CREATE FUNCTION public.stayserve_balances(p_org UUID)
RETURNS TABLE(stay_id UUID,due_paise BIGINT,pending_orders BIGINT) LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT s.id,
 (SELECT COALESCE(sum(o.total_paise),0)::BIGINT FROM service_orders o WHERE o.stay_id=s.id AND o.status<>'cancelled')-
 (SELECT COALESCE(sum(p.amount_paise),0)::BIGINT FROM stay_folio_payments p WHERE p.stay_id=s.id),
 (SELECT count(*) FROM service_orders o WHERE o.stay_id=s.id AND o.status NOT IN ('delivered','cancelled'))
 FROM hotel_stays s WHERE s.org_id=p_org AND s.status='active';
$$;
REVOKE ALL ON FUNCTION public.stayserve_balances(UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stayserve_balances(UUID) TO service_role;

CREATE FUNCTION public.stayserve_check_out(p_org UUID,p_stay UUID)
RETURNS public.hotel_stays LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result hotel_stays; due BIGINT;
BEGIN
 SELECT * INTO result FROM hotel_stays WHERE id=p_stay AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'STAY_NOT_FOUND'; END IF;
 IF result.status='checked_out' THEN RETURN result; END IF;
 IF EXISTS(SELECT 1 FROM service_orders WHERE stay_id=p_stay AND status NOT IN ('delivered','cancelled')) THEN RAISE EXCEPTION 'ORDERS_PENDING'; END IF;
 SELECT COALESCE(sum(total_paise),0)-(SELECT COALESCE(sum(amount_paise),0) FROM stay_folio_payments WHERE stay_id=p_stay) INTO due FROM service_orders WHERE stay_id=p_stay AND status<>'cancelled';
 IF due<>0 THEN RAISE EXCEPTION 'FOLIO_UNSETTLED'; END IF;
 UPDATE hotel_stays SET status='checked_out',checked_out_at=now(),updated_at=now() WHERE id=p_stay RETURNING * INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.stayserve_check_in(UUID,UUID,TEXT,TEXT,TIMESTAMPTZ),public.stayserve_place_order(TEXT,UUID,JSONB),public.stayserve_transition(UUID,UUID,UUID,TEXT),public.stayserve_settle(UUID,UUID,UUID,UUID,BIGINT,TEXT,TEXT),public.stayserve_check_out(UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stayserve_check_in(UUID,UUID,TEXT,TEXT,TIMESTAMPTZ),public.stayserve_place_order(TEXT,UUID,JSONB),public.stayserve_transition(UUID,UUID,UUID,TEXT),public.stayserve_settle(UUID,UUID,UUID,UUID,BIGINT,TEXT,TEXT),public.stayserve_check_out(UUID,UUID) TO service_role;
REVOKE ALL ON FUNCTION public.stayserve_add_room(UUID,UUID,TEXT,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stayserve_add_room(UUID,UUID,TEXT,INTEGER) TO service_role;
COMMIT;
