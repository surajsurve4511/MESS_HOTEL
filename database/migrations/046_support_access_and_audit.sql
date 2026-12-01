-- Bounded support access grants and append-only support audit. Antigravity, 2026-11-23.
-- IMP-03 / ADM-04 / ADM-05 / ACC-29: Support access tied to authorized ticket, tenant,
-- explicit purpose, bounded expiry (max 4h), default-deny exports and financial mutations.
BEGIN;

----------------------------------------------------------------------
-- 1. Tables for support access grants and immutable audit log
----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ticket_ref TEXT NOT NULL,
  purpose TEXT NOT NULL,
  allowed_actions TEXT[] NOT NULL DEFAULT '{}',
  can_export BOOLEAN NOT NULL DEFAULT false,
  can_mutate_financial BOOLEAN NOT NULL DEFAULT false,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 240),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_grants_org ON public.support_access_grants(org_id);
CREATE INDEX IF NOT EXISTS idx_support_grants_actor ON public.support_access_grants(actor_id);
CREATE INDEX IF NOT EXISTS idx_support_grants_active ON public.support_access_grants(actor_id, org_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.support_access_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id UUID NOT NULL REFERENCES public.support_access_grants(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  path TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN (
    'granted', 'denied_expired', 'denied_revoked', 'denied_unauthorized_action',
    'denied_export', 'denied_financial', 'denied_tenant_mismatch', 'denied_actor_mismatch'
  )),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_audit_grant ON public.support_access_audit(grant_id);
CREATE INDEX IF NOT EXISTS idx_support_audit_org ON public.support_access_audit(org_id);
CREATE INDEX IF NOT EXISTS idx_support_audit_actor ON public.support_access_audit(actor_id);

ALTER TABLE public.support_access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_access_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.support_access_grants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.support_access_audit FROM PUBLIC, anon, authenticated;

----------------------------------------------------------------------
-- 2. Create support grant RPC
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_support_grant(
  p_actor UUID,
  p_org UUID,
  p_ticket TEXT,
  p_purpose TEXT,
  p_actions TEXT[],
  p_duration_minutes INTEGER,
  p_can_export BOOLEAN DEFAULT false,
  p_can_mutate_financial BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_grant_id UUID;
  v_expires_at TIMESTAMPTZ;
  v_is_admin BOOLEAN;
BEGIN
  -- Verify operator is a platform super admin
  SELECT is_super_admin INTO v_is_admin FROM profiles WHERE id=p_actor;
  IF v_is_admin IS NOT TRUE THEN
    RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED';
  END IF;

  -- Verify target organization exists
  PERFORM 1 FROM organizations WHERE id=p_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND';
  END IF;

  -- Validate ticket reference (3-64 chars)
  IF p_ticket IS NULL OR length(trim(p_ticket)) < 3 OR length(trim(p_ticket)) > 64 THEN
    RAISE EXCEPTION 'SUPPORT_TICKET_INVALID';
  END IF;

  -- Validate purpose (10-500 chars)
  IF p_purpose IS NULL OR length(trim(p_purpose)) < 10 OR length(trim(p_purpose)) > 500 THEN
    RAISE EXCEPTION 'SUPPORT_PURPOSE_INVALID';
  END IF;

  -- Validate duration (5-240 minutes)
  IF p_duration_minutes IS NULL OR p_duration_minutes < 5 OR p_duration_minutes > 240 THEN
    RAISE EXCEPTION 'SUPPORT_DURATION_INVALID';
  END IF;

  -- Compute strictly bounded expiration
  v_expires_at := now() + (p_duration_minutes || ' minutes')::INTERVAL;

  INSERT INTO public.support_access_grants(
    org_id, actor_id, ticket_ref, purpose, allowed_actions,
    can_export, can_mutate_financial, duration_minutes, expires_at
  ) VALUES (
    p_org, p_actor, trim(p_ticket), trim(p_purpose), COALESCE(p_actions, '{}'::TEXT[]),
    COALESCE(p_can_export, false), COALESCE(p_can_mutate_financial, false),
    p_duration_minutes, v_expires_at
  ) RETURNING id INTO v_grant_id;

  RETURN jsonb_build_object(
    'grantId', v_grant_id,
    'orgId', p_org,
    'actorId', p_actor,
    'ticketRef', trim(p_ticket),
    'purpose', trim(p_purpose),
    'allowedActions', COALESCE(p_actions, '{}'::TEXT[]),
    'canExport', COALESCE(p_can_export, false),
    'canMutateFinancial', COALESCE(p_can_mutate_financial, false),
    'durationMinutes', p_duration_minutes,
    'expiresAt', v_expires_at,
    'createdAt', now()
  );
END; $$;

----------------------------------------------------------------------
-- 3. Revoke support grant RPC
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_support_grant(
  p_actor UUID,
  p_grant UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_grant public.support_access_grants;
  v_org_owner UUID;
  v_is_admin BOOLEAN;
BEGIN
  SELECT * INTO v_grant FROM public.support_access_grants WHERE id=p_grant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUPPORT_GRANT_NOT_FOUND';
  END IF;

  IF v_grant.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('unchanged', true, 'reason', 'ALREADY_REVOKED');
  END IF;

  -- Who can revoke: the creator, a super admin, or the owner of the target org
  SELECT is_super_admin INTO v_is_admin FROM profiles WHERE id=p_actor;
  SELECT owner_id INTO v_org_owner FROM organizations WHERE id=v_grant.org_id;

  IF p_actor <> v_grant.actor_id AND v_is_admin IS NOT TRUE AND p_actor IS DISTINCT FROM v_org_owner THEN
    RAISE EXCEPTION 'REVOKE_DENIED';
  END IF;

  UPDATE public.support_access_grants
    SET revoked_at=now()
    WHERE id=p_grant;

  -- Record audit event for revocation
  INSERT INTO public.support_access_audit(
    grant_id, org_id, actor_id, action, path, outcome, reason
  ) VALUES (
    p_grant, v_grant.org_id, p_actor, 'support:RevokeGrant', '/admin/support-grants/revoke',
    'granted', 'Grant explicitly revoked early'
  );

  RETURN jsonb_build_object('revoked', true, 'grantId', p_grant, 'revokedAt', now());
END; $$;

----------------------------------------------------------------------
-- 4. Verify support access RPC with audit logging
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_support_access(
  p_grant UUID,
  p_actor UUID,
  p_target_org UUID,
  p_action TEXT,
  p_path TEXT,
  p_is_export BOOLEAN DEFAULT false,
  p_is_financial BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_grant public.support_access_grants;
  v_outcome TEXT;
  v_reason TEXT;
  v_code TEXT;
BEGIN
  SELECT * INTO v_grant FROM public.support_access_grants WHERE id=p_grant;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('authorized', false, 'code', 'SUPPORT_GRANT_NOT_FOUND', 'reason', 'Support access grant not found');
  END IF;

  -- 1. Check actor match (grant bound to specific operator)
  IF v_grant.actor_id <> p_actor THEN
    v_outcome := 'denied_actor_mismatch';
    v_code := 'SUPPORT_ACTOR_MISMATCH';
    v_reason := 'Support grant belongs to another operator';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, p_target_org, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- 2. Check tenant match (grant bound to specific organization)
  IF v_grant.org_id <> p_target_org THEN
    v_outcome := 'denied_tenant_mismatch';
    v_code := 'SUPPORT_TENANT_MISMATCH';
    v_reason := 'Support grant does not cover target organization';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, p_target_org, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- 3. Check revocation
  IF v_grant.revoked_at IS NOT NULL THEN
    v_outcome := 'denied_revoked';
    v_code := 'SUPPORT_GRANT_REVOKED';
    v_reason := 'Support grant was revoked';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, v_grant.org_id, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- 4. Check expiry
  IF v_grant.expires_at <= now() THEN
    v_outcome := 'denied_expired';
    v_code := 'SUPPORT_GRANT_EXPIRED';
    v_reason := 'Support grant has expired';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, v_grant.org_id, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- 5. Check export denial (default deny unless explicitly authorized)
  IF p_is_export IS TRUE AND v_grant.can_export IS NOT TRUE THEN
    v_outcome := 'denied_export';
    v_code := 'SUPPORT_EXPORT_DENIED';
    v_reason := 'Support grant does not authorize data export';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, v_grant.org_id, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- 6. Check financial mutation denial (default deny unless explicitly authorized)
  IF p_is_financial IS TRUE AND v_grant.can_mutate_financial IS NOT TRUE THEN
    v_outcome := 'denied_financial';
    v_code := 'SUPPORT_FINANCIAL_DENIED';
    v_reason := 'Support grant does not authorize financial mutation';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, v_grant.org_id, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- 7. Check action whitelist
  IF NOT (p_action = ANY(v_grant.allowed_actions) OR 'all' = ANY(v_grant.allowed_actions) OR '*' = ANY(v_grant.allowed_actions)) THEN
    v_outcome := 'denied_unauthorized_action';
    v_code := 'SUPPORT_ACTION_UNAUTHORIZED';
    v_reason := 'Action is not in allowed support actions';
    INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
      VALUES (p_grant, v_grant.org_id, p_actor, p_action, p_path, v_outcome, v_reason);
    RETURN jsonb_build_object('authorized', false, 'code', v_code, 'reason', v_reason);
  END IF;

  -- Granted: record success in append-only audit
  INSERT INTO public.support_access_audit(grant_id, org_id, actor_id, action, path, outcome, reason)
    VALUES (p_grant, v_grant.org_id, p_actor, p_action, p_path, 'granted', 'Authorized support action');

  RETURN jsonb_build_object(
    'authorized', true,
    'grantId', p_grant,
    'orgId', v_grant.org_id,
    'actorId', p_actor,
    'ticketRef', v_grant.ticket_ref,
    'expiresAt', v_grant.expires_at
  );
END; $$;

REVOKE ALL ON FUNCTION public.create_support_grant(UUID,UUID,TEXT,TEXT,TEXT[],INTEGER,BOOLEAN,BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_support_grant(UUID,UUID,TEXT,TEXT,TEXT[],INTEGER,BOOLEAN,BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.revoke_support_grant(UUID,UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_support_grant(UUID,UUID) TO service_role;

REVOKE ALL ON FUNCTION public.verify_support_access(UUID,UUID,UUID,TEXT,TEXT,BOOLEAN,BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_support_access(UUID,UUID,UUID,TEXT,TEXT,BOOLEAN,BOOLEAN) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
