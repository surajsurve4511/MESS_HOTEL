-- Lifecycle compatibility behavior with synthetic rows only. Codex, 2026-10-26.
BEGIN;
DO $$ DECLARE actor UUID:=gen_random_uuid(); org UUID; site UUID:=gen_random_uuid();
 other_org UUID:=gen_random_uuid(); closing_event UUID; receipt JSONB;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data)
 VALUES(actor,actor::TEXT||'@example.invalid',now(),jsonb_build_object('name','TEST ONLY lifecycle',
 'org_name','TEST ONLY lifecycle','business_tag','tst-'||actor,'product','mess'));
 org:=(public.bootstrap_owner_workspace(actor)->>'org_id')::UUID;
 UPDATE public.organizations SET approval_status='active' WHERE id=org;
 INSERT INTO public.messes(id,org_id,name) VALUES(site,org,'TEST ONLY compatibility');
 UPDATE public.messes SET is_active=false WHERE id=site;
 ASSERT EXISTS(SELECT 1 FROM public.messes WHERE id=site AND NOT is_active AND lifecycle_state='active'),'pause changed lifecycle';
 UPDATE public.messes SET is_active=true WHERE id=site;
 ASSERT EXISTS(SELECT 1 FROM public.messes WHERE id=site AND is_active),'resume failed';
 BEGIN
  UPDATE public.messes SET org_id=other_org WHERE id=site;
  RAISE EXCEPTION 'TEST tenant transfer allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_ORG_CANNOT_CHANGE' THEN RAISE; END IF; END;
 BEGIN
  UPDATE public.messes SET lifecycle_state='closing' WHERE id=site;
  RAISE EXCEPTION 'TEST unaudited closing allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_LIFECYCLE_REQUIRED' THEN RAISE; END IF; END;
 PERFORM public.begin_location_closing(org,actor,site,gen_random_uuid(),'TEST ONLY compatibility closing');
 SELECT closing_event_id INTO closing_event FROM public.messes WHERE id=site;
 UPDATE public.messes SET is_active=false WHERE id=site;
 UPDATE public.messes SET is_active=true WHERE id=site;
 ASSERT (SELECT closing_event_id=closing_event FROM public.messes WHERE id=site),'pause rewrote closing history';
 BEGIN
  UPDATE public.messes SET lifecycle_state='archived',is_active=false WHERE id=site;
  RAISE EXCEPTION 'TEST archive without receipt allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_LIFECYCLE_REQUIRED' THEN RAISE; END IF; END;
 receipt:=public.archive_fixed_location(org,actor,site,gen_random_uuid(),'TEST ONLY compatibility archive');
 ASSERT receipt->>'state'='archived','audited archive failed';
 BEGIN
  UPDATE public.messes SET is_active=true WHERE id=site;
  RAISE EXCEPTION 'TEST archived location reactivated';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ARCHIVED_LOCATION_CANNOT_CHANGE' THEN RAISE; END IF; END;
 BEGIN
  UPDATE public.messes SET lifecycle_state='active' WHERE id=site;
  RAISE EXCEPTION 'TEST archive undone';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ARCHIVED_LOCATION_CANNOT_CHANGE' THEN RAISE; END IF; END;
 BEGIN
  UPDATE public.messes SET closing_event_id=gen_random_uuid() WHERE id=site;
  RAISE EXCEPTION 'TEST archive history changed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ARCHIVED_LOCATION_CANNOT_CHANGE' THEN RAISE; END IF; END;
 ASSERT (SELECT closing_event_id=closing_event FROM public.messes WHERE id=site),'archive rewrote closing event';
 ASSERT NOT has_function_privilege('authenticated','public.protect_location_lifecycle()','EXECUTE'),'trigger exposed to browser';
END; $$;
ROLLBACK;
