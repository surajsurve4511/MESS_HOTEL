-- Synthetic administrator access transitions; all changes roll back, no emails or money.
-- Author: Codex, 2026-10-08. Requires 021, 029 and 030.
BEGIN;
DO $$
DECLARE admin_id UUID:=gen_random_uuid(); owner_id UUID:=gen_random_uuid(); other_id UUID:=gen_random_uuid();
 business_id UUID; admin_business UUID; other_business UUID; request_id UUID:=gen_random_uuid(); details JSONB; result JSONB; retry JSONB;
 baseline_subscription JSONB; next_key UUID:=gen_random_uuid(); directory JSONB; following JSONB; prefix TEXT:='td-'||replace(gen_random_uuid()::TEXT,'-','');
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at) VALUES
 (admin_id,admin_id::TEXT||'@example.invalid',now(),'{}',now(),now()),
 (owner_id,owner_id::TEXT||'@example.invalid',now(),'{}',now(),now()),
 (other_id,other_id::TEXT||'@example.invalid',now(),'{}',now(),now());
 FOR details IN SELECT jsonb_build_object('name','TEST ONLY owner','businessName','TEST ONLY admin access','businessTag','tst-'||identity::TEXT,
  'product','mess','phone','','timezone','Asia/Kolkata','billingEmail',identity::TEXT||'@example.invalid','identity',identity) FROM unnest(ARRAY[admin_id,owner_id,other_id]) identity LOOP
  result:=public.complete_owner_workspace_setup((details->>'identity')::UUID,details-'identity');
  IF details->>'identity'=admin_id::TEXT THEN admin_business:=(result->>'organizationId')::UUID;
  ELSIF details->>'identity'=owner_id::TEXT THEN business_id:=(result->>'organizationId')::UUID;
  ELSE other_business:=(result->>'organizationId')::UUID; END IF;
 END LOOP;
 UPDATE public.profiles SET is_super_admin=true WHERE id=admin_id;
 SELECT to_jsonb(s) INTO baseline_subscription FROM public.saas_subscriptions s WHERE org_id=business_id;
 details:=jsonb_build_object('key',request_id,'expectedStatus','pending','reason','TEST ONLY application reviewed');
 BEGIN PERFORM public.transition_business_access(owner_id,business_id,'approve',details);RAISE EXCEPTION 'owner granted platform approval';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'PLATFORM_ADMIN_REQUIRED' THEN RAISE;END IF;END;
 result:=public.transition_business_access(admin_id,business_id,'approve',details);
 ASSERT result->>'status'='active' AND result->>'previousStatus'='pending' AND result->>'replayed'='false','wrong approval result';
 ASSERT (SELECT count(*) FROM public.business_access_events WHERE org_id=business_id)=1,'missing audit';
 ASSERT (SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id=business_id)=baseline_subscription,'approval invented subscription/payment';
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=other_business)='pending','approval crossed businesses';
 retry:=public.transition_business_access(admin_id,business_id,'approve',details);
 ASSERT retry-'replayed'=result-'replayed' AND retry->>'replayed'='true','retry did not return original receipt';
 BEGIN PERFORM public.transition_business_access(admin_id,other_business,'approve',details);RAISE EXCEPTION 'same key crossed business';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE;END IF;END;
 BEGIN PERFORM public.transition_business_access(admin_id,business_id,'approve',details||'{"reason":"TEST ONLY different reason"}');RAISE EXCEPTION 'same key reason changed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'IDEMPOTENCY_CONFLICT' THEN RAISE;END IF;END;
 BEGIN PERFORM public.transition_business_access(admin_id,business_id,'suspend',details||jsonb_build_object('key',next_key));RAISE EXCEPTION 'stale state overwritten';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ACCESS_STATE_CHANGED' THEN RAISE;END IF;END;
 ASSERT NOT EXISTS(SELECT 1 FROM public.business_access_events WHERE request_key=next_key),'failed action left audit success';
 PERFORM public.transition_business_access(admin_id,business_id,'suspend',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','active'));
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=business_id)='suspended','suspension missing';
 retry:=public.transition_business_access(admin_id,business_id,'approve',details);
 ASSERT retry->>'status'='active','original receipt changed after another action';
 ASSERT (SELECT approval_status FROM public.organizations WHERE id=business_id)='suspended','retry reapproved suspended business';
 BEGIN PERFORM public.transition_business_access(admin_id,business_id,'approve',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','suspended'));RAISE EXCEPTION 'approval silently restored';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'INVALID_ACCESS_TRANSITION' THEN RAISE;END IF;END;
 PERFORM public.transition_business_access(admin_id,business_id,'restore',details||jsonb_build_object('key',gen_random_uuid(),'expectedStatus','suspended'));
 ASSERT (SELECT to_jsonb(s) FROM public.saas_subscriptions s WHERE org_id=business_id)=baseline_subscription,'restore changed paid period';
 ASSERT (SELECT count(*) FROM public.business_access_events WHERE org_id=business_id)=3,'retry/transition audit count wrong';
 -- More than the former 200-row cap; all directory fixtures share only synthetic contact records.
 INSERT INTO public.organizations(name,type,business_tag,owner_id,approval_status,created_at)
 SELECT prefix||'-'||sequence::TEXT,'mess',prefix||'-'||sequence::TEXT,owner_id,
  CASE WHEN sequence<=210 THEN 'pending' ELSE 'active' END,now() FROM generate_series(1,251) sequence;
 directory:=public.admin_business_directory(admin_id,prefix,'all',1,25);
 following:=public.admin_business_directory(admin_id,prefix,'all',2,25);
 ASSERT directory->>'total'='251' AND directory#>>'{counts,all}'='251' AND directory#>>'{counts,pending}'='210','directory counted only one page';
 ASSERT jsonb_array_length(directory->'clients')=25 AND jsonb_array_length(following->'clients')=25,'directory pagination wrong';
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(directory->'clients') first_page JOIN jsonb_array_elements(following->'clients') second_page
  ON first_page->>'id'=second_page->>'id'),'equal-time pages duplicate businesses';
 directory:=public.admin_business_directory(admin_id,prefix,'active',1,25);
 ASSERT directory->>'total'='41' AND directory#>>'{counts,pending}'='210','status filter corrupted search-wide totals';
 directory:=public.admin_business_directory(admin_id,prefix,'pending',9,25);
 ASSERT jsonb_array_length(directory->'clients')=10,'final pending page omitted records above 200';
 ASSERT (public.admin_business_directory(admin_id,prefix,'all',20,25))->'clients'='[]'::JSONB,'out-of-range page not empty';
 ASSERT (public.admin_business_directory(admin_id,prefix||'_%''','all',1,25))->>'total'='0','search interpreted SQL/wildcard syntax';
 BEGIN PERFORM public.admin_business_directory(owner_id,prefix,'all',1,25);RAISE EXCEPTION 'owner read platform directory';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'PLATFORM_ADMIN_REQUIRED' THEN RAISE;END IF;END;
 BEGIN UPDATE public.business_access_events SET reason='TEST ONLY rewritten reason' WHERE org_id=business_id;RAISE EXCEPTION 'audit changed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ACCESS_AUDIT_IMMUTABLE' THEN RAISE;END IF;END;
 BEGIN DELETE FROM public.business_access_events WHERE org_id=business_id;RAISE EXCEPTION 'audit deleted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ACCESS_AUDIT_IMMUTABLE' THEN RAISE;END IF;END;
 UPDATE public.profiles SET is_super_admin=false WHERE id=admin_id;
 BEGIN PERFORM public.transition_business_access(admin_id,business_id,'approve',details);RAISE EXCEPTION 'revoked administrator replayed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'PLATFORM_ADMIN_REQUIRED' THEN RAISE;END IF;END;
 UPDATE public.profiles SET is_super_admin=true WHERE id=admin_id;
 UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id=admin_id;
 BEGIN PERFORM public.transition_business_access(admin_id,business_id,'approve',details);RAISE EXCEPTION 'banned administrator replayed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'VERIFIED_IDENTITY_REQUIRED' THEN RAISE;END IF;END;
 ASSERT NOT has_function_privilege('anon','public.transition_business_access(uuid,uuid,text,jsonb)','EXECUTE'),'anonymous access RPC';
 ASSERT NOT has_function_privilege('authenticated','public.transition_business_access(uuid,uuid,text,jsonb)','EXECUTE'),'browser arbitrary actor RPC';
 ASSERT NOT has_table_privilege('authenticated','public.business_access_events','SELECT'),'browser audit read';
 ASSERT NOT has_function_privilege('authenticated','public.admin_business_directory(uuid,text,text,integer,integer)','EXECUTE'),'browser platform directory RPC';
 ASSERT NOT has_table_privilege('service_role','public.business_access_events','INSERT'),'uncontrolled audit insertion';
 ASSERT NOT has_table_privilege('service_role','public.business_access_events','UPDATE'),'uncontrolled audit update';
 ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='public.business_access_events'::REGCLASS),'audit RLS disabled';
END; $$;
ROLLBACK;
