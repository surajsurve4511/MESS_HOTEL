-- Migration: 040_supabase_client_access.sql
-- Enables direct Supabase client SDK access for profile and workspace context
-- Ensures web clients can query user and organization context reliably via Supabase.

-- 1. get_my_profile_context(): Atomic RPC returning full authenticated workspace context
CREATE OR REPLACE FUNCTION get_my_profile_context()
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

    SELECT COALESCE(
        jsonb_agg(to_jsonb(m.*) ORDER BY m.name),
        '[]'::jsonb
    )
    INTO v_messes
    FROM messes m
    WHERE m.org_id = v_profile.org_id
      AND m.is_active = true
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

GRANT EXECUTE ON FUNCTION get_my_profile_context() TO authenticated;

-- 2. RLS policies for direct table reads by authenticated users
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'organizations' AND policyname = 'Users can read own organization'
    ) THEN
        CREATE POLICY "Users can read own organization"
        ON organizations FOR SELECT
        TO authenticated
        USING (id = (SELECT org_id FROM profiles WHERE id = auth.uid()));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'user_mess_roles' AND policyname = 'Users can read own roles'
    ) THEN
        CREATE POLICY "Users can read own roles"
        ON user_mess_roles FOR SELECT
        TO authenticated
        USING (user_id = auth.uid());
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'roles' AND policyname = 'Users can read roles'
    ) THEN
        CREATE POLICY "Users can read roles"
        ON roles FOR SELECT
        TO authenticated
        USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'messes' AND policyname = 'Users can read own org messes'
    ) THEN
        CREATE POLICY "Users can read own org messes"
        ON messes FOR SELECT
        TO authenticated
        USING (org_id = (SELECT org_id FROM profiles WHERE id = auth.uid()));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can update own profile'
    ) THEN
        CREATE POLICY "Users can update own profile"
        ON profiles FOR UPDATE
        TO authenticated
        USING (auth.uid() = id)
        WITH CHECK (auth.uid() = id);
    END IF;
END $$;
