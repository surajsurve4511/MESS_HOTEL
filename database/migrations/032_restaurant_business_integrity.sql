-- Migration 032: reviewed restaurant authority and business-integrity correction.
-- Codex, 2026-10-09. Authorized by the owner after combined hosted rollback rehearsal.
-- Four reviewed proposals promoted unchanged; existing records are not rewritten.
BEGIN;
DO $preflight$
BEGIN
 IF NOT pg_try_advisory_xact_lock(320091032) THEN RAISE EXCEPTION 'RESTAURANT_ROLLOUT_IN_PROGRESS'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.business_access_events')
  AND conname='business_access_events_action_check' AND strpos(pg_get_constraintdef(oid),'reject')>0)
 THEN RAISE EXCEPTION 'REQUIRES_INSTALLED_031'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
  AND p.proname IN ('restaurant_price_items','restaurant_assert_action','restaurant_add_items','restaurant_update_kot','create_session_qr_order','restaurant_settlement_guard','restaurant_settlement_cleanup'))
  OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
   AND ((table_name='table_sessions' AND column_name='closure_reason') OR (table_name='restaurant_orders' AND column_name='guest_request')))
 THEN RAISE EXCEPTION 'RESTAURANT_INTEGRITY_ALREADY_OR_PARTIALLY_INSTALLED'; END IF;
END; $preflight$;
-- Hold the same schema locks the DDL requires while checking retained row counts.
LOCK TABLE public.restaurant_orders,public.restaurant_order_items,public.kitchen_order_tickets,public.table_sessions,public.order_status_log IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE rollout_retained_counts ON COMMIT DROP AS
 SELECT (SELECT count(*) FROM public.restaurant_orders) orders,
 (SELECT count(*) FROM public.restaurant_order_items) items,
 (SELECT count(*) FROM public.kitchen_order_tickets) tickets,
 (SELECT count(*) FROM public.table_sessions) sessions,
 (SELECT count(*) FROM public.order_status_log) audit;

-- Reviewed source: database/proposals/guest_order_access.sql
-- Forward proposal, not installed or assigned a migration number.
-- Recheck installed history/schema/role memberships before promotion and rehearsal.
-- Deploy session-scoped guest status API/client first. Never edit installed 009.

ALTER TABLE public.restaurant_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_can_read_order_by_id" ON public.restaurant_orders;
DROP POLICY IF EXISTS "Guest order rows require server authority" ON public.restaurant_orders;
CREATE POLICY "Guest order rows require server authority"
    ON public.restaurant_orders AS RESTRICTIVE FOR ALL TO anon
    USING (false) WITH CHECK (false);

-- Table revocation alone does not remove historical column-level privileges.
REVOKE ALL PRIVILEGES ON TABLE public.restaurant_orders FROM PUBLIC, anon;
DO $guest_columns$
DECLARE column_name text;
BEGIN
    FOR column_name IN
        SELECT attname FROM pg_attribute
        WHERE attrelid = 'public.restaurant_orders'::regclass AND attnum > 0 AND NOT attisdropped
    LOOP
        EXECUTE format('REVOKE SELECT (%1$I), INSERT (%1$I), UPDATE (%1$I), REFERENCES (%1$I) ON TABLE public.restaurant_orders FROM PUBLIC, anon', column_name);
    END LOOP;
END
$guest_columns$;
-- Existing authenticated policies, service privileges, data and publications are preserved.
-- This does not close SECURITY DEFINER RPCs or certify existing realtime channel revocation.


-- Reviewed source: database/proposals/legacy_restaurant_rpc_access.sql
-- Forward proposal, unnumbered/uninstalled. Codex, 2026-10-08.
-- Promote only after project-bound installed-history/schema/role/default-ACL review.

