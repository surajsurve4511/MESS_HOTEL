-- Email-bound, expiring staff invitations with atomic account activation. Codex, 2026-10-02.
BEGIN;
CREATE TABLE public.staff_invitations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 created_by UUID NOT NULL REFERENCES public.profiles(id),mess_id UUID NOT NULL REFERENCES public.messes(id),role_id UUID NOT NULL REFERENCES public.roles(id),
 email TEXT NOT NULL CHECK(length(email) BETWEEN 3 AND 254 AND email=lower(email)),name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 token_hash TEXT NOT NULL UNIQUE CHECK(token_hash~'^[a-f0-9]{64}$'),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','revoked','expired')),
 expires_at TIMESTAMPTZ NOT NULL,accepted_by UUID REFERENCES public.profiles(id),accepted_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX idx_staff_invitations_pending_email ON public.staff_invitations(org_id,email) WHERE status='pending';
CREATE INDEX idx_staff_invitations_org ON public.staff_invitations(org_id);
CREATE INDEX idx_staff_invitations_creator ON public.staff_invitations(created_by);
CREATE INDEX idx_staff_invitations_mess ON public.staff_invitations(mess_id);
CREATE INDEX idx_staff_invitations_role ON public.staff_invitations(role_id);
CREATE INDEX idx_staff_invitations_accepted_by ON public.staff_invitations(accepted_by);
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
-- No client policies. Only the authorised API accesses invitation records.
CREATE FUNCTION public.create_staff_invitation(p_org UUID,p_actor UUID,p_mess UUID,p_role UUID,p_email TEXT,p_name TEXT,p_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE account organizations; chosen roles; result staff_invitations;
BEGIN
 SELECT * INTO account FROM organizations WHERE id=p_org FOR UPDATE;
 IF NOT FOUND OR account.owner_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 IF account.approval_status<>'active' THEN RAISE EXCEPTION 'ACCOUNT_INACTIVE'; END IF;
 PERFORM 1 FROM messes WHERE id=p_mess AND org_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
 SELECT * INTO chosen FROM roles WHERE id=p_role AND (org_id=p_org OR (org_id IS NULL AND is_system=true));
 IF NOT FOUND OR lower(chosen.name) IN ('owner','super_admin','superadmin','super admin') THEN RAISE EXCEPTION 'ROLE_NOT_ALLOWED'; END IF;
 UPDATE staff_invitations SET status='expired',updated_at=now() WHERE org_id=p_org AND status='pending' AND expires_at<=now();
 IF (SELECT count(*) FROM staff_invitations WHERE org_id=p_org AND status='pending')>=100 THEN RAISE EXCEPTION 'INVITATION_LIMIT'; END IF;
 INSERT INTO staff_invitations(org_id,created_by,mess_id,role_id,email,name,token_hash,expires_at)
 VALUES(p_org,p_actor,p_mess,p_role,lower(trim(p_email)),trim(p_name),p_hash,now()+interval '7 days') RETURNING * INTO result;
 RETURN jsonb_build_object('id',result.id,'expiresAt',result.expires_at);
END; $$;

CREATE FUNCTION public.accept_staff_invitation(p_hash TEXT,p_auth_user UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE invitation staff_invitations; account organizations; identity auth.users; member profiles; duplicate profiles;
BEGIN
 SELECT * INTO invitation FROM staff_invitations WHERE token_hash=p_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
 SELECT * INTO account FROM organizations WHERE id=invitation.org_id FOR UPDATE;
 SELECT * INTO invitation FROM staff_invitations WHERE id=invitation.id FOR UPDATE;
 SELECT * INTO identity FROM auth.users WHERE id=p_auth_user FOR UPDATE;
 IF NOT FOUND OR identity.email_confirmed_at IS NULL OR lower(identity.email) IS DISTINCT FROM invitation.email
   OR identity.banned_until>now() THEN RAISE EXCEPTION 'INVITED_EMAIL_REQUIRED'; END IF;
 IF invitation.status='accepted' AND invitation.accepted_by=p_auth_user THEN RETURN jsonb_build_object('accepted',true); END IF;
 IF invitation.status<>'pending' OR invitation.expires_at<=now() OR invitation.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
 IF account.approval_status<>'active' OR account.owner_id IS DISTINCT FROM invitation.created_by THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
 SELECT * INTO member FROM profiles WHERE id=p_auth_user FOR UPDATE;
 IF FOUND AND member.org_id IS DISTINCT FROM invitation.org_id THEN RAISE EXCEPTION 'ACCOUNT_ALREADY_ATTACHED'; END IF;
 SELECT * INTO duplicate FROM profiles WHERE lower(email)=invitation.email AND id<>p_auth_user LIMIT 1;
 IF FOUND THEN RAISE EXCEPTION 'DIRECTORY_IDENTITY_CONFLICT'; END IF;
 IF member.id IS NULL THEN
  INSERT INTO profiles(id,org_id,name,email) VALUES(p_auth_user,invitation.org_id,invitation.name,invitation.email);
 END IF;
 PERFORM assign_team_role(invitation.org_id,account.owner_id,p_auth_user,invitation.mess_id,invitation.role_id);
 UPDATE staff_invitations SET status='accepted',accepted_by=p_auth_user,accepted_at=now(),updated_at=now() WHERE id=invitation.id;
 RETURN jsonb_build_object('accepted',true);
END; $$;

CREATE FUNCTION public.revoke_staff_invitation(p_org UUID,p_actor UUID,p_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM organizations WHERE id=p_org AND owner_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 UPDATE staff_invitations SET status='revoked',updated_at=now() WHERE id=p_id AND org_id=p_org AND status IN ('pending','revoked');
 IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_INVALID'; END IF;
 RETURN jsonb_build_object('revoked',true);
END; $$;
REVOKE ALL ON FUNCTION public.create_staff_invitation(UUID,UUID,UUID,UUID,TEXT,TEXT,TEXT),public.accept_staff_invitation(TEXT,UUID),public.revoke_staff_invitation(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_staff_invitation(UUID,UUID,UUID,UUID,TEXT,TEXT,TEXT),public.accept_staff_invitation(TEXT,UUID),public.revoke_staff_invitation(UUID,UUID,UUID) TO service_role;
COMMIT;
