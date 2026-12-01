-- Review legacy/new applications; never persist fixtures or call an external provider.
-- Author: Codex, 2026-10-08. Requires installed 021, 029, 030 and candidate/installed 031.
BEGIN;
DO $$
DECLARE actor UUID:=gen_random_uuid(); owner UUID:=gen_random_uuid(); business UUID; result JSONB; original JSONB;
 details JSONB; request_id UUID:=gen_random_uuid(); baseline JSONB; prefix TEXT:='rj-'||replace(gen_random_uuid()::TEXT,'-','');
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at) VALUES
 (actor,actor::TEXT||'@example.invalid',now(),'{}',now(),now()),(owner,owner::TEXT||'@example.invalid',now(),'{}',now(),now());
 details:=jsonb_build_object('name','TEST ONLY applicant','businessName',prefix,'businessTag',prefix,
  'product','mess','phone','','timezone','Asia/Kolkata','billingEmail',owner::TEXT||'@example.invalid');
 business:=(public.complete_owner_workspace_setup(owner,details)->>'organizationId')::UUID;
 PERFORM public.complete_owner_workspace_setup(actor,details||jsonb_build_object('businessTag',prefix||'-a','billingEmail',actor::TEXT||'@example.invalid'));
 UPDATE public.profiles SET is_super_admin=true WHERE id=actor;
 SELECT to_jsonb(s) INTO baseline FROM public.saas_subscriptions s WHERE org_id=business;
 -- Represent a preserved legacy application explicitly; migration itself never rewrites this status.
 UPDATE public.organizations SET approval_status='pending_approval' WHERE id=business;
 details:=jsonb_build_object('key',request_id,'expectedStatus','pending_approval','reason','TEST ONLY declined incomplete application');
 BEGIN PERFORM public.transition_business_access(owner,business,'reject',details); RAISE EXCEPTION 'owner rejected application';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'PLATFORM_ADMIN_REQUIRED' THEN RAISE; END IF; END;
 original:=public.transition_business_access(actor,business,'reject',details);
 ASSERT original->>'status'='rejected' AND original->>'previousStatus'='pending_approval','legacy rejection lost reviewed state';
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=business)='rejected','rejection did not deny business';
 ASSERT (SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id=business)=baseline,'rejection changed subscription';
 ASSERT (public.admin_business_directory(actor,prefix,'rejected',1,25))#>>'{counts,rejected}'='1','rejected count missing';
 ASSERT (public.admin_business_directory(actor,prefix,'pending_approval',1,25))->>'total'='0','legacy filter retained rejected application';
 result:=public.transition_business_access(actor,business,'reject',details);
 ASSERT result-'replayed'=original-'replayed' AND result->>'replayed'='true','reject replay not original';
 PERFORM public.transition_business_access(actor,business,'restore',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','rejected','reason','TEST ONLY re-reviewed application accepted'));
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=business)='active','reviewed rejection restoration failed';
 PERFORM public.transition_business_access(actor,business,'reject',details);
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=business)='active','old rejection retry rejected restored application';
 BEGIN PERFORM public.transition_business_access(actor,business,'reject',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','active')); RAISE EXCEPTION 'active business rejected';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'INVALID_ACCESS_TRANSITION' THEN RAISE; END IF; END;
 ASSERT (SELECT count(*) FROM public.business_access_events WHERE org_id=business)=2,'invalid/replayed rejection appended success';
 BEGIN PERFORM public.transition_business_access(actor,business,'restore',details||jsonb_build_object('key',request_id,'expectedStatus','rejected')); RAISE EXCEPTION 'reject key reused for restoration';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF; END;
 ASSERT (SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id=business)=baseline,'restoration invented paid period/trial';
 -- New and legacy pending applications each accept only the explicit reviewed action.
 UPDATE public.organizations SET approval_status='pending' WHERE id=business;
 PERFORM public.transition_business_access(actor,business,'reject',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','pending'));
 UPDATE public.organizations SET approval_status='pending_approval' WHERE id=business;
 ASSERT (public.admin_business_directory(actor,prefix,'pending_approval',1,25))#>>'{counts,pending_approval}'='1','legacy pending count missing';
 PERFORM public.transition_business_access(actor,business,'approve',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','pending_approval'));
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=business)='active','legacy application cannot approve';
 ASSERT (SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id=business)=baseline,'legacy approval changed financial period';
 ASSERT NOT has_function_privilege('authenticated','public.transition_business_access(uuid,uuid,text,jsonb)','EXECUTE'),'replacement exposed arbitrary actors to browsers';
 ASSERT NOT has_function_privilege('authenticated','public.admin_business_directory(uuid,text,text,integer,integer)','EXECUTE'),'replacement exposed platform directory';
 BEGIN DELETE FROM public.business_access_events WHERE org_id=business; RAISE EXCEPTION 'forward migration lost immutable audit';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ACCESS_AUDIT_IMMUTABLE' THEN RAISE; END IF; END;
END; $$;
ROLLBACK;