-- Unexpected overloads must be reviewed rather than silently leaving a second public entry point.
DO $rpc_inventory$
BEGIN
    IF (SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname IN ('create_qr_order','nextval_text','reset_daily_sequences')) <> 3 THEN
        RAISE EXCEPTION 'LEGACY_RPC_SIGNATURE_REVIEW_REQUIRED';
    END IF;
    IF pg_catalog.to_regprocedure('public.create_qr_order(uuid,uuid,jsonb,text,text,text)') IS NULL
        OR pg_catalog.to_regprocedure('public.nextval_text(text)') IS NULL
        OR pg_catalog.to_regprocedure('public.reset_daily_sequences()') IS NULL THEN
        RAISE EXCEPTION 'LEGACY_RPC_SIGNATURE_REVIEW_REQUIRED';
    END IF;
END
$rpc_inventory$;

-- The historical order function references application tables/sequences explicitly.
-- Keep only catalog resolution for its builtins, excluding caller/public/temp paths.
ALTER FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT) SET search_path = pg_catalog;
ALTER FUNCTION public.reset_daily_sequences() SET search_path = pg_catalog;

-- The server calls exactly these two numbering sequences. Never resolve an arbitrary name
-- using the definer's privileges or let the caller's temporary schema choose the sequence.
CREATE OR REPLACE FUNCTION public.nextval_text(seq_name TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $sequence$
BEGIN
    CASE seq_name
        WHEN 'restaurant_order_seq', 'public.restaurant_order_seq' THEN RETURN pg_catalog.nextval('public.restaurant_order_seq'::pg_catalog.regclass);
        WHEN 'restaurant_kot_seq', 'public.restaurant_kot_seq' THEN RETURN pg_catalog.nextval('public.restaurant_kot_seq'::pg_catalog.regclass);
        ELSE RAISE EXCEPTION 'SEQUENCE_NOT_ALLOWED' USING ERRCODE='22023';
    END CASE;
END
$sequence$;

REVOKE ALL ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT), public.nextval_text(TEXT), public.reset_daily_sequences() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT), public.nextval_text(TEXT), public.reset_daily_sequences() TO service_role;
-- Other inherited role grants are not ours to rewrite. Refuse deployment if they
-- would leave either browser role able to execute any targeted function.
DO $client_privileges$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid IN (
            'public.create_qr_order(uuid,uuid,jsonb,text,text,text)'::pg_catalog.regprocedure,
            'public.nextval_text(text)'::pg_catalog.regprocedure,
            'public.reset_daily_sequences()'::pg_catalog.regprocedure
        ) AND (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
            OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'))
    ) THEN RAISE EXCEPTION 'LEGACY_RPC_CLIENT_PRIVILEGE_REVIEW_REQUIRED'; END IF;
END
$client_privileges$;
-- No invocation, sequence reset, new default ACL, financial-policy change or data rewrite.
-- Other role inheritance, DEFINER actor validation and authenticated table writes need separate proof.


-- Reviewed source: database/proposals/restaurant_core_server_access.sql
-- Unnumbered, uninstalled forward proposal. Codex, 2026-10-08.
-- Roll out API-based staff feeds and the legacy RPC restrictions before promoting this.

