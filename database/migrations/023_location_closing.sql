-- Serialized active -> closing, with immutable receipts and no archival shortcut.
-- Author: Codex, 2026-10-02. Existing inactive sites are not declared archived.
BEGIN;
ALTER TABLE public.messes ADD COLUMN lifecycle_state TEXT NOT NULL DEFAULT 'active'
 CHECK(lifecycle_state IN ('active','closing','archived'));
ALTER TABLE public.messes ADD COLUMN closing_at TIMESTAMPTZ;
ALTER TABLE public.messes ADD COLUMN closing_by UUID REFERENCES public.profiles(id);
ALTER TABLE public.messes ADD COLUMN closing_event_id UUID;
CREATE INDEX idx_messes_closing_by ON public.messes(closing_by);
CREATE INDEX idx_messes_org_lifecycle ON public.messes(org_id,lifecycle_state);

CREATE TABLE public.location_lifecycle_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id),actor_id UUID NOT NULL REFERENCES public.profiles(id),
 idempotency_key UUID NOT NULL,reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 500),
 from_state TEXT NOT NULL CHECK(from_state='active'),to_state TEXT NOT NULL CHECK(to_state='closing'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),deleted_at TIMESTAMPTZ,
 UNIQUE(org_id,idempotency_key)
);
ALTER TABLE public.location_lifecycle_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_location_lifecycle_events_mess ON public.location_lifecycle_events(mess_id);
CREATE INDEX idx_location_lifecycle_events_actor ON public.location_lifecycle_events(actor_id);
ALTER TABLE public.messes ADD FOREIGN KEY(closing_event_id) REFERENCES public.location_lifecycle_events(id);
CREATE INDEX idx_messes_closing_event ON public.messes(closing_event_id);
REVOKE ALL ON public.location_lifecycle_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.location_lifecycle_events TO service_role;

CREATE FUNCTION public.protect_location_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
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
CREATE TRIGGER protect_location_lifecycle BEFORE INSERT OR UPDATE ON public.messes
 FOR EACH ROW EXECUTE FUNCTION public.protect_location_lifecycle();

-- Every commitment writer locks the same location row as closing, including direct REST/RPC writes.
CREATE FUNCTION public.location_commitment_lock(p_mess UUID) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE state TEXT; enabled BOOLEAN;
BEGIN
 SELECT lifecycle_state,is_active INTO state,enabled FROM public.messes WHERE id=p_mess FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
 IF NOT enabled THEN RETURN 'inactive'; END IF;
 RETURN state;
END; $$;

