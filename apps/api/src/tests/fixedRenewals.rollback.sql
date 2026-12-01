-- Synthetic sequential-renewal assertions; never customer data. Codex, 2026-10-05.
BEGIN;
DO $$ DECLARE actor UUID:=gen_random_uuid(); org UUID; site UUID:=gen_random_uuid(); other UUID:=gen_random_uuid();
 plan UUID:=gen_random_uuid(); staff UUID:=gen_random_uuid(); role UUID; initial JSONB; renewal JSONB; receipt JSONB;
 first_receipt JSONB; member UUID; person UUID; bill UUID; legacy UUID:=gen_random_uuid(); saved_record JSONB;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(actor,actor::TEXT||'@example.invalid',now(),
  jsonb_build_object('name','TEST ONLY renewals','org_name','TEST ONLY renewals','business_tag','tst-'||actor,'product','mess'));
 org:=(public.bootstrap_owner_workspace(actor)->>'org_id')::UUID;
 UPDATE public.organizations SET approval_status='active' WHERE id=org;
 INSERT INTO public.messes(id,org_id,name) VALUES(site,org,'TEST ONLY renewals'),(other,org,'TEST ONLY other');
 INSERT INTO public.product_subscriptions(org_id,product_id,status,current_period_end) VALUES(org,'mess','trial',now()+interval '1 day');
 INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included)
  VALUES(plan,site,'TEST ONLY fixed',3000,0,false,'["lunch"]');
 initial:=jsonb_build_object('key',gen_random_uuid(),'messId',site,'planId',plan,'name','TEST ONLY member','phone','',
  'startsOn','2026-10-01','endsOn','2026-10-31','creditReason',NULL,
  'expectedTerms',jsonb_build_object('name','TEST ONLY fixed','pricePaise',300000,'meals',jsonb_build_array('lunch')));
 first_receipt:=public.create_fixed_member_contract(org,actor,initial);
 member:=(first_receipt->>'subscriberId')::UUID;
 SELECT profile_id,to_jsonb(s) INTO person,saved_record FROM public.subscribers s WHERE id=member;
 renewal:=(initial-ARRAY['name','phone'])||jsonb_build_object('key',gen_random_uuid(),'subscriberId',member,'startsOn','2026-11-01','endsOn','2026-11-30');
 INSERT INTO public.profiles(id,org_id,name) VALUES(staff,org,'TEST ONLY manager');
 SELECT id INTO role FROM public.roles WHERE org_id=org AND name='manager';
 INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES(staff,other,role);
 BEGIN PERFORM public.create_fixed_member_contract(org,staff,renewal); RAISE EXCEPTION 'TEST borrowed authority';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CONTRACT_ACCESS_DENIED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,renewal||jsonb_build_object('startsOn','2026-10-31')); RAISE EXCEPTION 'TEST inclusive overlap';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CONTRACT_PERIOD_OVERLAP' THEN RAISE; END IF; END;
 receipt:=public.create_fixed_member_contract(org,actor,renewal); bill:=(receipt->>'invoiceId')::UUID;
 ASSERT receipt->>'subscriberId'=member::TEXT,'renewal changed identity';
 ASSERT (SELECT to_jsonb(s) FROM public.subscribers s WHERE id=member)=saved_record,'renewal rewrote legacy/current member fields';
 ASSERT (SELECT count(*) FROM public.profiles WHERE id=person)=1,'profile replaced';
 ASSERT (SELECT count(*) FROM public.subscribers WHERE mess_id=site)=1,'new subscriber created';
 ASSERT (SELECT count(*) FROM public.invoices WHERE subscriber_id=member)=2,'wrong bill count';
 ASSERT public.create_fixed_member_contract(org,actor,renewal)->>'replayed'='true','renewal did not replay';
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,renewal||jsonb_build_object('key',gen_random_uuid())); RAISE EXCEPTION 'TEST duplicate period';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CONTRACT_PERIOD_OVERLAP' THEN RAISE; END IF; END;
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,renewal||jsonb_build_object('endsOn','2026-12-01')); RAISE EXCEPTION 'TEST changed retry';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF; END;
 PERFORM public.record_member_collection(org,actor,bill,gen_random_uuid(),100000,'cash',NULL);
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-11-01','lunch','present'); RAISE EXCEPTION 'TEST partial renewal granted access';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 PERFORM public.record_member_collection(org,actor,bill,gen_random_uuid(),200000,'cash',NULL);
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-11-01','lunch','present');
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-10-01','lunch','present'); RAISE EXCEPTION 'TEST future payment funded past debt';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 ASSERT (SELECT status FROM public.invoices WHERE id=(first_receipt->>'invoiceId')::UUID)='generated','renewal settled older bill';
 UPDATE public.subscription_plans SET name='TEST ONLY new terms',price_monthly=4000,meals_included='["dinner"]' WHERE id=plan;
 ASSERT (SELECT price_paise FROM public.member_fixed_contracts WHERE invoice_id=bill)=300000,'template edit changed renewal';
 INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES(staff,site,role);
 renewal:=renewal||jsonb_build_object('key',gen_random_uuid(),'startsOn','2026-12-02','endsOn','2026-12-31',
  'creditReason','TEST ONLY explicit December credit','expectedTerms',jsonb_build_object('name','TEST ONLY new terms','pricePaise',400000,'meals',jsonb_build_array('dinner')));
 receipt:=public.create_fixed_member_contract(org,staff,renewal);
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-12-02','dinner','present');
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-12-01','dinner','present'); RAISE EXCEPTION 'TEST gap granted access';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=(receipt->>'invoiceId')::UUID),'credit invented receipt';
 INSERT INTO public.subscribers(id,mess_id,status) VALUES(legacy,site,'active');
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,renewal||jsonb_build_object('key',gen_random_uuid(),'subscriberId',legacy)); RAISE EXCEPTION 'TEST legacy converted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'RENEWAL_MEMBER_REQUIRED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,renewal||jsonb_build_object('key',gen_random_uuid(),'messId',other)); RAISE EXCEPTION 'TEST member moved branch';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'RENEWAL_MEMBER_REQUIRED' THEN RAISE; END IF; END;
 PERFORM public.begin_location_closing(org,actor,site,gen_random_uuid(),'TEST ONLY close after renewal');
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,renewal||jsonb_build_object('key',gen_random_uuid(),'startsOn','2027-01-01','endsOn','2027-01-31')); RAISE EXCEPTION 'TEST renewed closing site';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LOCATION_NOT_ACTIVE' THEN RAISE; END IF; END;
 ASSERT public.create_fixed_member_contract(org,staff,renewal)->>'replayed'='true','closing lost accepted renewal';
 ASSERT NOT has_function_privilege('authenticated','public.create_fixed_member_contract(uuid,uuid,jsonb)','EXECUTE'),'browser forges renewal actor';
END; $$;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