DO $core_access$
DECLARE target text; field text; browser_role text; permission text;
    relation oid; service_before boolean[]; service_after boolean[]; table_permissions text[];
    targets text[] := ARRAY['restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log'];
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname IN ('create_qr_order','nextval_text','reset_daily_sequences')
        AND (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'))) THEN
        RAISE EXCEPTION 'CORE_RPC_PRIVILEGE_REVIEW_REQUIRED';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated') AND (rolsuper OR rolbypassrls))
        OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='service_role' AND rolbypassrls) THEN
        RAISE EXCEPTION 'CORE_ROLE_REVIEW_REQUIRED';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname='supabase_realtime' AND puballtables) THEN
        RAISE EXCEPTION 'CORE_PUBLICATION_REVIEW_REQUIRED';
    END IF;
    FOREACH target IN ARRAY targets LOOP
        relation := pg_catalog.to_regclass(pg_catalog.format('public.%I',target));
        IF relation IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE oid=relation AND relkind='r') THEN
            RAISE EXCEPTION 'CORE_TABLE_REVIEW_REQUIRED';
        END IF;
        IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid=relation AND (
            pg_catalog.pg_has_role('anon',c.relowner,'MEMBER') OR pg_catalog.pg_has_role('authenticated',c.relowner,'MEMBER'))) THEN
            RAISE EXCEPTION 'CORE_ROLE_REVIEW_REQUIRED';
        END IF;
        -- Derive privileges from this PostgreSQL version (including MAINTAIN where supported).
        SELECT array_agg(privilege_type ORDER BY privilege_type) INTO table_permissions
            FROM pg_catalog.pg_class c CROSS JOIN LATERAL pg_catalog.aclexplode(pg_catalog.acldefault('r',c.relowner)) AS acl
            WHERE c.oid=relation;
        SELECT array_agg(allowed ORDER BY scope,field_number,permission_name) INTO service_before FROM (
            SELECT 'table' AS scope,0 AS field_number,p AS permission_name,pg_catalog.has_table_privilege('service_role',relation,p) AS allowed
                FROM unnest(table_permissions) AS p
            UNION ALL
            SELECT 'column',a.attnum,p,pg_catalog.has_column_privilege('service_role',relation,a.attnum,p)
                FROM pg_catalog.pg_attribute a CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS p
                WHERE a.attrelid=relation AND a.attnum>0 AND NOT a.attisdropped
        ) AS privileges;
        EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',target);
        EXECUTE pg_catalog.format('DROP POLICY IF EXISTS "Core rows require server authority" ON public.%I',target);
        EXECUTE pg_catalog.format('CREATE POLICY "Core rows require server authority" ON public.%I AS RESTRICTIVE FOR ALL TO anon,authenticated USING(false) WITH CHECK(false)',target);
        EXECUTE pg_catalog.format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated',target);
        FOR field IN SELECT attname FROM pg_catalog.pg_attribute WHERE attrelid=relation AND attnum>0 AND NOT attisdropped LOOP
            EXECUTE pg_catalog.format('REVOKE SELECT (%1$I), INSERT (%1$I), UPDATE (%1$I), REFERENCES (%1$I) ON TABLE public.%2$I FROM PUBLIC,anon,authenticated',field,target);
        END LOOP;
        FOREACH browser_role IN ARRAY ARRAY['anon','authenticated'] LOOP
            FOREACH permission IN ARRAY table_permissions LOOP
                IF pg_catalog.has_table_privilege(browser_role,relation,permission) THEN RAISE EXCEPTION 'CORE_CLIENT_PRIVILEGE_REVIEW_REQUIRED'; END IF;
            END LOOP;
            FOREACH permission IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
                IF pg_catalog.has_any_column_privilege(browser_role,relation,permission) THEN RAISE EXCEPTION 'CORE_CLIENT_PRIVILEGE_REVIEW_REQUIRED'; END IF;
            END LOOP;
        END LOOP;
        SELECT array_agg(allowed ORDER BY scope,field_number,permission_name) INTO service_after FROM (
            SELECT 'table' AS scope,0 AS field_number,p AS permission_name,pg_catalog.has_table_privilege('service_role',relation,p) AS allowed
                FROM unnest(table_permissions) AS p
            UNION ALL
            SELECT 'column',a.attnum,p,pg_catalog.has_column_privilege('service_role',relation,a.attnum,p)
                FROM pg_catalog.pg_attribute a CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS p
                WHERE a.attrelid=relation AND a.attnum>0 AND NOT a.attisdropped
        ) AS privileges;
        IF service_before IS DISTINCT FROM service_after THEN RAISE EXCEPTION 'CORE_SERVICE_PRIVILEGE_REVIEW_REQUIRED'; END IF;
        IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication_rel pr JOIN pg_catalog.pg_publication p ON p.oid=pr.prpubid WHERE p.pubname='supabase_realtime' AND pr.prrelid=relation) THEN
            EXECUTE pg_catalog.format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I',target);
        END IF;
    END LOOP;
    -- Schema publications/other indirect inclusion need a scoped review, not broad removal.
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=ANY(targets)) THEN
        RAISE EXCEPTION 'CORE_PUBLICATION_REVIEW_REQUIRED';
    END IF;