CREATE FUNCTION public.guard_location_commitment() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE fresh JSONB:=to_jsonb(NEW); previous JSONB; site UUID; old_site UUID; state TEXT; requires_active BOOLEAN;
BEGIN
 IF TG_OP='UPDATE' THEN previous:=to_jsonb(OLD); END IF;
 IF TG_TABLE_NAME='hotel_stays' THEN
  SELECT mess_id INTO site FROM public.hotel_rooms WHERE id=(fresh->>'room_id')::UUID;
  IF TG_OP='UPDATE' THEN SELECT mess_id INTO old_site FROM public.hotel_rooms WHERE id=(previous->>'room_id')::UUID; END IF;
 ELSIF TG_TABLE_NAME IN ('pos_order_items','restaurant_order_items','service_order_items') THEN
  IF TG_TABLE_NAME='pos_order_items' THEN SELECT mess_id INTO site FROM public.pos_orders WHERE id=(fresh->>'order_id')::UUID;
  ELSIF TG_TABLE_NAME='restaurant_order_items' THEN SELECT mess_id INTO site FROM public.restaurant_orders WHERE id=(fresh->>'order_id')::UUID;
  ELSE SELECT mess_id INTO site FROM public.service_orders WHERE id=(fresh->>'order_id')::UUID; END IF;
  IF TG_OP='UPDATE' AND fresh->'order_id' IS DISTINCT FROM previous->'order_id' THEN RAISE EXCEPTION 'LOCATION_TRANSFER_REQUIRED'; END IF;
 ELSE
  site:=(fresh->>TG_ARGV[0])::UUID;
  IF TG_OP='UPDATE' THEN old_site:=(previous->>TG_ARGV[0])::UUID; END IF;
 END IF;
 IF site IS NULL THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
 IF old_site IS NOT NULL AND old_site<>site THEN RAISE EXCEPTION 'LOCATION_TRANSFER_REQUIRED'; END IF;
 state:=public.location_commitment_lock(site);
 IF state IN ('archived','inactive') THEN RAISE EXCEPTION 'LOCATION_INACTIVE'; END IF;
 requires_active:=TG_OP='INSERT';
 IF TG_OP='UPDATE' THEN
  CASE TG_TABLE_NAME
   WHEN 'subscribers' THEN requires_active:=fresh->'plan_id' IS DISTINCT FROM previous->'plan_id'
    OR fresh->'start_date' IS DISTINCT FROM previous->'start_date'
    OR ((fresh->>'end_date') IS NULL AND previous->>'end_date' IS NOT NULL)
    OR (fresh->>'end_date')::DATE>(previous->>'end_date')::DATE
    OR (previous->>'status' IN ('cancelled','expired') AND COALESCE(fresh->>'status','unknown') NOT IN ('cancelled','expired'));
   WHEN 'hotel_stays' THEN requires_active:=fresh->'room_id' IS DISTINCT FROM previous->'room_id'
    OR (fresh->>'expires_at')::TIMESTAMPTZ>(previous->>'expires_at')::TIMESTAMPTZ
    OR (previous->>'status'<>'active' AND fresh->>'status'='active');
   WHEN 'table_sessions' THEN requires_active:=(fresh->>'expires_at')::TIMESTAMPTZ>(previous->>'expires_at')::TIMESTAMPTZ
    OR (NOT (previous->>'is_active')::BOOLEAN AND (fresh->>'is_active')::BOOLEAN);
   WHEN 'pos_orders' THEN requires_active:=fresh->'total_amount' IS DISTINCT FROM previous->'total_amount'
    OR (previous->>'status' IN ('completed','cancelled') AND COALESCE(fresh->>'status','unknown') NOT IN ('completed','cancelled'));
   WHEN 'restaurant_orders' THEN requires_active:=fresh->'subtotal' IS DISTINCT FROM previous->'subtotal'
    OR fresh->'total_amount' IS DISTINCT FROM previous->'total_amount'
    OR (previous->>'status' IN ('completed','cancelled','voided','rejected') AND COALESCE(fresh->>'status','unknown') NOT IN ('completed','cancelled','voided','rejected'));
   WHEN 'service_orders' THEN requires_active:=fresh->'total_paise' IS DISTINCT FROM previous->'total_paise'
    OR fresh->'stay_id' IS DISTINCT FROM previous->'stay_id'
    OR fresh->'request_items' IS DISTINCT FROM previous->'request_items'
    OR (previous->>'status' IN ('delivered','cancelled') AND COALESCE(fresh->>'status','unknown') NOT IN ('delivered','cancelled'));
   WHEN 'restaurant_order_items' THEN requires_active:=(fresh-ARRAY['status','sent_to_kitchen_at','ready_at','served_at','cancelled_by','cancel_reason','is_returned','return_reason'])
      IS DISTINCT FROM (previous-ARRAY['status','sent_to_kitchen_at','ready_at','served_at','cancelled_by','cancel_reason','is_returned','return_reason'])
      OR (previous->>'status' IN ('served','cancelled') AND COALESCE(fresh->>'status','unknown') NOT IN ('served','cancelled'));
   WHEN 'dispatch_orders' THEN requires_active:=(fresh-ARRAY['status','completed_at','assigned_to']) IS DISTINCT FROM (previous-ARRAY['status','completed_at','assigned_to'])
    OR (previous->>'status' IN ('completed','cancelled') AND COALESCE(fresh->>'status','unknown') NOT IN ('completed','cancelled'));
   WHEN 'table_reservations' THEN requires_active:=(fresh-ARRAY['status','special_requests']) IS DISTINCT FROM (previous-ARRAY['status','special_requests'])
    OR (previous->>'status' IN ('completed','cancelled','no_show') AND COALESCE(fresh->>'status','unknown') NOT IN ('completed','cancelled','no_show'));
   ELSE requires_active:=fresh IS DISTINCT FROM previous;
  END CASE;
 END IF;
 IF state='closing' AND COALESCE(requires_active,false) THEN RAISE EXCEPTION 'LOCATION_CLOSING'; END IF;
 RETURN NEW;
END; $$;

CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.subscribers FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.pos_orders FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.restaurant_orders FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.service_orders FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.hotel_stays FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment();
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.table_sessions FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.table_reservations FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.dispatch_orders FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('to_mess_id');
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.pos_order_items FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment();
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.restaurant_order_items FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment();
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.service_order_items FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment();
CREATE TRIGGER location_commitment_guard BEFORE INSERT OR UPDATE ON public.subscription_plans FOR EACH ROW EXECUTE FUNCTION public.guard_location_commitment('mess_id');

