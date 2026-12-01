-- Owner-only, read-only obligation discovery. Not an authorization to close/archive.
-- Author: Codex, 2026-10-02.
BEGIN;
CREATE FUNCTION public.location_closure_checklist(p_org UUID,p_actor UUID,p_mess UUID)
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
       AND (i.amount_due IS NULL OR i.amount_due<>(SELECT COALESCE(sum(p.amount),0) FROM public.payments p WHERE p.invoice_id=i.id))),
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
REVOKE ALL ON FUNCTION public.location_closure_checklist(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.location_closure_checklist(UUID,UUID,UUID) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
