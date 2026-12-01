-- Migration 034: restaurant stock movement; prepared, not installed. Codex, 2026-10-14.
-- Existing stock and transaction history are preserved. No automatic recipe deductions.
BEGIN;
CREATE TABLE public.restaurant_inventory_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 mess_id UUID NOT NULL REFERENCES public.messes(id) ON DELETE RESTRICT,
 actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 request_id UUID NOT NULL,
 ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
 type TEXT NOT NULL CHECK(type IN ('in','out','waste')),
 qty NUMERIC NOT NULL CHECK(qty>0 AND qty<=1000000 AND qty=round(qty,3)),
 result JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(mess_id,actor_id,request_id)
);
CREATE INDEX restaurant_inventory_requests_ingredient_idx ON public.restaurant_inventory_requests(ingredient_id);
CREATE INDEX restaurant_inventory_requests_actor_idx ON public.restaurant_inventory_requests(actor_id);
ALTER TABLE public.restaurant_inventory_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.restaurant_inventory_requests FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.restaurant_inventory_assert(p_mess UUID,p_actor UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE business UUID;
BEGIN
 SELECT m.org_id INTO business FROM public.messes m JOIN public.organizations o ON o.id=m.org_id
 JOIN public.profiles p ON p.id=p_actor AND p.org_id=o.id
 WHERE m.id=p_mess AND o.approval_status='active'
 AND (o.owner_id=p_actor OR EXISTS(SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
  WHERE u.user_id=p_actor AND u.mess_id=m.id AND (r.org_id=o.id OR (r.org_id IS NULL AND r.is_system))
  AND lower(trim(r.name)) IN ('admin','manager','owner')));
 IF business IS NULL THEN RAISE EXCEPTION 'INVENTORY_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.product_subscriptions s WHERE s.org_id=business AND s.product_id='restaurant'
  AND s.status IN ('active','trial') AND s.current_period_end>now()) THEN RAISE EXCEPTION 'INVENTORY_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.messes WHERE id=p_mess AND is_active=true AND lifecycle_state='active')
 THEN RAISE EXCEPTION 'INVENTORY_LOCATION_CLOSED'; END IF;
 RETURN business;
END; $$;

CREATE FUNCTION public.restaurant_inventory_apply(p_mess UUID,p_actor UUID,p_ingredient UUID,p_request UUID,p_qty NUMERIC,p_type TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE business UUID; previous RECORD; amount NUMERIC; movement UUID; output JSONB;
BEGIN
 PERFORM 1 FROM public.messes WHERE id=p_mess FOR SHARE;
 business:=public.restaurant_inventory_assert(p_mess,p_actor);
 IF p_request IS NULL OR p_ingredient IS NULL OR p_qty IS NULL OR p_type IS NULL OR p_type NOT IN ('in','out','waste')
 OR p_qty::TEXT IN ('NaN','Infinity','-Infinity') OR p_qty<=0 OR p_qty>1000000 OR p_qty<>round(p_qty,3)
 THEN RAISE EXCEPTION 'INVENTORY_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('restaurant_inventory_request:'||p_mess::TEXT||':'||p_actor::TEXT||':'||p_request::TEXT,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('restaurant_inventory:'||p_mess::TEXT||':'||p_ingredient::TEXT,0));
 business:=public.restaurant_inventory_assert(p_mess,p_actor);
 SELECT * INTO previous FROM public.restaurant_inventory_requests
 WHERE mess_id=p_mess AND actor_id=p_actor AND request_id=p_request;
 IF FOUND THEN
  IF previous.ingredient_id IS DISTINCT FROM p_ingredient OR previous.type IS DISTINCT FROM p_type OR previous.qty IS DISTINCT FROM p_qty
  THEN RAISE EXCEPTION 'INVENTORY_REQUEST_CONFLICT'; END IF;
  RETURN previous.result||jsonb_build_object('deduplicated',true);
 END IF;
 PERFORM 1 FROM public.ingredients WHERE id=p_ingredient AND org_id=business FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_INGREDIENT_MISMATCH'; END IF;
 SELECT current_stock INTO amount FROM public.mess_inventory WHERE mess_id=p_mess AND ingredient_id=p_ingredient FOR UPDATE;
 IF NOT FOUND THEN amount:=0;
 ELSIF amount IS NULL OR amount::TEXT IN ('NaN','Infinity','-Infinity') OR amount<0 THEN RAISE EXCEPTION 'INVENTORY_INVALID'; END IF;
 business:=public.restaurant_inventory_assert(p_mess,p_actor);
 IF p_type<>'in' AND amount<p_qty THEN RAISE EXCEPTION 'INVENTORY_INSUFFICIENT'; END IF;
 amount:=amount+CASE WHEN p_type='in' THEN p_qty ELSE -p_qty END;
 INSERT INTO public.mess_inventory(mess_id,ingredient_id,current_stock,last_updated) VALUES(p_mess,p_ingredient,amount,now())
 ON CONFLICT(mess_id,ingredient_id) DO UPDATE SET current_stock=EXCLUDED.current_stock,last_updated=EXCLUDED.last_updated;
 INSERT INTO public.inventory_txns(source,location_id,ingredient_id,type,qty,done_by,reference_id)
 VALUES('mess',p_mess,p_ingredient,p_type,p_qty,p_actor,p_request) RETURNING id INTO movement;
 output:=jsonb_build_object('request_id',p_request,'transaction_id',movement,'current_stock',amount,'deduplicated',false);
 INSERT INTO public.restaurant_inventory_requests(mess_id,actor_id,request_id,ingredient_id,type,qty,result)
 VALUES(p_mess,p_actor,p_request,p_ingredient,p_type,p_qty,output);
 RETURN output;
END; $$;
REVOKE ALL ON FUNCTION public.restaurant_inventory_assert(UUID,UUID),public.restaurant_inventory_apply(UUID,UUID,UUID,UUID,NUMERIC,TEXT)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.restaurant_inventory_apply(UUID,UUID,UUID,UUID,NUMERIC,TEXT) TO service_role;
DO $check_access$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_class WHERE oid='public.restaurant_inventory_requests'::regclass AND NOT relrowsecurity)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid='public.restaurant_inventory_requests'::regclass)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_publication_tables WHERE schemaname='public' AND tablename='restaurant_inventory_requests')
 OR pg_catalog.has_table_privilege('anon','public.restaurant_inventory_requests','SELECT,INSERT,UPDATE,DELETE')
 OR pg_catalog.has_table_privilege('authenticated','public.restaurant_inventory_requests','SELECT,INSERT,UPDATE,DELETE')
 OR pg_catalog.has_table_privilege('service_role','public.restaurant_inventory_requests','SELECT,INSERT,UPDATE,DELETE')
 OR pg_catalog.has_function_privilege('anon','public.restaurant_inventory_apply(uuid,uuid,uuid,uuid,numeric,text)','EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated','public.restaurant_inventory_apply(uuid,uuid,uuid,uuid,numeric,text)','EXECUTE')
 OR NOT pg_catalog.has_function_privilege('service_role','public.restaurant_inventory_apply(uuid,uuid,uuid,uuid,numeric,text)','EXECUTE')
 THEN RAISE EXCEPTION 'INVENTORY_ACCESS_REVIEW_REQUIRED'; END IF;
END;
$check_access$;
COMMIT;