END
$core_access$;
-- Retained records, server policies/triggers/functions and unrelated publications are untouched.
-- ACL/RLS does not secure publicly executable definer functions; review/install RPC proposal too.


-- Reviewed source: database/proposals/restaurant_business_integrity.sql
-- Forward correction; number only after installed-history preflight. Codex, 2026-10-09.
-- Apply AFTER the three access proposals. No historical order/receipt repricing.

-- Hosted 014 omitted states used by the current lifecycle. Retain legacy active rows.
ALTER TABLE public.restaurant_orders DROP CONSTRAINT IF EXISTS ro_status_check;
ALTER TABLE public.restaurant_orders ADD CONSTRAINT ro_status_check CHECK(status IN
 ('active','pending','confirmed','preparing','partially_ready','ready','served','bill_requested','billed','paid','completed','cancelled','rejected','voided'));
ALTER TABLE public.table_sessions ADD COLUMN IF NOT EXISTS closure_reason TEXT;

-- Settlement and its own seating cleanup commit together, including non-HTTP writers.
CREATE OR REPLACE FUNCTION public.restaurant_settlement_guard() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.status IN ('paid','completed') AND ROW(NEW.subtotal,NEW.tax_amount,NEW.total_amount,NEW.payment_method,NEW.payment_splits,NEW.tip_amount,NEW.payment_status,NEW.paid_at)
  IS DISTINCT FROM ROW(OLD.subtotal,OLD.tax_amount,OLD.total_amount,OLD.payment_method,OLD.payment_splits,OLD.tip_amount,OLD.payment_status,OLD.paid_at)
 THEN RAISE EXCEPTION 'SETTLED_ORDER_IMMUTABLE'; END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS restaurant_settlement_guard ON public.restaurant_orders;
CREATE TRIGGER restaurant_settlement_guard BEFORE UPDATE ON public.restaurant_orders
 FOR EACH ROW EXECUTE FUNCTION public.restaurant_settlement_guard();
CREATE OR REPLACE FUNCTION public.restaurant_settlement_cleanup() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status IN ('paid','completed') AND NEW.status IS DISTINCT FROM OLD.status THEN
  UPDATE public.restaurant_tables SET status='dirty',current_order_id=NULL
   WHERE id=NEW.table_id AND mess_id=NEW.mess_id AND current_order_id=NEW.id;
  UPDATE public.table_sessions SET is_active=false,closed_at=now(),closure_reason='settled'
   WHERE id=NEW.session_id AND table_id=NEW.table_id AND mess_id=NEW.mess_id AND is_active;
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS restaurant_settlement_cleanup ON public.restaurant_orders;
CREATE TRIGGER restaurant_settlement_cleanup AFTER UPDATE ON public.restaurant_orders
 FOR EACH ROW EXECUTE FUNCTION public.restaurant_settlement_cleanup();
REVOKE ALL ON FUNCTION public.restaurant_settlement_guard(),public.restaurant_settlement_cleanup() FROM PUBLIC,anon,authenticated;

