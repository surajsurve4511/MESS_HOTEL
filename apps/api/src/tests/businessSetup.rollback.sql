-- Verified owner setup recovery: synthetic identities and changes always roll back.
-- Author: Codex, 2026-10-08. Never calls email or payment providers.
BEGIN;
DO $$
DECLARE actor UUID:=gen_random_uuid(); other UUID:=gen_random_uuid(); staff UUID:=gen_random_uuid(); unconfirmed UUID:=gen_random_uuid();
 directory UUID:=gen_random_uuid(); conflicting UUID:=gen_random_uuid(); broken UUID:=gen_random_uuid();
 details JSONB; saved JSONB; replay JSONB; other_saved JSONB; initial_meta JSONB;
 tag TEXT:='tst-'||gen_random_uuid()::TEXT; other_tag TEXT:='tst-'||gen_random_uuid()::TEXT;
 account UUID; other_account UUID;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at) VALUES
 (actor,actor::TEXT||'@example.invalid',now(),'{}',now(),now()),(other,other::TEXT||'@example.invalid',now(),'{}',now(),now()),
 (staff,staff::TEXT||'@example.invalid',now(),'{"staff_signup":true}',now(),now()),
 (unconfirmed,unconfirmed::TEXT||'@example.invalid',NULL,'{}',now(),now()),
 (directory,directory::TEXT||'@example.invalid',now(),'{}',now(),now()),
 (conflicting,conflicting::TEXT||'@example.invalid',now(),'{}',now(),now()),(broken,broken::TEXT||'@example.invalid',now(),'{}',now(),now());
 details:=jsonb_build_object('name','TEST ONLY owner','businessName','TEST ONLY business','businessTag',tag,
   'product','mess','phone','','timezone','Asia/Kolkata','billingEmail',actor::TEXT||'@example.invalid');
 saved:=public.complete_owner_workspace_setup(actor,details);account:=(saved->>'organizationId')::UUID;
 ASSERT saved->>'created'='true' AND saved->>'profileId'=actor::TEXT,'wrong setup result';
 ASSERT (SELECT count(*) FROM public.roles WHERE org_id=account)=6,'owner roles missing/duplicated';
 ASSERT (SELECT count(*) FROM public.user_mess_roles WHERE user_id=actor)=1,'owner grant missing/duplicated';
 ASSERT NOT EXISTS(SELECT 1 FROM public.messes WHERE org_id=account),'setup created sample locations';
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=account)='pending','setup approved the business';
 ASSERT (SELECT status FROM public.saas_subscriptions WHERE org_id=account)='pending_approval','setup granted product access';
 ASSERT NOT (SELECT is_super_admin FROM public.profiles WHERE id=actor),'setup granted platform authority';
 replay:=public.complete_owner_workspace_setup(actor,details||'{"businessName":"TEST ONLY changed","timezone":"UTC","billingEmail":"changed@example.invalid"}'::JSONB);
 ASSERT replay->>'created'='false' AND replay->>'organizationId'=account::TEXT,'retry created a different business';
 ASSERT replay#>>'{settings,timezone}'='Asia/Kolkata' AND replay#>>'{settings,billingEmail}'=actor::TEXT||'@example.invalid','retry rewrote purchased setup snapshot';
 ASSERT (SELECT name FROM public.organizations WHERE id=account)='TEST ONLY business','retry renamed established organization';
 BEGIN PERFORM public.complete_owner_workspace_setup(unconfirmed,details);RAISE EXCEPTION 'unconfirmed setup accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'VERIFIED_IDENTITY_REQUIRED' THEN RAISE;END IF;END;
 BEGIN PERFORM public.complete_owner_workspace_setup(staff,details);RAISE EXCEPTION 'staff signup became owner';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'INVITATION_REQUIRED' THEN RAISE;END IF;END;
 initial_meta:=(SELECT raw_user_meta_data FROM auth.users WHERE id=other);
 BEGIN PERFORM public.complete_owner_workspace_setup(other,details);RAISE EXCEPTION 'business tag takeover accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BUSINESS_TAG_TAKEN' THEN RAISE;END IF;END;
 ASSERT (SELECT raw_user_meta_data FROM auth.users WHERE id=other)=initial_meta,'failed setup left changed metadata';
 ASSERT NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=other),'failed setup left membership';
 other_saved:=public.complete_owner_workspace_setup(other,details||jsonb_build_object('businessTag',other_tag,'product','room_service','billingEmail',other::TEXT||'@example.invalid'));
 other_account:=(other_saved->>'organizationId')::UUID;
 ASSERT account<>other_account,'different owners merged';
 ASSERT (SELECT initial_product FROM public.owner_workspace_bootstraps WHERE auth_user_id=other)='room_service','product selection not retained';
 INSERT INTO public.profiles(id,org_id,name,email) VALUES(directory,other_account,'TEST ONLY member',conflicting::TEXT||'@example.invalid');
 BEGIN PERFORM public.complete_owner_workspace_setup(conflicting,details||jsonb_build_object('businessTag','tst-'||gen_random_uuid()::TEXT));RAISE EXCEPTION 'directory identity merged';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'DIRECTORY_IDENTITY_CONFLICT' THEN RAISE;END IF;END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=conflicting),'conflicting identity provisioned';
 BEGIN PERFORM public.complete_owner_workspace_setup(directory,details);RAISE EXCEPTION 'staff moved businesses';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'MEMBERSHIP_ALREADY_ATTACHED' THEN RAISE;END IF;END;
 ASSERT (SELECT org_id FROM public.profiles WHERE id=directory)=other_account,'staff membership moved';
 INSERT INTO public.profiles(id,org_id,name,email) VALUES(broken,NULL,'TEST ONLY incomplete',broken::TEXT||'@example.invalid');
 BEGIN PERFORM public.complete_owner_workspace_setup(broken,details);RAISE EXCEPTION 'broken profile recreated';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'WORKSPACE_REPAIR_REQUIRED' THEN RAISE;END IF;END;
 BEGIN PERFORM public.complete_owner_workspace_setup(actor,details||'{"is_super_admin":true}'::JSONB);RAISE EXCEPTION 'unexpected authority input accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BUSINESS_SETUP_REQUIRED' THEN RAISE;END IF;END;
 BEGIN PERFORM public.complete_owner_workspace_setup(actor,details||'{"timezone":"invalid"}'::JSONB);RAISE EXCEPTION 'invalid zone accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BUSINESS_SETUP_REQUIRED' THEN RAISE;END IF;END;
 ASSERT NOT has_function_privilege('anon','public.complete_owner_workspace_setup(uuid,jsonb)','EXECUTE'),'anonymous setup RPC access';
 ASSERT NOT has_function_privilege('authenticated','public.complete_owner_workspace_setup(uuid,jsonb)','EXECUTE'),'browser arbitrary-actor setup RPC access';
 ASSERT has_function_privilege('service_role','public.complete_owner_workspace_setup(uuid,jsonb)','EXECUTE'),'server setup permission missing';
 ASSERT NOT has_table_privilege('authenticated','public.organization_setup_settings','SELECT'),'direct settings read';
 ASSERT NOT has_table_privilege('service_role','public.organization_setup_settings','UPDATE'),'uncontrolled settings rewrite';
 ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='public.organization_setup_settings'::REGCLASS),'settings RLS disabled';
END; $$;
ROLLBACK;
