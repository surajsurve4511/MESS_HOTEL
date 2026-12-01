-- Random synthetic identities and assertions, always rolled back. No emails/providers.
-- Author: Codex, 2026-10-02.
BEGIN;
DO $$
DECLARE primary_owner UUID:=gen_random_uuid(); other_owner UUID:=gen_random_uuid(); unconfirmed UUID:=gen_random_uuid();
 staff UUID:=gen_random_uuid(); failed UUID:=gen_random_uuid(); tag TEXT:='tst-'||gen_random_uuid()::TEXT;
 failure_tag TEXT:='tst-'||gen_random_uuid()::TEXT; first_result JSONB; retry JSONB; checklist JSONB;
 account UUID; other_account UUID; site UUID:=gen_random_uuid(); other_site UUID:=gen_random_uuid(); invoice UUID:=gen_random_uuid(); room UUID:=gen_random_uuid(); stay UUID:=gen_random_uuid();
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at) VALUES
 (primary_owner,gen_random_uuid()::TEXT||'@example.invalid',now(),jsonb_build_object('name','TEST ONLY owner','org_name','TEST ONLY business','business_tag',tag,'product','mess'),now(),now()),
 (other_owner,gen_random_uuid()::TEXT||'@example.invalid',now(),jsonb_build_object('name','TEST ONLY other','org_name','TEST ONLY other business','business_tag','tst-'||gen_random_uuid()::TEXT,'product','room_service'),now(),now()),
 (unconfirmed,gen_random_uuid()::TEXT||'@example.invalid',NULL,jsonb_build_object('business_tag','tst-'||gen_random_uuid()::TEXT),now(),now()),
 (staff,gen_random_uuid()::TEXT||'@example.invalid',now(),'{"staff_signup":true}',now(),now()),
 (failed,gen_random_uuid()::TEXT||'@example.invalid',now(),jsonb_build_object('name','TEST ONLY retry','org_name','TEST ONLY failed business','business_tag',failure_tag,'product','restaurant'),now(),now());
 first_result:=public.bootstrap_owner_workspace(primary_owner); account:=(first_result->>'org_id')::UUID;
 retry:=public.bootstrap_owner_workspace(primary_owner);
 ASSERT retry->>'org_id'=first_result->>'org_id' AND retry->>'created'='false','retry created another workspace';
 ASSERT (SELECT count(*) FROM public.organizations WHERE id=account AND owner_id=primary_owner AND approval_status='pending')=1,'owner/approval mismatch';
 ASSERT (SELECT count(*) FROM public.roles WHERE org_id=account)=6,'non-canonical or duplicate role set';
 ASSERT (SELECT count(*) FROM public.user_mess_roles WHERE user_id=primary_owner)=1,'duplicate owner grant';
 ASSERT (SELECT count(*) FROM public.owner_workspace_bootstraps WHERE auth_user_id=primary_owner)=1,'duplicate bootstrap receipt';
 ASSERT NOT EXISTS(SELECT 1 FROM public.messes WHERE org_id=account),'sample locations inserted';
 ASSERT NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=primary_owner AND is_super_admin),'automatic platform-admin promotion';
 ASSERT (SELECT status FROM public.saas_subscriptions WHERE org_id=account)='pending_approval','unearned access granted';
 BEGIN PERFORM public.bootstrap_owner_workspace(unconfirmed); RAISE EXCEPTION 'unconfirmed identity accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'VERIFIED_IDENTITY_REQUIRED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.bootstrap_owner_workspace(staff); RAISE EXCEPTION 'staff became owner';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'INVITATION_REQUIRED' THEN RAISE; END IF; END;
 UPDATE auth.users SET email_confirmed_at=now(),banned_until=now()+interval '1 day' WHERE id=unconfirmed;
 BEGIN PERFORM public.bootstrap_owner_workspace(unconfirmed); RAISE EXCEPTION 'banned identity accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'VERIFIED_IDENTITY_REQUIRED' THEN RAISE; END IF; END;
 UPDATE auth.users SET banned_until=NULL,deleted_at=now() WHERE id=unconfirmed;
 BEGIN PERFORM public.bootstrap_owner_workspace(unconfirmed); RAISE EXCEPTION 'deleted identity accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'VERIFIED_IDENTITY_REQUIRED' THEN RAISE; END IF; END;
 UPDATE auth.users SET raw_user_meta_data=jsonb_build_object('name','TEST ONLY conflict','org_name','TEST ONLY conflict','business_tag',tag,'product','mess') WHERE id=failed;
 BEGIN PERFORM public.bootstrap_owner_workspace(failed); RAISE EXCEPTION 'business tag hijacked';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BUSINESS_TAG_TAKEN' THEN RAISE; END IF; END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=failed),'failed bootstrap left a profile';
 UPDATE auth.users SET raw_user_meta_data=jsonb_build_object('name','TEST ONLY invalid','org_name','','business_tag',failure_tag,'product','mess') WHERE id=failed;
 BEGIN PERFORM public.bootstrap_owner_workspace(failed); RAISE EXCEPTION 'invalid metadata accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BUSINESS_SETUP_REQUIRED' THEN RAISE; END IF; END;
 UPDATE auth.users SET raw_user_meta_data=jsonb_build_object('name','TEST ONLY duplicate email','org_name','TEST ONLY failed business','business_tag',failure_tag,'product','restaurant') WHERE id=failed;
 -- Force a mid-transaction failure with an existing duplicate profile email, then retry after resolving it.
 INSERT INTO public.profiles(id,org_id,name,email) VALUES(gen_random_uuid(),account,'TEST ONLY conflict profile',(SELECT email FROM auth.users WHERE id=failed));
 BEGIN PERFORM public.bootstrap_owner_workspace(failed); RAISE EXCEPTION 'duplicate profile email unexpectedly accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.organizations WHERE business_tag=failure_tag),'partial business survived rollback';
 ASSERT NOT EXISTS(SELECT 1 FROM public.owner_workspace_bootstraps WHERE auth_user_id=failed),'failed transaction left receipt';
 UPDATE public.profiles SET email=NULL WHERE email=(SELECT email FROM auth.users WHERE id=failed);
 PERFORM public.bootstrap_owner_workspace(failed);
 ASSERT (SELECT count(*) FROM public.owner_workspace_bootstraps WHERE auth_user_id=failed)=1,'retry after write failure did not recover';
 other_account:=(public.bootstrap_owner_workspace(other_owner)->>'org_id')::UUID;
 ASSERT (SELECT type FROM public.organizations WHERE id=other_account)='restaurant','room-service initial product mapped incorrectly';
 INSERT INTO public.messes(id,org_id,name) VALUES(site,account,'TEST ONLY location A'),(other_site,other_account,'TEST ONLY location B');
 checklist:=public.location_closure_checklist(account,primary_owner,site);
 ASSERT checklist->>'canArchive'='false','empty discovery authorized unsafe archive';
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_each_text(checklist->'counts') WHERE value::BIGINT<>0),'empty checklist invented obligations';
 BEGIN PERFORM public.location_closure_checklist(account,other_owner,site); RAISE EXCEPTION 'foreign actor received obligations';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'OWNER_REQUIRED' THEN RAISE; END IF; END;
 BEGIN PERFORM public.location_closure_checklist(account,primary_owner,other_site); RAISE EXCEPTION 'foreign location received obligations';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'LOCATION_NOT_FOUND' THEN RAISE; END IF; END;
 INSERT INTO public.subscribers(mess_id,status,balance_credits) VALUES(site,'active',2),(other_site,'active',5);
 INSERT INTO public.invoices(id,mess_id,amount_due,status) VALUES(invoice,site,100,'paid');
 INSERT INTO public.payments(invoice_id,amount) VALUES(invoice,25);
 INSERT INTO public.pos_orders(mess_id,total_amount,payment_method,status) VALUES(site,100,'tab','completed');
 INSERT INTO public.restaurant_orders(mess_id,order_number,status,payment_status) VALUES(site,'TEST ONLY order','preparing','unpaid');
 INSERT INTO public.hotel_rooms(id,org_id,mess_id,room_number) VALUES(room,account,site,'TEST');
 INSERT INTO public.hotel_stays(id,org_id,room_id,guest_name,guest_token_hash,status,expires_at) VALUES(stay,account,room,'TEST ONLY guest',replace(gen_random_uuid()::TEXT,'-','')||replace(gen_random_uuid()::TEXT,'-',''),'active',now()+interval '1 day');
 INSERT INTO public.service_orders(org_id,mess_id,stay_id,status,total_paise,idempotency_key,request_items) VALUES(account,site,stay,'submitted',10000,gen_random_uuid(),'[]');
 INSERT INTO public.mess_inventory(mess_id,current_stock) VALUES(site,3);
 checklist:=public.location_closure_checklist(account,primary_owner,site);
 ASSERT checklist#>>'{counts,active_members}'='1','member or tenant count wrong';
 ASSERT checklist#>>'{counts,member_credit_balances}'='1','remaining credits omitted';
 ASSERT checklist#>>'{counts,invoice_balances}'='1','paid status hid outstanding receipt balance';
 ASSERT checklist#>>'{counts,unsettled_tabs}'='1','open tab omitted';
 ASSERT checklist#>>'{counts,active_stays}'='1','stay obligation omitted';
 ASSERT checklist#>>'{counts,room_folio_balances}'='1','unsettled folio omitted';
 ASSERT checklist#>>'{counts,open_service_orders}'='1','service order omitted';
 ASSERT checklist#>>'{counts,inventory_balances}'='1','inventory obligation omitted';
 ASSERT (SELECT is_active FROM public.messes WHERE id=site),'checklist changed operating state';
 ASSERT NOT has_function_privilege('anon','public.bootstrap_owner_workspace(uuid)','EXECUTE'),'anon may bootstrap arbitrary identity';
 ASSERT NOT has_function_privilege('authenticated','public.bootstrap_owner_workspace(uuid)','EXECUTE'),'browser may bootstrap arbitrary identity';
 ASSERT NOT has_function_privilege('authenticated','public.location_closure_checklist(uuid,uuid,uuid)','EXECUTE'),'browser may request arbitrary tenant obligations';
 ASSERT has_function_privilege('service_role','public.bootstrap_owner_workspace(uuid)','EXECUTE'),'authorized service RPC missing';
 ASSERT NOT has_table_privilege('authenticated','public.organizations','DELETE'),'client can cascade-delete a business';
 ASSERT NOT has_table_privilege('authenticated','public.messes','DELETE'),'client can cascade-delete a location';
 ASSERT NOT has_table_privilege('anon','public.profiles','DELETE'),'anonymous client can erase a profile';
END; $$;
ROLLBACK;