-- Current catalogue prices and allowed customizations; caller prices are never used.
CREATE OR REPLACE FUNCTION public.restaurant_price_items(p_mess UUID,p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE org UUID; item JSONB; dish RECORD; variant RECORD; opt RECORD; grp RECORD;
 qty INTEGER; price NUMERIC; mods JSONB; mod JSONB; result JSONB:='[]'; selected UUID[]; n INTEGER;
BEGIN
 SELECT org_id INTO org FROM public.messes WHERE id=p_mess;
 IF org IS NULL THEN RAISE EXCEPTION 'INVALID_LOCATION'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  IF COALESCE(item->>'quantity','') !~ '^[0-9]{1,2}$' THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  qty:=(item->>'quantity')::INTEGER;
  IF qty NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  SELECT * INTO dish FROM public.dishes WHERE id=(item->>'dishId')::UUID AND org_id=org;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_DISH'; END IF;
  price:=dish.est_cost_per_portion;
  IF NULLIF(item->>'variantName','') IS NOT NULL THEN
   SELECT count(*) INTO n FROM public.dish_variants WHERE dish_id=dish.id AND name=item->>'variantName';
   IF n<>1 THEN RAISE EXCEPTION 'INVALID_VARIANT'; END IF;
   SELECT * INTO variant FROM public.dish_variants WHERE dish_id=dish.id AND name=item->>'variantName';
   IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_VARIANT'; END IF;
   price:=variant.price;
  END IF;
  IF price IS NULL OR price<0 OR price::TEXT IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_PRICE'; END IF;
  mods:='[]'; selected:=ARRAY[]::UUID[];
  IF item ? 'modifiers' AND jsonb_typeof(item->'modifiers') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_MODIFIERS'; END IF;
  FOR mod IN SELECT * FROM jsonb_array_elements(COALESCE(item->'modifiers','[]')) LOOP
   SELECT o.* INTO opt FROM public.modifier_options o
    JOIN public.modifier_groups g ON g.id=o.group_id AND g.org_id=org
    WHERE EXISTS(SELECT 1 FROM public.dish_modifier_groups l WHERE l.dish_id=dish.id AND l.group_id=g.id)
    AND CASE WHEN mod->>'optionId' IS NOT NULL THEN o.id=(mod->>'optionId')::UUID ELSE o.name=mod->>'name' END;
   IF NOT FOUND OR opt.id=ANY(selected) OR opt.price_add IS NULL OR opt.price_add<0 OR opt.price_add::TEXT IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_MODIFIER'; END IF;
   selected:=array_append(selected,opt.id); price:=price+opt.price_add;
   mods:=mods||jsonb_build_array(jsonb_build_object('optionId',opt.id,'groupId',opt.group_id,'name',opt.name,'priceDelta',opt.price_add,'price',opt.price_add));
  END LOOP;
  FOR grp IN SELECT DISTINCT g.* FROM public.modifier_groups g JOIN public.dish_modifier_groups l ON l.group_id=g.id WHERE l.dish_id=dish.id LOOP
   IF grp.org_id IS DISTINCT FROM org THEN RAISE EXCEPTION 'INVALID_MODIFIER_GROUP'; END IF;
   SELECT count(*) INTO n FROM public.modifier_options WHERE group_id=grp.id AND id=ANY(selected);
   IF n<GREATEST(COALESCE(grp.min_select,0),CASE WHEN grp.is_required THEN 1 ELSE 0 END)
      OR n>COALESCE(grp.max_select,1) OR (grp.selection_type='single' AND n>1) THEN RAISE EXCEPTION 'INVALID_MODIFIER_SELECTION'; END IF;
  END LOOP;
  price:=round(price,2);
  result:=result||jsonb_build_array(jsonb_build_object('dish_id',dish.id,'name',dish.name,'variant_name',NULLIF(item->>'variantName',''),
   'quantity',qty,'unit_price',price,'subtotal',price*qty,'modifiers',mods,'cooking_notes',left(COALESCE(item->>'cookingNotes',item->>'notes'),500)));
 END LOOP;
 RETURN result;
END; $$;

-- Service-only calls still bind actor and current action to the persisted location.
CREATE OR REPLACE FUNCTION public.restaurant_assert_action(p_mess UUID,p_actor UUID,p_policy TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.messes m JOIN public.organizations o ON o.id=m.org_id
  JOIN public.profiles p ON p.id=p_actor AND p.org_id=o.id WHERE m.id=p_mess AND
  (o.owner_id=p_actor OR EXISTS(SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
    WHERE u.user_id=p_actor AND u.mess_id=m.id AND (r.org_id=o.id OR (r.org_id IS NULL AND r.is_system))
    AND lower(trim(r.name)) NOT IN ('','subscriber','member','customer')
    AND (r.permissions->p_policy='true'::JSONB OR r.permissions->'orders:*'='true'::JSONB
      OR r.permissions->'*'='true'::JSONB OR r.permissions->'all'='true'::JSONB))))
 THEN RAISE EXCEPTION 'RESTAURANT_ACTION_DENIED'; END IF;
END; $$;

-- Used after staff request/order waits so the authorization lookup observes
-- revocations committed while the business-object lock was held.
CREATE OR REPLACE FUNCTION public.restaurant_assert_action_after_wait(p_mess UUID,p_actor UUID,p_policy TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE authorized BOOLEAN;
BEGIN
 EXECUTE $check$
  SELECT EXISTS(SELECT 1 FROM public.messes m JOIN public.organizations o ON o.id=m.org_id
   JOIN public.profiles p ON p.id=$2 AND p.org_id=o.id WHERE m.id=$1 AND
   (o.owner_id=$2 OR EXISTS(SELECT 1 FROM public.user_mess_roles u JOIN public.roles r ON r.id=u.role_id
     WHERE u.user_id=$2 AND u.mess_id=m.id AND (r.org_id=o.id OR (r.org_id IS NULL AND r.is_system))
     AND lower(trim(r.name)) NOT IN ('','subscriber','member','customer')
     AND (r.permissions->$3='true'::JSONB OR r.permissions->'orders:*'='true'::JSONB
       OR r.permissions->'*'='true'::JSONB OR r.permissions->'all'='true'::JSONB))))
 $check$ INTO authorized USING p_mess,p_actor,p_policy;
 IF NOT authorized THEN RAISE EXCEPTION 'RESTAURANT_ACTION_DENIED'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.restaurant_add_items(p_order UUID,p_mess UUID,p_actor UUID,p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ord RECORD; lines JSONB; line JSONB; amount NUMERIC; ticket INTEGER;
BEGIN
 PERFORM public.restaurant_assert_action(p_mess,p_actor,'orders:manage');
 SELECT * INTO ord FROM public.restaurant_orders WHERE id=p_order AND mess_id=p_mess FOR UPDATE;
 IF NOT FOUND OR ord.status IS NULL OR ord.status NOT IN ('confirmed','preparing','partially_ready','ready','served') OR ord.payment_status='paid'
 THEN RAISE EXCEPTION 'ORDER_ITEMS_CLOSED'; END IF;
 lines:=public.restaurant_price_items(p_mess,p_items);
 SELECT sum((v->>'subtotal')::NUMERIC) INTO amount FROM jsonb_array_elements(lines) v;
 ticket:=nextval('public.restaurant_kot_seq');
 FOR line IN SELECT * FROM jsonb_array_elements(lines) LOOP
  INSERT INTO public.restaurant_order_items(order_id,dish_id,variant_name,quantity,unit_price,subtotal,modifiers,cooking_notes,status,kot_number,sent_to_kitchen_at)
   VALUES(p_order,(line->>'dish_id')::UUID,line->>'variant_name',(line->>'quantity')::INTEGER,(line->>'unit_price')::NUMERIC,
    (line->>'subtotal')::NUMERIC,line->'modifiers',line->>'cooking_notes','sent_to_kitchen',ticket,now());
 END LOOP;
 INSERT INTO public.kitchen_order_tickets(mess_id,order_id,kot_number,station,status,items)
  SELECT p_mess,p_order,ticket,'main','new',jsonb_agg(jsonb_build_object('dishId',v->>'dish_id','dishName',v->>'name',
    'variant',v->>'variant_name','quantity',(v->>'quantity')::INTEGER,'modifiers',v->'modifiers','notes',v->>'cooking_notes')) FROM jsonb_array_elements(lines) v;
 amount:=COALESCE(ord.subtotal,0)+amount;
 -- Keep existing non-item charges/adjustments rather than erasing them during addition.
 UPDATE public.restaurant_orders SET status=CASE WHEN ord.status IN ('ready','served') THEN 'preparing' ELSE ord.status END,subtotal=amount,tax_amount=round(amount*0.05,2),
  total_amount=COALESCE(ord.total_amount,0)+(amount-COALESCE(ord.subtotal,0))+(round(amount*0.05,2)-COALESCE(ord.tax_amount,0)) WHERE id=p_order;
 RETURN jsonb_build_object('kot_number',ticket);
END; $$;

CREATE OR REPLACE FUNCTION public.restaurant_update_kot(p_ticket UUID,p_mess UUID,p_actor UUID,p_expected TEXT,p_status TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ticket RECORD; parent_status TEXT;
BEGIN
 PERFORM public.restaurant_assert_action(p_mess,p_actor,'orders:TransitionKitchen');
 SELECT * INTO ticket FROM public.kitchen_order_tickets WHERE id=p_ticket AND mess_id=p_mess;
 IF NOT FOUND THEN RAISE EXCEPTION 'KOT_CHANGED'; END IF;
 SELECT status INTO parent_status FROM public.restaurant_orders WHERE id=ticket.order_id AND mess_id=p_mess FOR UPDATE;
 IF NOT FOUND OR parent_status IS NULL OR parent_status NOT IN ('confirmed','preparing','partially_ready','ready') THEN RAISE EXCEPTION 'KOT_PARENT_CLOSED'; END IF;
 SELECT * INTO ticket FROM public.kitchen_order_tickets WHERE id=p_ticket AND mess_id=p_mess FOR UPDATE;
 IF ticket.status IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'KOT_CHANGED'; END IF;
 IF p_expected IS NULL OR p_status IS NULL OR NOT ((p_expected='new' AND p_status IN ('acknowledged','preparing')) OR (p_expected='acknowledged' AND p_status='preparing') OR (p_expected='preparing' AND p_status='ready'))
 THEN RAISE EXCEPTION 'KOT_TRANSITION_INVALID'; END IF;
 UPDATE public.kitchen_order_tickets SET status=p_status,
  acknowledged_at=CASE WHEN p_status='acknowledged' THEN now() ELSE acknowledged_at END,
  ready_at=CASE WHEN p_status='ready' THEN now() ELSE ready_at END WHERE id=p_ticket;
 IF p_status='ready' THEN UPDATE public.restaurant_order_items SET status='ready',ready_at=now()
  WHERE order_id=ticket.order_id AND kot_number=ticket.kot_number AND status<>'cancelled'; END IF;
 RETURN jsonb_build_object('id',ticket.id,'mess_id',p_mess,'order_id',ticket.order_id);
END; $$;

REVOKE ALL ON FUNCTION public.restaurant_price_items(UUID,JSONB),public.restaurant_assert_action(UUID,UUID,TEXT),public.restaurant_assert_action_after_wait(UUID,UUID,TEXT),public.restaurant_add_items(UUID,UUID,UUID,JSONB),public.restaurant_update_kot(UUID,UUID,UUID,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_price_items(UUID,JSONB),public.restaurant_assert_action(UUID,UUID,TEXT),public.restaurant_assert_action_after_wait(UUID,UUID,TEXT),public.restaurant_add_items(UUID,UUID,UUID,JSONB),public.restaurant_update_kot(UUID,UUID,UUID,TEXT,TEXT) TO service_role;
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
    v_seq_val INTEGER;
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
    v_order_number := 'ORD-' || v_date_str || '-' || lpad(v_seq_val::TEXT, 4, '0');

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

-- IMP-02 follow-on: a guest acceptance is owned by its persisted seating capability.
ALTER TABLE public.restaurant_orders ADD COLUMN IF NOT EXISTS guest_request JSONB;
CREATE OR REPLACE FUNCTION public.create_session_qr_order(p_session UUID,p_items JSONB,p_customer_name TEXT,p_customer_phone TEXT,p_key TEXT,p_allow_new BOOLEAN DEFAULT true)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE seating RECORD; existing RECORD; request JSONB; result JSONB; tid UUID; mid UUID;
BEGIN
 SELECT table_id,mess_id INTO tid,mid FROM public.table_sessions WHERE id=p_session;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_INVALID'; END IF;
 -- Same table -> session lock order as settlement cleanup, preventing seating/payment inversion.
 PERFORM 1 FROM public.restaurant_tables WHERE id=tid AND mess_id=mid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_INVALID'; END IF;
 SELECT * INTO seating FROM public.table_sessions WHERE id=p_session FOR UPDATE;
 IF NOT FOUND OR seating.table_id IS DISTINCT FROM tid OR seating.mess_id IS DISTINCT FROM mid
  OR seating.is_active IS DISTINCT FROM true OR seating.expires_at IS NULL OR seating.expires_at<=now() THEN RAISE EXCEPTION 'SESSION_CLOSED'; END IF;
 IF p_key IS NOT NULL AND length(p_key) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY'; END IF;
 request:=jsonb_build_object('items',p_items,'customerName',p_customer_name,'customerPhone',p_customer_phone);
 IF p_key IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key,0));
  SELECT * INTO existing FROM public.restaurant_orders WHERE idempotency_key=p_key;
  IF FOUND THEN
   IF existing.session_id IS DISTINCT FROM p_session OR existing.table_id IS DISTINCT FROM tid OR existing.mess_id IS DISTINCT FROM mid
    OR existing.guest_request IS DISTINCT FROM request THEN RAISE EXCEPTION 'ORDER_REPLAY_CONFLICT'; END IF;
   RETURN jsonb_build_object('order_id',existing.id,'order_number',existing.order_number,'status',existing.status,'total_amount',existing.total_amount,'deduplicated',true);
  END IF;
 END IF;
 IF seating.order_count IS NULL OR seating.max_orders IS NULL OR seating.order_count<0 OR seating.max_orders<=0 THEN RAISE EXCEPTION 'SESSION_INVALID'; END IF;
 IF seating.order_count>=seating.max_orders THEN RAISE EXCEPTION 'SESSION_ORDER_LIMIT'; END IF;
 IF p_allow_new IS DISTINCT FROM true THEN RAISE EXCEPTION 'TABLE_COOLDOWN'; END IF;
 result:=public.create_qr_order(mid,tid,p_items,p_customer_name,p_customer_phone,p_key);
 IF (result->>'deduplicated')::BOOLEAN THEN RAISE EXCEPTION 'ORDER_REPLAY_CONFLICT'; END IF;
 UPDATE public.restaurant_orders SET session_id=p_session,guest_request=request WHERE id=(result->>'order_id')::UUID;
 UPDATE public.table_sessions SET order_count=order_count+1 WHERE id=p_session;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.create_session_qr_order(UUID,JSONB,TEXT,TEXT,TEXT,BOOLEAN) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_session_qr_order(UUID,JSONB,TEXT,TEXT,TEXT,BOOLEAN) TO service_role;

DO $privileges$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
  AND p.proname IN ('restaurant_price_items','restaurant_assert_action','restaurant_add_items','restaurant_update_kot','create_session_qr_order')
  AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'RESTAURANT_RPC_PRIVILEGE_REVIEW_REQUIRED'; END IF;
END; $privileges$;

DO $retention$
BEGIN
 IF EXISTS(SELECT 1 FROM rollout_retained_counts WHERE orders<>(SELECT count(*) FROM public.restaurant_orders)
  OR items<>(SELECT count(*) FROM public.restaurant_order_items) OR tickets<>(SELECT count(*) FROM public.kitchen_order_tickets)
  OR sessions<>(SELECT count(*) FROM public.table_sessions) OR audit<>(SELECT count(*) FROM public.order_status_log))
 THEN RAISE EXCEPTION 'RETAINED_ROW_COUNT_CHANGED'; END IF;
END; $retention$;
NOTIFY pgrst, 'reload schema';
COMMIT;
