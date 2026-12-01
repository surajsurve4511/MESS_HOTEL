-- Owner-managed location roles and immutable audit records. Codex, 2026-10-02.
BEGIN;
CREATE TABLE public.team_role_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID NOT NULL REFERENCES public.organizations(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),subject_id UUID NOT NULL REFERENCES public.profiles(id),
 mess_id UUID NOT NULL REFERENCES public.messes(id),role_id UUID NOT NULL REFERENCES public.roles(id),
 previous_role_ids JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_team_role_events_org ON public.team_role_events(org_id);
CREATE INDEX idx_team_role_events_actor ON public.team_role_events(actor_id);
CREATE INDEX idx_team_role_events_subject ON public.team_role_events(subject_id);
CREATE INDEX idx_team_role_events_mess ON public.team_role_events(mess_id);
CREATE INDEX idx_team_role_events_role ON public.team_role_events(role_id);
ALTER TABLE public.team_role_events ENABLE ROW LEVEL SECURITY;
-- Access only through the authenticated owner API. No direct client policies.
CREATE FUNCTION public.assign_team_role(p_org UUID,p_actor UUID,p_subject UUID,p_mess UUID,p_role UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE account organizations; chosen roles; old_roles JSONB;
BEGIN
 SELECT * INTO account FROM organizations WHERE id=p_org FOR UPDATE;
 IF NOT FOUND OR account.owner_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 IF p_subject=account.owner_id THEN RAISE EXCEPTION 'OWNER_ROLE_PROTECTED'; END IF;
 PERFORM 1 FROM profiles WHERE id=p_subject AND org_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;
 PERFORM 1 FROM messes WHERE id=p_mess AND org_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_FOUND'; END IF;
 SELECT * INTO chosen FROM roles WHERE id=p_role AND (org_id=p_org OR (org_id IS NULL AND is_system=true));
 IF NOT FOUND OR lower(chosen.name) IN ('owner','super_admin','superadmin','super admin') THEN RAISE EXCEPTION 'ROLE_NOT_ALLOWED'; END IF;
 SELECT COALESCE(jsonb_agg(role_id ORDER BY role_id),'[]'::JSONB) INTO old_roles FROM user_mess_roles WHERE user_id=p_subject AND mess_id=p_mess;
 IF old_roles=jsonb_build_array(p_role) THEN RETURN jsonb_build_object('unchanged',true); END IF;
 DELETE FROM user_mess_roles WHERE user_id=p_subject AND mess_id=p_mess;
 INSERT INTO user_mess_roles(user_id,mess_id,role_id,granted_by) VALUES(p_subject,p_mess,p_role,p_actor);
 INSERT INTO team_role_events(org_id,actor_id,subject_id,mess_id,role_id,previous_role_ids) VALUES(p_org,p_actor,p_subject,p_mess,p_role,old_roles);
 RETURN jsonb_build_object('assigned',true);
END; $$;
REVOKE ALL ON FUNCTION public.assign_team_role(UUID,UUID,UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.assign_team_role(UUID,UUID,UUID,UUID,UUID) TO service_role;
COMMIT;
