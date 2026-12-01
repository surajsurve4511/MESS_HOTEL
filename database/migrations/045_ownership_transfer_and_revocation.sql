-- Ownership transfer, role revocation and sole-owner protection. Antigravity, 2026-11-23.
-- IMP-02: Implements the missing transfer_business_ownership RPC, revoke_team_role RPC,
-- and strengthens sole-owner safety (cannot remove owner's profile from the org).
BEGIN;

----------------------------------------------------------------------
-- 1. Sole-owner protection: prevent deleting the owner's profile
----------------------------------------------------------------------
-- The owner's profile row must never be deleted while they own the business.
-- This trigger fires BEFORE DELETE on profiles and raises if the row is the
-- current owner of any organization.
CREATE OR REPLACE FUNCTION public.protect_owner_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM organizations WHERE owner_id=OLD.id) THEN
    RAISE EXCEPTION 'OWNER_PROFILE_PROTECTED';
  END IF;
  RETURN OLD;
END; $$;

DROP TRIGGER IF EXISTS trg_protect_owner_profile ON public.profiles;
CREATE TRIGGER trg_protect_owner_profile
  BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_owner_profile();

----------------------------------------------------------------------
-- 2. Revoke all roles at a location for a staff member
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_team_role(
  p_org UUID, p_actor UUID, p_subject UUID, p_mess UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  account organizations;
  old_roles JSONB;
BEGIN
  -- Only the owner can revoke roles
  SELECT * INTO account FROM organizations WHERE id=p_org FOR UPDATE;
  IF NOT FOUND OR account.owner_id IS DISTINCT FROM p_actor THEN
    RAISE EXCEPTION 'OWNER_REQUIRED';
  END IF;

  -- Cannot revoke roles from the owner themselves
  IF p_subject = account.owner_id THEN
    RAISE EXCEPTION 'OWNER_ROLE_PROTECTED';
  END IF;

  -- Subject must belong to this org
  PERFORM 1 FROM profiles WHERE id=p_subject AND org_id=p_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MEMBER_NOT_FOUND';
  END IF;

  -- Location must belong to this org
  PERFORM 1 FROM messes WHERE id=p_mess AND org_id=p_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LOCATION_NOT_FOUND';
  END IF;

  -- Record previous roles before removal
  SELECT COALESCE(jsonb_agg(role_id ORDER BY role_id), '[]'::JSONB) INTO old_roles
    FROM user_mess_roles WHERE user_id=p_subject AND mess_id=p_mess;

  IF old_roles = '[]'::JSONB THEN
    RETURN jsonb_build_object('unchanged', true, 'reason', 'NO_ROLES_AT_LOCATION');
  END IF;

  -- Remove all grants at this location
  DELETE FROM user_mess_roles WHERE user_id=p_subject AND mess_id=p_mess;

  -- Audit: record with a null role_id to indicate revocation
  INSERT INTO team_role_events(org_id, actor_id, subject_id, mess_id, role_id, previous_role_ids)
    SELECT p_org, p_actor, p_subject, p_mess, r.id, old_roles
    FROM unnest(ARRAY(SELECT (j.value)::UUID FROM jsonb_array_elements_text(old_roles) j)) AS r(id)
    LIMIT 1;
  -- If no previous roles existed as valid UUIDs, record with the first available role
  IF NOT FOUND THEN
    INSERT INTO team_role_events(org_id, actor_id, subject_id, mess_id, role_id, previous_role_ids)
      VALUES(p_org, p_actor, p_subject, p_mess,
        (SELECT id FROM roles WHERE org_id=p_org OR (org_id IS NULL AND is_system) LIMIT 1),
        old_roles);
  END IF;

  RETURN jsonb_build_object('revoked', true, 'previousRoles', old_roles);
END; $$;

REVOKE ALL ON FUNCTION public.revoke_team_role(UUID,UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_team_role(UUID,UUID,UUID,UUID) TO service_role;

----------------------------------------------------------------------
-- 3. Ownership transfer: atomically transfer business ownership
----------------------------------------------------------------------
-- Requires:
--   - Current owner initiates (p_actor = current owner_id)
--   - New owner must be an existing profile in the same org
--   - New owner must have at least one location role (proves they are staff)
--   - Transfer is recorded in team_role_events audit trail
--   - The old owner retains their profile but loses implicit authority
CREATE OR REPLACE FUNCTION public.transfer_business_ownership(
  p_org UUID, p_actor UUID, p_new_owner UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  account organizations;
  new_owner_profile profiles;
  has_role BOOLEAN;
BEGIN
  -- Lock and verify current ownership
  SELECT * INTO account FROM organizations WHERE id=p_org FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND';
  END IF;
  IF account.owner_id IS DISTINCT FROM p_actor THEN
    RAISE EXCEPTION 'OWNER_REQUIRED';
  END IF;

  -- Cannot transfer to self
  IF p_new_owner = p_actor THEN
    RAISE EXCEPTION 'TRANSFER_TO_SELF';
  END IF;

  -- New owner must exist in the same org
  SELECT * INTO new_owner_profile FROM profiles
    WHERE id=p_new_owner AND org_id=p_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MEMBER_NOT_FOUND';
  END IF;

  -- New owner must have at least one operating role at any location
  SELECT EXISTS(
    SELECT 1 FROM user_mess_roles umr
    JOIN messes m ON m.id=umr.mess_id AND m.org_id=p_org
    JOIN roles r ON r.id=umr.role_id
    WHERE umr.user_id=p_new_owner
      AND (r.org_id=p_org OR (r.org_id IS NULL AND r.is_system=true))
      AND lower(trim(r.name)) NOT IN ('', 'subscriber', 'member', 'customer')
  ) INTO has_role;

  IF NOT has_role THEN
    RAISE EXCEPTION 'TRANSFER_REQUIRES_ACTIVE_ROLE';
  END IF;

  -- Execute transfer
  UPDATE organizations SET owner_id=p_new_owner, updated_at=now() WHERE id=p_org;

  -- Audit the transfer event: actor=old owner, subject=new owner
  INSERT INTO team_role_events(org_id, actor_id, subject_id, mess_id, role_id, previous_role_ids)
    VALUES(p_org, p_actor, p_new_owner,
      -- Use the first location where new owner has a role
      (SELECT umr.mess_id FROM user_mess_roles umr
       JOIN messes m ON m.id=umr.mess_id AND m.org_id=p_org
       WHERE umr.user_id=p_new_owner LIMIT 1),
      -- Use the first role of the new owner
      (SELECT umr.role_id FROM user_mess_roles umr
       JOIN messes m ON m.id=umr.mess_id AND m.org_id=p_org
       WHERE umr.user_id=p_new_owner LIMIT 1),
      jsonb_build_object('transfer', true, 'previousOwner', p_actor::TEXT, 'newOwner', p_new_owner::TEXT));

  RETURN jsonb_build_object(
    'transferred', true,
    'previousOwner', p_actor,
    'newOwner', p_new_owner,
    'organizationId', p_org
  );
END; $$;

REVOKE ALL ON FUNCTION public.transfer_business_ownership(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_business_ownership(UUID,UUID,UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
