-- Atomic, replay-safe verified-owner onboarding. Codex, 2026-10-02.
-- No location/customer fixtures, paid access, shared passwords or administrator promotion.
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS organizations_business_tag_unique ON public.organizations(business_tag) WHERE business_tag IS NOT NULL;
CREATE TABLE public.owner_workspace_bootstraps (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id),
 org_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id),
 initial_product TEXT NOT NULL CHECK(initial_product IN ('mess','restaurant','room_service')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),deleted_at TIMESTAMPTZ
);
ALTER TABLE public.owner_workspace_bootstraps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_workspace_bootstraps FROM anon,authenticated;
GRANT SELECT,INSERT ON public.owner_workspace_bootstraps TO service_role;
-- Browser roles cannot bypass closure safeguards through direct tenant/profile/location deletion.
REVOKE DELETE ON public.organizations,public.profiles,public.messes FROM PUBLIC,anon,authenticated;

/** The locked Auth identity serializes retries. Every following write commits or rolls back together. */
CREATE FUNCTION public.bootstrap_owner_workspace(p_auth_user UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE identity auth.users; member public.profiles; account public.organizations;
 business_name TEXT; owner_name TEXT; requested_tag TEXT; initial_product TEXT; business_type TEXT;
 owner_role UUID; role_definition JSONB;
BEGIN
 SELECT * INTO identity FROM auth.users WHERE id=p_auth_user FOR UPDATE;
 IF NOT FOUND OR identity.email IS NULL OR identity.email_confirmed_at IS NULL OR identity.deleted_at IS NOT NULL
   OR identity.banned_until>now() THEN RAISE EXCEPTION 'VERIFIED_IDENTITY_REQUIRED'; END IF;
 SELECT * INTO member FROM public.profiles WHERE id=p_auth_user;
 IF FOUND THEN
   IF member.org_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=member.org_id) THEN RAISE EXCEPTION 'WORKSPACE_REPAIR_REQUIRED'; END IF;
   RETURN jsonb_build_object('profile_id',member.id,'org_id',member.org_id,'created',false);
 END IF;
 IF identity.raw_user_meta_data->'staff_signup'='true'::JSONB THEN RAISE EXCEPTION 'INVITATION_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.owner_workspace_bootstraps WHERE auth_user_id=p_auth_user) THEN RAISE EXCEPTION 'WORKSPACE_REPAIR_REQUIRED'; END IF;
 owner_name:=trim(COALESCE(identity.raw_user_meta_data->>'name',split_part(identity.email,'@',1)));
 business_name:=trim(identity.raw_user_meta_data->>'org_name');
 requested_tag:=lower(trim(identity.raw_user_meta_data->>'business_tag'));
 initial_product:=COALESCE(identity.raw_user_meta_data->>'product',CASE WHEN identity.raw_user_meta_data->>'org_type'='restaurant' THEN 'restaurant' ELSE 'mess' END);
 business_type:=CASE WHEN initial_product='mess' THEN 'mess' ELSE 'restaurant' END;
 IF COALESCE(length(owner_name),0) NOT BETWEEN 1 AND 100 OR COALESCE(length(business_name),0) NOT BETWEEN 1 AND 160
   OR requested_tag IS NULL OR requested_tag!~'^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
   OR initial_product NOT IN ('mess','restaurant','room_service')
   OR COALESCE(length(identity.raw_user_meta_data->>'phone'),0)>20 THEN RAISE EXCEPTION 'BUSINESS_SETUP_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.organizations o WHERE o.business_tag=requested_tag) THEN RAISE EXCEPTION 'BUSINESS_TAG_TAKEN'; END IF;
 BEGIN
   INSERT INTO public.organizations(name,type,business_tag,approval_status)
   VALUES(business_name,business_type,requested_tag,'pending') RETURNING * INTO account;
 EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'BUSINESS_TAG_TAKEN'; END;
 INSERT INTO public.profiles(id,org_id,name,email,phone,language_pref,is_super_admin)
 VALUES(identity.id,account.id,owner_name,identity.email,NULLIF(trim(identity.raw_user_meta_data->>'phone'),''),'en',false)
 RETURNING * INTO member;
 UPDATE public.organizations SET owner_id=identity.id WHERE id=account.id;
 INSERT INTO public.saas_subscriptions(org_id,plan_name,status)
 VALUES(account.id,CASE WHEN identity.raw_user_meta_data->>'plan'='growth' THEN 'growth' ELSE 'starter' END,'pending_approval');
 FOR role_definition IN SELECT value FROM jsonb_array_elements('[
   {"name":"Owner","permissions":{"iam:*":true,"orders:*":true,"menu:*":true}},
   {"name":"admin","permissions":{"iam:*":true,"orders:*":true,"menu:*":true}},
   {"name":"manager","permissions":{"iam:AssignUser":true,"orders:*":true,"menu:*":true}},
   {"name":"chef","permissions":{"orders:TransitionKitchen":true,"menu:UpdateAvailability":true}},
   {"name":"staff","permissions":{"orders:TransitionFloor":true,"service:ReceiveAlerts":true}},
   {"name":"cashier","permissions":{"orders:TransitionBilling":true}}
 ]'::JSONB) LOOP
   INSERT INTO public.roles(org_id,name,permissions,is_system)
   VALUES(account.id,role_definition->>'name',role_definition->'permissions',true);
 END LOOP;
 SELECT id INTO owner_role FROM public.roles WHERE org_id=account.id AND name='Owner';
 INSERT INTO public.user_mess_roles(user_id,role_id,granted_by) VALUES(identity.id,owner_role,identity.id);
 INSERT INTO public.owner_workspace_bootstraps(auth_user_id,org_id,initial_product) VALUES(identity.id,account.id,initial_product);
 RETURN jsonb_build_object('profile_id',member.id,'org_id',account.id,'created',true);
END; $$;
REVOKE ALL ON FUNCTION public.bootstrap_owner_workspace(UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_owner_workspace(UUID) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
