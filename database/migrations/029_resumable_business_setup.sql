-- One-time, verified-owner setup recovery with billing/timezone snapshot.
-- Author: Codex, 2026-10-08. Requires 021; leaves existing business/financial records intact.
BEGIN;
CREATE TABLE public.organization_setup_settings (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id),
 created_by UUID NOT NULL REFERENCES public.profiles(id),
 timezone TEXT NOT NULL CHECK(timezone IN ('Asia/Kolkata','UTC')),
 billing_email TEXT NOT NULL CHECK(length(billing_email) BETWEEN 3 AND 254),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_organization_setup_settings_created_by ON public.organization_setup_settings(created_by);
ALTER TABLE public.organization_setup_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_setup_settings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.organization_setup_settings TO service_role;

-- Auth UUID is the durable one-time request identity; retry never changes established terms.
CREATE FUNCTION public.complete_owner_workspace_setup(p_auth_user UUID,p_details JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE identity auth.users; member public.profiles; result JSONB; settings public.organization_setup_settings;
 setup_owner_name TEXT; setup_business_name TEXT; setup_tag TEXT; setup_product TEXT; setup_phone TEXT; setup_zone TEXT; setup_billing_email TEXT;
BEGIN
 SELECT * INTO identity FROM auth.users WHERE id=p_auth_user FOR UPDATE;
 IF NOT FOUND OR identity.email IS NULL OR identity.email_confirmed_at IS NULL OR identity.deleted_at IS NOT NULL
   OR identity.banned_until>now() THEN RAISE EXCEPTION 'VERIFIED_IDENTITY_REQUIRED'; END IF;
 IF jsonb_typeof(p_details) IS DISTINCT FROM 'object'
   OR p_details-ARRAY['name','businessName','businessTag','product','phone','timezone','billingEmail']<>'{}'::JSONB
   OR EXISTS(SELECT 1 FROM jsonb_each(p_details) x WHERE jsonb_typeof(x.value) IS DISTINCT FROM 'string')
   THEN RAISE EXCEPTION 'BUSINESS_SETUP_REQUIRED'; END IF;
 setup_owner_name:=trim(p_details->>'name');setup_business_name:=trim(p_details->>'businessName');setup_tag:=p_details->>'businessTag';
 setup_product:=p_details->>'product';setup_phone:=trim(p_details->>'phone');setup_zone:=p_details->>'timezone';setup_billing_email:=trim(p_details->>'billingEmail');
 IF COALESCE(length(setup_owner_name),0) NOT BETWEEN 1 AND 100 OR COALESCE(length(setup_business_name),0) NOT BETWEEN 1 AND 160
   OR setup_tag IS NULL OR setup_tag!~'^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' OR setup_product IS NULL OR setup_product NOT IN ('mess','restaurant','room_service')
   OR setup_phone IS NULL OR length(setup_phone)>20 OR setup_zone IS NULL OR setup_zone NOT IN ('Asia/Kolkata','UTC')
   OR setup_billing_email IS NULL OR length(setup_billing_email)>254 OR setup_billing_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
   THEN RAISE EXCEPTION 'BUSINESS_SETUP_REQUIRED'; END IF;
 SELECT * INTO member FROM public.profiles WHERE id=p_auth_user;
 IF FOUND THEN
   IF member.org_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=member.org_id) THEN RAISE EXCEPTION 'WORKSPACE_REPAIR_REQUIRED'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=member.org_id AND owner_id=p_auth_user) THEN RAISE EXCEPTION 'MEMBERSHIP_ALREADY_ATTACHED'; END IF;
   result:=jsonb_build_object('profile_id',member.id,'org_id',member.org_id,'created',false);
 ELSE
   IF identity.raw_user_meta_data->'staff_signup'='true'::JSONB THEN RAISE EXCEPTION 'INVITATION_REQUIRED'; END IF;
   IF EXISTS(SELECT 1 FROM public.profiles WHERE email=identity.email AND id<>p_auth_user) THEN RAISE EXCEPTION 'DIRECTORY_IDENTITY_CONFLICT'; END IF;
   UPDATE auth.users SET raw_user_meta_data=COALESCE(raw_user_meta_data,'{}'::JSONB)||jsonb_build_object(
     'name',setup_owner_name,'org_name',setup_business_name,'business_tag',setup_tag,'product',setup_product,'phone',setup_phone),updated_at=now() WHERE id=p_auth_user;
   result:=public.bootstrap_owner_workspace(p_auth_user);
 END IF;
 INSERT INTO public.organization_setup_settings(org_id,created_by,timezone,billing_email)
 VALUES((result->>'org_id')::UUID,p_auth_user,setup_zone,setup_billing_email) ON CONFLICT(org_id) DO NOTHING;
 SELECT * INTO settings FROM public.organization_setup_settings WHERE org_id=(result->>'org_id')::UUID;
 RETURN jsonb_build_object('profileId',p_auth_user,'organizationId',result->>'org_id','created',result->'created',
   'settings',jsonb_build_object('timezone',settings.timezone,'billingEmail',settings.billing_email));
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'DIRECTORY_IDENTITY_CONFLICT';
END; $$;
REVOKE ALL ON FUNCTION public.complete_owner_workspace_setup(UUID,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_owner_workspace_setup(UUID,JSONB) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