CREATE FUNCTION public.preserve_location_history() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'RECORD_DELETION_DISABLED'; END; $$;
DO $$ DECLARE target TEXT; BEGIN
 FOREACH target IN ARRAY ARRAY['messes','subscribers','subscription_plans','subscriber_attendance','invoices','payments','pos_orders','pos_order_items',
   'restaurant_orders','restaurant_order_items','hotel_stays','service_orders','service_order_items','stay_folio_payments','location_lifecycle_events'] LOOP
  EXECUTE format('CREATE TRIGGER preserve_history BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.preserve_location_history()',target);
  EXECUTE format('REVOKE DELETE ON public.%I FROM PUBLIC,anon,authenticated',target);
 END LOOP;
END; $$;
CREATE TRIGGER immutable_lifecycle_receipt BEFORE UPDATE ON public.location_lifecycle_events
 FOR EACH ROW EXECUTE FUNCTION public.preserve_location_history();

CREATE FUNCTION public.begin_location_closing(p_org UUID,p_actor UUID,p_mess UUID,p_key UUID,p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE site public.messes; receipt public.location_lifecycle_events;
BEGIN
 PERFORM 1 FROM public.organizations WHERE id=p_org AND owner_id=p_actor AND approval_status IN ('pending','active') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 IF p_key IS NULL OR p_reason IS NULL OR length(trim(p_reason)) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'CLOSURE_REASON_REQUIRED'; END IF;
 -- Organization lock orders concurrent same-business keys before any location lock.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_org::TEXT||p_key::TEXT,0));
 SELECT * INTO receipt FROM public.location_lifecycle_events WHERE org_id=p_org AND idempotency_key=p_key;
 IF FOUND THEN
  IF receipt.mess_id<>p_mess OR receipt.actor_id<>p_actor OR receipt.reason<>trim(p_reason) THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN jsonb_build_object('locationId',p_mess,'state','closing','eventId',receipt.id,'closedAt',receipt.created_at,'replayed',true,'canArchive',false);
 END IF;
 SELECT * INTO site FROM public.messes WHERE id=p_mess AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
 IF NOT site.is_active THEN RAISE EXCEPTION 'LOCATION_INACTIVE'; END IF;
 IF site.lifecycle_state<>'active' THEN RAISE EXCEPTION 'LOCATION_ALREADY_CLOSING'; END IF;
 -- Legacy APIs commit headers/items separately. Do not strand an unfinished snapshot.
 IF EXISTS(SELECT 1 FROM public.pos_orders o WHERE o.mess_id=p_mess AND COALESCE(o.status,'unknown') NOT IN ('completed','cancelled')
    AND (o.total_amount IS NULL OR NOT EXISTS(SELECT 1 FROM public.pos_order_items i WHERE i.order_id=o.id)
     OR o.total_amount<>(SELECT COALESCE(sum(i.subtotal),0) FROM public.pos_order_items i WHERE i.order_id=o.id)))
 OR EXISTS(SELECT 1 FROM public.restaurant_orders o WHERE o.mess_id=p_mess AND COALESCE(o.status,'unknown') NOT IN ('completed','cancelled','voided','rejected')
    AND (o.subtotal IS NULL OR NOT EXISTS(SELECT 1 FROM public.restaurant_order_items i WHERE i.order_id=o.id)
     OR o.subtotal<>(SELECT COALESCE(sum(i.subtotal),0) FROM public.restaurant_order_items i WHERE i.order_id=o.id)))
 THEN RAISE EXCEPTION 'ORDER_SNAPSHOT_INCOMPLETE'; END IF;
 INSERT INTO public.location_lifecycle_events(org_id,mess_id,actor_id,idempotency_key,reason,from_state,to_state)
 VALUES(p_org,p_mess,p_actor,p_key,trim(p_reason),'active','closing') RETURNING * INTO receipt;
 UPDATE public.messes SET lifecycle_state='closing',closing_at=receipt.created_at,closing_by=p_actor,closing_event_id=receipt.id WHERE id=p_mess;
 RETURN jsonb_build_object('locationId',p_mess,'state','closing','eventId',receipt.id,'closedAt',receipt.created_at,'replayed',false,'canArchive',false);
END; $$;

REVOKE ALL ON FUNCTION public.protect_location_lifecycle(),public.location_commitment_lock(UUID),public.guard_location_commitment(),public.preserve_location_history(),public.begin_location_closing(UUID,UUID,UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.begin_location_closing(UUID,UUID,UUID,UUID,TEXT) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
