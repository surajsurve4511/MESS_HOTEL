-- Synthetic service-cancellation assertions; all fixtures roll back. Codex, 2026-10-06.
BEGIN;
-- Earlier fixtures in a combined rehearsal may have forced deferred invoice checks immediate.
SET CONSTRAINTS ALL DEFERRED;
DO $$ DECLARE actor UUID:=gen_random_uuid(); org UUID; site UUID:=gen_random_uuid(); plan UUID:=gen_random_uuid();
 staff UUID:=gen_random_uuid(); role UUID; today DATE:=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE;
 purchase JSONB; first_receipt JSONB; second_receipt JSONB; input JSONB; cancellation_result JSONB; saved_contract JSONB; saved_invoice JSONB;
 member UUID; bill UUID; target_contract UUID;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES(actor,actor::TEXT||'@example.invalid',now(),
  jsonb_build_object('name','TEST ONLY cancellations','org_name','TEST ONLY cancellations','business_tag','tst-'||actor,'product','mess'));
 org:=(public.bootstrap_owner_workspace(actor)->>'org_id')::UUID;
 UPDATE public.organizations SET approval_status='active' WHERE id=org;
 INSERT INTO public.messes(id,org_id,name) VALUES(site,org,'TEST ONLY cancellation');
 INSERT INTO public.product_subscriptions(org_id,product_id,status,current_period_end) VALUES(org,'mess','trial',now()+interval '1 day');
 INSERT INTO public.subscription_plans(id,mess_id,name,price_monthly,price_per_meal,absence_credit,meals_included)
  VALUES(plan,site,'TEST ONLY fixed',3000,0,false,'["lunch"]');
 purchase:=jsonb_build_object('key',gen_random_uuid(),'messId',site,'planId',plan,'name','TEST ONLY member','phone','',
  'startsOn',today,'endsOn',today+10,'creditReason','TEST ONLY owner credit',
  'expectedTerms',jsonb_build_object('name','TEST ONLY fixed','pricePaise',300000,'meals',jsonb_build_array('lunch')));
 first_receipt:=public.create_fixed_member_contract(org,actor,purchase);
 member:=(first_receipt->>'subscriberId')::UUID; bill:=(first_receipt->>'invoiceId')::UUID; target_contract:=(first_receipt->>'contractId')::UUID;
 SELECT to_jsonb(c) INTO saved_contract FROM public.member_fixed_contracts c WHERE id=target_contract;
 SELECT to_jsonb(i) INTO saved_invoice FROM public.invoices i WHERE id=bill;
 input:=jsonb_build_object('key',gen_random_uuid(),'contractId',target_contract,'effectiveOn',today+1,'reason','TEST ONLY agreed cancellation');
 INSERT INTO public.profiles(id,org_id,name) VALUES(staff,org,'TEST ONLY manager');
 SELECT id INTO role FROM public.roles WHERE org_id=org AND name='manager';
 INSERT INTO public.user_mess_roles(user_id,mess_id,role_id) VALUES(staff,site,role);
 BEGIN PERFORM public.cancel_fixed_member_contract(org,staff,input); RAISE EXCEPTION 'TEST manager cancelled';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_ACCESS_DENIED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.cancel_fixed_member_contract(gen_random_uuid(),actor,input); RAISE EXCEPTION 'TEST cross tenant cancelled';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_ACCESS_DENIED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input||jsonb_build_object('contractId',gen_random_uuid())); RAISE EXCEPTION 'TEST missing contract';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_ACCESS_DENIED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input||jsonb_build_object('effectiveOn',today-1)); RAISE EXCEPTION 'TEST backdate';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_DATE_INVALID' THEN RAISE; END IF; END;
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input||jsonb_build_object('effectiveOn',today+11)); RAISE EXCEPTION 'TEST outside period';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_DATE_INVALID' THEN RAISE; END IF; END;
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input||jsonb_build_object('refundPaise',300000)); RAISE EXCEPTION 'TEST extra financial field';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_INPUT_INVALID' THEN RAISE; END IF; END;
 UPDATE public.product_subscriptions SET current_period_end=now()-interval '1 day' WHERE org_id=org;
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input); RAISE EXCEPTION 'TEST inactive product wrote';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'PRODUCT_INACTIVE' THEN RAISE; END IF; END;
 UPDATE public.product_subscriptions SET current_period_end=now()+interval '1 day' WHERE org_id=org;
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,today,'lunch','present'),(member,site,today+2,'lunch','absent');
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input); RAISE EXCEPTION 'TEST invalidated attendance';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_ATTENDANCE_CONFLICT' THEN RAISE; END IF; END;
 input:=input||jsonb_build_object('effectiveOn',today+3);
 cancellation_result:=public.cancel_fixed_member_contract(org,actor,input);
 ASSERT cancellation_result->>'financialsUnchanged'='true' AND cancellation_result->>'replayed'='false','invalid cancellation receipt';
 ASSERT cancellation_result->>'actorId'=actor::TEXT AND cancellation_result->>'effectiveOn'=(today+3)::TEXT,'missing owner/date';
 ASSERT public.cancel_fixed_member_contract(org,actor,input)->>'replayed'='true','retry did not replay';
 ASSERT (SELECT count(*) FROM public.member_contract_cancellations c WHERE c.contract_id=target_contract)=1,'retry duplicated';
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input||jsonb_build_object('reason','TEST ONLY different')); RAISE EXCEPTION 'TEST changed retry';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF; END;
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input||jsonb_build_object('key',gen_random_uuid())); RAISE EXCEPTION 'TEST second cancellation';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CONTRACT_ALREADY_CANCELLED' THEN RAISE; END IF; END;
 ASSERT (SELECT to_jsonb(c) FROM public.member_fixed_contracts c WHERE id=target_contract)=saved_contract,'purchase terms changed';
 ASSERT (SELECT to_jsonb(i) FROM public.invoices i WHERE id=bill)=saved_invoice,'invoice changed';
 ASSERT NOT EXISTS(SELECT 1 FROM public.payments WHERE invoice_id=bill),'cancellation invented money';
 BEGIN UPDATE public.member_contract_cancellations SET reason='TEST ONLY rewrite' WHERE id=(cancellation_result->>'cancellationId')::UUID; RAISE EXCEPTION 'TEST mutable audit';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'RECEIPT_IMMUTABLE' THEN RAISE; END IF; END;
 BEGIN DELETE FROM public.member_contract_cancellations WHERE id=(cancellation_result->>'cancellationId')::UUID; RAISE EXCEPTION 'TEST deleted audit';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'RECEIPT_IMMUTABLE' THEN RAISE; END IF; END;
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,today+1,'lunch','present');
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,today+3,'lunch','present'); RAISE EXCEPTION 'TEST credit overrode cancellation';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 PERFORM public.record_member_collection(org,actor,bill,gen_random_uuid(),300000,'cash',NULL);
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,today+10,'lunch','present'); RAISE EXCEPTION 'TEST collection reactivated cancellation';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 ASSERT (SELECT amount_due=3000 AND status='paid' FROM public.invoices WHERE id=bill),'debt not collectable';
 purchase:=(purchase-ARRAY['name','phone'])||jsonb_build_object('subscriberId',member,'key',gen_random_uuid(),'startsOn',today+11,'endsOn',today+20);
 second_receipt:=public.create_fixed_member_contract(org,actor,purchase);
 INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES(member,site,today+11,'lunch','present');
 BEGIN PERFORM public.create_fixed_member_contract(org,actor,purchase||jsonb_build_object('key',gen_random_uuid(),'startsOn',today+3)); RAISE EXCEPTION 'TEST shortened purchased overlap';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CONTRACT_PERIOD_OVERLAP' THEN RAISE; END IF; END;
 -- An unpaid future purchase can stop at its first day; later full collection cannot reactivate it.
 purchase:=(purchase-'subscriberId')||jsonb_build_object('key',gen_random_uuid(),'name','TEST ONLY unpaid','phone','',
  'startsOn',today+1,'endsOn',today+10,'creditReason',NULL);
 first_receipt:=public.create_fixed_member_contract(org,actor,purchase);
 input:=jsonb_build_object('key',gen_random_uuid(),'contractId',first_receipt->>'contractId','effectiveOn',today,'reason','TEST ONLY full future cancellation');
 BEGIN PERFORM public.cancel_fixed_member_contract(org,actor,input); RAISE EXCEPTION 'TEST before purchased start';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CANCELLATION_DATE_INVALID' THEN RAISE; END IF; END;
 input:=input||jsonb_build_object('effectiveOn',today+1);
 PERFORM public.cancel_fixed_member_contract(org,actor,input);
 PERFORM public.record_member_collection(org,actor,(first_receipt->>'invoiceId')::UUID,gen_random_uuid(),300000,'cash',NULL);
 BEGIN INSERT INTO public.subscriber_attendance(subscriber_id,mess_id,date,meal_type,status) VALUES((first_receipt->>'subscriberId')::UUID,site,today+1,'lunch','present'); RAISE EXCEPTION 'TEST paid cancelled purchase activated';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'FIXED_ENTITLEMENT_REQUIRED' THEN RAISE; END IF; END;
 -- Future cancellation does not alter prior periods. Closing permits existing obligation cancellation.
 PERFORM public.begin_location_closing(org,actor,site,gen_random_uuid(),'TEST ONLY closing cancellation');
 input:=jsonb_build_object('key',gen_random_uuid(),'contractId',second_receipt->>'contractId','effectiveOn',today+12,'reason','TEST ONLY future cancellation');
 PERFORM public.cancel_fixed_member_contract(org,actor,input);
 UPDATE public.product_subscriptions SET current_period_end=now()-interval '1 day' WHERE org_id=org;
 ASSERT public.cancel_fixed_member_contract(org,actor,input)->>'replayed'='true','RPC replay lost after expiry';
 -- HTTP still applies product gating; this verifies only the database replay guarantee.
 ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='public.member_contract_cancellations'::regclass),'missing RLS';
 ASSERT NOT has_function_privilege('anon','public.cancel_fixed_member_contract(uuid,uuid,jsonb)','EXECUTE'),'anonymous RPC';
 ASSERT NOT has_function_privilege('authenticated','public.cancel_fixed_member_contract(uuid,uuid,jsonb)','EXECUTE'),'browser RPC';
 ASSERT has_function_privilege('service_role','public.cancel_fixed_member_contract(uuid,uuid,jsonb)','EXECUTE'),'service RPC unavailable';
 ASSERT NOT has_table_privilege('service_role','public.member_contract_cancellations','INSERT,UPDATE,DELETE'),'direct mutation';
 ASSERT NOT has_table_privilege('authenticated','public.member_contract_cancellations','SELECT,INSERT,UPDATE,DELETE'),'browser audit access';
END; $$;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
