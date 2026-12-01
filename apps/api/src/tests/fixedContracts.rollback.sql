-- Synthetic contract/collection/attendance integration checks; always rolled back.
-- Author: Codex, 2026-10-05. No user records or external side effects.
BEGIN;
DO $$ DECLARE actor UUID:=gen_random_uuid(); org UUID; site UUID:=gen_random_uuid(); other UUID:=gen_random_uuid();
 plan UUID:=gen_random_uuid(); staff UUID:=gen_random_uuid(); role UUID; request JSONB; receipt JSONB; member UUID; bill UUID;
 legacy UUID:=gen_random_uuid();
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(actor,actor::TEXT||'@example.invalid',now(),
  jsonb_build_object('name','TEST ONLY contracts','org_name','TEST ONLY contracts','business_tag','tst-'||actor,'product','mess'));
 org:=(public.bootstrap_owner_workspace(actor)->>'org_id')::UUID;
 UPDATE public.organizations SET approval_status='active' WHERE id=org;
 INSERT INTO public.messes(id,org_id,name) VALUES(site,org,'TEST ONLY contracts'),(other,org,'TEST ONLY other');
 INSERT INTO public.product_subscriptions(org_id,product_id,status,current_period_end) VALUES(org,'mess','trial',now()+interval '1 day');
 INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included)
  VALUES(plan,site,'TEST ONLY fixed',3000,0,false,'["lunch"]');
 INSERT INTO public.subscribers(id,mess_id,status) VALUES(legacy,site,'active');
 request:=jsonb_build_object('key',gen_random_uuid(),'messId',site,'planId',plan,'name','TEST ONLY member','phone','',
  'startsOn','2026-10-01','endsOn','2026-10-31','creditReason',NULL,
  'expectedTerms',jsonb_build_object('name','TEST ONLY fixed','pricePaise',300000,'meals',jsonb_build_array('lunch')));
 INSERT INTO public.profiles(id,org_id,name) VALUES(staff,org,'TEST ONLY manager');
 SELECT id INTO role FROM public.roles WHERE org_id=org AND name='manager';
 INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES(staff,other,role);
 BEGIN PERFORM public.create_fixed_member_contract(org,staff,request); RAISE EXCEPTION 'TEST cross-location grant';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CONTRACT_ACCESS_DENIED' THEN RAISE; END IF; END;
 receipt:=public.create_fixed_member_contract(org,actor,request);
 member:=(receipt->>'subscriberId')::UUID; bill:=(receipt->>'invoiceId')::UUID;
 ASSERT (SELECT status FROM public.subscribers WHERE id=member)='paused','unpaid member active';
 ASSERT (public.create_fixed_member_contract(org,actor,request)->>'replayed')='true','retry not replayed';
 ASSERT (SELECT count(*) FROM public.member_fixed_contracts WHERE subscriber_id=member)=1,'duplicate contract';
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,request||'{"name":"different"}'); RAISE EXCEPTION 'TEST changed retry';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF; END;
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-10-02','lunch','present'); RAISE EXCEPTION 'TEST unpaid attendance';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 PERFORM public.record_member_collection(org,actor,bill,gen_random_uuid(),100000,'cash',NULL);
 ASSERT (SELECT status FROM public.subscribers WHERE id=member)='paused','partial payment activated member';
 PERFORM public.record_member_collection(org,actor,bill,gen_random_uuid(),200000,'cash',NULL);
 ASSERT (SELECT status FROM public.subscribers WHERE id=member)='active','full receipt did not activate member';
 UPDATE public.subscription_plans SET price_monthly=4000,meals_included='["dinner"]' WHERE id=plan;
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-10-02','lunch','absent');
 ASSERT (SELECT amount_due FROM public.invoices WHERE id=bill)=3000,'skip/template edit repriced bill';
 ASSERT (SELECT ends_on FROM public.member_fixed_contracts WHERE subscriber_id=member)='2026-10-31'::DATE,'skip extended contract';
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-10-02','dinner','present'); RAISE EXCEPTION 'TEST borrowed template meal';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,'2026-11-01','lunch','present'); RAISE EXCEPTION 'TEST expired entitlement';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 BEGIN UPDATE public.invoices SET amount_due=2000 WHERE id=bill; RAISE EXCEPTION 'TEST bill repricing';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_BILL_IMMUTABLE' THEN RAISE; END IF; END;
 BEGIN UPDATE public.subscribers SET end_date='2026-12-01' WHERE id=member; RAISE EXCEPTION 'TEST term extension';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_TERMS_IMMUTABLE' THEN RAISE; END IF; END;
 BEGIN INSERT INTO public.invoices(subscriber_id,mess_id,amount_due) VALUES(member,site,4000); RAISE EXCEPTION 'TEST duplicate monthly bill';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_BILL_ALREADY_ISSUED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,request||jsonb_build_object('key',gen_random_uuid())); RAISE EXCEPTION 'TEST stale price';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'PLAN_CHANGED' THEN RAISE; END IF; END;
 ASSERT (SELECT count(*) FROM public.member_fixed_contracts WHERE mess_id=site)=1,'rejected request left a contract';
 UPDATE public.subscription_plans SET price_monthly=3000,meals_included='["lunch"]' WHERE id=plan;
 INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES(staff,site,role);
 receipt:=public.create_fixed_member_contract(org,staff,request||jsonb_build_object('key',gen_random_uuid(),'creditReason','TEST ONLY approved dues'));
 ASSERT (SELECT status FROM public.subscribers WHERE id=(receipt->>'subscriberId')::UUID)='active','credit not activated';
 ASSERT (SELECT credit_approved_by FROM public.member_fixed_contracts WHERE id=(receipt->>'contractId')::UUID)=staff,'credit actor not retained';
 ASSERT NOT EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=(receipt->>'invoiceId')::UUID),'credit invented payment';
 ASSERT (SELECT billing_mode FROM public.subscribers WHERE id=legacy)='legacy','legacy converted';
 ASSERT NOT has_table_privilege('service_role','public.subscribers','INSERT'),'direct enrollment bypass';
 ASSERT NOT has_table_privilege('service_role','public.member_fixed_contracts','INSERT'),'direct contract bypass';
 ASSERT NOT has_function_privilege('authenticated','public.create_fixed_member_contract(uuid,uuid,jsonb)','EXECUTE'),'browser forges actor';
 ASSERT has_function_privilege('service_role','public.create_fixed_member_contract(uuid,uuid,jsonb)','EXECUTE'),'API cannot create contract';
END; $$;
ROLLBACK;
