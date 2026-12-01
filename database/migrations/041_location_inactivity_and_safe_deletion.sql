-- Migration: 041_location_inactivity_and_safe_deletion.sql
-- Enables temporary pause/resumption (is_active toggling) for business locations
-- and returns all locations (active and paused) to the workspace context.

-- 1. Update protect_location_lifecycle() trigger function
CREATE OR REPLACE FUNCTION public.protect_location_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.lifecycle_state<>'active' OR NEW.closing_at IS NOT NULL OR NEW.closing_by IS NOT NULL OR NEW.closing_event_id IS NOT NULL THEN
   RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
  END IF;
 ELSIF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
  RAISE EXCEPTION 'LOCATION_ORG_CANNOT_CHANGE';
 ELSIF OLD.lifecycle_state = 'archived' AND NEW.lifecycle_state <> 'archived' THEN
  RAISE EXCEPTION 'ARCHIVED_LOCATION_CANNOT_CHANGE';
 ELSIF ROW(NEW.lifecycle_state,NEW.closing_at,NEW.closing_by,NEW.closing_event_id)
       IS DISTINCT FROM ROW(OLD.lifecycle_state,OLD.closing_at,OLD.closing_by,OLD.closing_event_id) THEN
  IF OLD.lifecycle_state<>'active' OR NEW.lifecycle_state<>'closing' OR NOT EXISTS(
   SELECT 1 FROM public.location_lifecycle_events e WHERE e.id=NEW.closing_event_id AND e.org_id=NEW.org_id
    AND e.mess_id=NEW.id AND e.actor_id=NEW.closing_by AND e.created_at=NEW.closing_at
    AND e.from_state=OLD.lifecycle_state AND e.to_state=NEW.lifecycle_state
  ) THEN
   IF NOT (OLD.lifecycle_state='closing' AND NEW.lifecycle_state='archived' AND NOT NEW.is_active AND EXISTS(SELECT 1 FROM public.location_archive_receipts WHERE mess_id=NEW.id AND org_id=NEW.org_id)) THEN
    RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END; $$;

-- 2. Update get_my_profile_context() to include all locations (active and paused) for the organization
CREATE OR REPLACE FUNCTION public.get_my_profile_context()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_profile record;
    v_org record;
    v_sub record;
    v_roles jsonb;
    v_messes jsonb;
    v_is_owner boolean;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT id, org_id, name, email, phone, avatar_url, language_pref, created_at, is_super_admin
    INTO v_profile
    FROM profiles
    WHERE id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND';
    END IF;

    SELECT id, name, owner_id, type, approval_status, business_tag, created_at
    INTO v_org
    FROM organizations
    WHERE id = v_profile.org_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND';
    END IF;

    SELECT plan_name, status, current_period_end
    INTO v_sub
    FROM saas_subscriptions
    WHERE org_id = v_profile.org_id;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', umr.id,
                'user_id', umr.user_id,
                'mess_id', umr.mess_id,
                'role_id', umr.role_id,
                'granted_by', umr.granted_by,
                'granted_at', umr.granted_at,
                'role_name', r.name,
                'permissions', r.permissions
            )
        ),
        '[]'::jsonb
    )
    INTO v_roles
    FROM user_mess_roles umr
    LEFT JOIN roles r ON r.id = umr.role_id
    WHERE umr.user_id = v_user_id;

    v_is_owner := (v_org.owner_id = v_user_id);

    -- Load all messes of the organization (active and inactive) so owners and managers can see and manage them
    SELECT COALESCE(
        jsonb_agg(to_jsonb(m.*) ORDER BY m.name),
        '[]'::jsonb
    )
    INTO v_messes
    FROM messes m
    WHERE m.org_id = v_profile.org_id
      AND (
          v_is_owner
          OR EXISTS (
              SELECT 1 FROM user_mess_roles umr
              WHERE umr.user_id = v_user_id AND umr.mess_id = m.id
          )
      );

    RETURN jsonb_build_object(
        'user', jsonb_build_object(
            'id', v_profile.id,
            'email', v_profile.email,
            'phone', v_profile.phone
        ),
        'profile', jsonb_build_object(
            'id', v_profile.id,
            'org_id', v_profile.org_id,
            'name', v_profile.name,
            'email', v_profile.email,
            'phone', v_profile.phone,
            'avatar_url', v_profile.avatar_url,
            'language_pref', v_profile.language_pref,
            'created_at', v_profile.created_at,
            'is_super_admin', COALESCE(v_profile.is_super_admin, false)
        ),
        'organization', to_jsonb(v_org),
        'subscription', CASE WHEN v_sub.plan_name IS NOT NULL THEN to_jsonb(v_sub) ELSE null END,
        'roles', v_roles,
        'messes', v_messes
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_profile_context() TO authenticated;
NOTIFY pgrst, 'reload schema';
