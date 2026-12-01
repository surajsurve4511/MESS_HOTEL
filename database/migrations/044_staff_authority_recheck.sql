-- Make staff authorization rechecks observe revocations that commit while a
-- request, order, table, or item lock is being awaited.
BEGIN;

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

REVOKE ALL ON FUNCTION public.restaurant_assert_action_after_wait(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_assert_action_after_wait(UUID,UUID,TEXT) TO service_role;

DO $migration$
DECLARE definition TEXT;
BEGIN
 SELECT pg_get_functiondef('public.restaurant_confirm_order(uuid,uuid,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,
  '-- including the completed-dispatch retry path below.'||E'\n PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  '-- including the completed-dispatch retry path below.'||E'\n PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 definition:=replace(definition,
  '-- Recheck before allocating a ticket or committing any dispatch changes.'||E'\n PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  '-- Recheck before allocating a ticket or committing any dispatch changes.'||E'\n PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 IF position('restaurant_assert_action_after_wait' IN definition)=0 THEN RAISE EXCEPTION 'STAFF_AUTHORITY_MIGRATION_REVIEW_REQUIRED'; END IF;
 EXECUTE definition;

 SELECT pg_get_functiondef('public.restaurant_create_staff_order(uuid,uuid,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,
  'PERFORM pg_advisory_xact_lock(hashtextextended(\'restaurant_staff_order_request:\'||p_mess::TEXT||\':\'||p_actor::TEXT||\':\'||request_key::TEXT,0));'||E'\n PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  'PERFORM pg_advisory_xact_lock(hashtextextended(\'restaurant_staff_order_request:\'||p_mess::TEXT||\':\'||p_actor::TEXT||\':\'||request_key::TEXT,0));'||E'\n PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 definition:=replace(definition,
  '-- The order lock can also wait; do not return a receipt using stale authority.'||E'\n  PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  '-- The order lock can also wait; do not return a receipt using stale authority.'||E'\n  PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 definition:=replace(definition,
  '-- Reject a revocation during seating contention before pricing or numbering.'||E'\n  PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  '-- Reject a revocation during seating contention before pricing or numbering.'||E'\n  PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 IF position('restaurant_assert_action_after_wait' IN definition)=0 THEN RAISE EXCEPTION 'STAFF_AUTHORITY_MIGRATION_REVIEW_REQUIRED'; END IF;
 EXECUTE definition;

 SELECT pg_get_functiondef('public.restaurant_cancel_staff_order_request(uuid,uuid,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,
  'PERFORM pg_advisory_xact_lock(hashtextextended(\'restaurant_staff_order_request:\'||p_mess::TEXT||\':\'||p_actor::TEXT||\':\'||p_request::TEXT,0));'||E'\n PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  'PERFORM pg_advisory_xact_lock(hashtextextended(\'restaurant_staff_order_request:\'||p_mess::TEXT||\':\'||p_actor::TEXT||\':\'||p_request::TEXT,0));'||E'\n PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 definition:=replace(definition,
  'THEN RAISE EXCEPTION \'STAFF_ORDER_REQUEST_REVIEW_REQUIRED\'; END IF;'||E'\n  PERFORM public.restaurant_assert_action(p_mess,p_actor,\'orders:manage\');',
  'THEN RAISE EXCEPTION \'STAFF_ORDER_REQUEST_REVIEW_REQUIRED\'; END IF;'||E'\n  PERFORM public.restaurant_assert_action_after_wait(p_mess,p_actor,\'orders:manage\');');
 IF position('restaurant_assert_action_after_wait' IN definition)=0 THEN RAISE EXCEPTION 'STAFF_AUTHORITY_MIGRATION_REVIEW_REQUIRED'; END IF;
 EXECUTE definition;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
