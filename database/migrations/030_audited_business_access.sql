-- Reviewed business eligibility transitions, separate from every payment/product period.
-- Author: Codex, 2026-10-08. Additive; preserves legacy businesses and financial history.
BEGIN;
CREATE TABLE public.business_access_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id UUID NOT NULL REFERENCES public.organizations(id),
 actor_id UUID NOT NULL REFERENCES public.profiles(id),
 request_key UUID NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('approve','restore','suspend')),
 previous_status TEXT NOT NULL CHECK(previous_status IN ('pending','active','suspended')),
 next_status TEXT NOT NULL CHECK(next_status IN ('pending','active','suspended')),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 10 AND 500),
 request_payload JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(actor_id,request_key)
);
CREATE INDEX idx_business_access_events_org ON public.business_access_events(org_id,created_at DESC,id DESC);
ALTER TABLE public.business_access_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.business_access_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.business_access_events TO service_role;

CREATE FUNCTION public.reject_business_access_event_changes()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'ACCESS_AUDIT_IMMUTABLE'; END; $$;
CREATE TRIGGER business_access_events_immutable BEFORE UPDATE OR DELETE ON public.business_access_events
FOR EACH ROW EXECUTE FUNCTION public.reject_business_access_event_changes();
REVOKE ALL ON FUNCTION public.reject_business_access_event_changes() FROM PUBLIC,anon,authenticated,service_role;

-- One actor/key locks every retry, including retries targeting a different business.
-- Current administrator authority is checked again while holding a profile lock.
CREATE FUNCTION public.transition_business_access(p_actor UUID,p_organization UUID,p_action TEXT,p_details JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account auth.users; administrator public.profiles; business public.organizations;
 request_id UUID; reviewed_status TEXT; supplied_reason TEXT; payload JSONB; event public.business_access_events;
 target_status TEXT; is_replay BOOLEAN:=false;
BEGIN
 IF jsonb_typeof(p_details) IS DISTINCT FROM 'object'
  OR p_details-ARRAY['key','expectedStatus','reason']<>'{}'::JSONB
  OR EXISTS(SELECT 1 FROM jsonb_each(p_details) x WHERE jsonb_typeof(x.value) IS DISTINCT FROM 'string')
  OR p_action IS NULL OR p_action NOT IN ('approve','restore','suspend') THEN RAISE EXCEPTION 'INVALID_ACCESS_TRANSITION'; END IF;
 BEGIN request_id:=(p_details->>'key')::UUID; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_ACCESS_TRANSITION'; END;
 reviewed_status:=p_details->>'expectedStatus'; supplied_reason:=trim(p_details->>'reason');
 IF request_id IS NULL OR reviewed_status IS NULL OR reviewed_status NOT IN ('pending','active','suspended')
  OR COALESCE(length(supplied_reason),0) NOT BETWEEN 10 AND 500 THEN RAISE EXCEPTION 'INVALID_ACCESS_TRANSITION'; END IF;
 SELECT * INTO account FROM auth.users WHERE id=p_actor FOR SHARE;
 IF NOT FOUND OR account.email_confirmed_at IS NULL OR account.email IS NULL OR account.deleted_at IS NOT NULL
  OR account.banned_until>now() THEN RAISE EXCEPTION 'VERIFIED_IDENTITY_REQUIRED'; END IF;
 SELECT * INTO administrator FROM public.profiles WHERE id=p_actor FOR SHARE;
 IF NOT FOUND OR administrator.is_super_admin IS DISTINCT FROM true THEN RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_actor::TEXT||request_id::TEXT,0));
 payload:=jsonb_build_object('organizationId',p_organization,'action',p_action,'expectedStatus',reviewed_status,'reason',supplied_reason);
 SELECT * INTO event FROM public.business_access_events WHERE actor_id=p_actor AND request_key=request_id;
 IF FOUND THEN
  IF event.request_payload<>payload THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  is_replay:=true;
 ELSE
  SELECT * INTO business FROM public.organizations WHERE id=p_organization FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND'; END IF;
  IF business.approval_status IS DISTINCT FROM reviewed_status THEN RAISE EXCEPTION 'ACCESS_STATE_CHANGED'; END IF;
  IF (p_action='approve' AND reviewed_status<>'pending') OR (p_action='restore' AND reviewed_status<>'suspended')
   OR (p_action='suspend' AND reviewed_status NOT IN ('pending','active')) THEN RAISE EXCEPTION 'INVALID_ACCESS_TRANSITION'; END IF;
  target_status:=CASE WHEN p_action='suspend' THEN 'suspended' ELSE 'active' END;
  UPDATE public.organizations SET approval_status=target_status WHERE id=p_organization;
  INSERT INTO public.business_access_events(org_id,actor_id,request_key,action,previous_status,next_status,reason,request_payload)
   VALUES(p_organization,p_actor,request_id,p_action,reviewed_status,target_status,supplied_reason,payload) RETURNING * INTO event;
 END IF;
 RETURN jsonb_build_object('organizationId',event.org_id,'actorId',event.actor_id,'key',event.request_key,'action',event.action,
  'previousStatus',event.previous_status,'status',event.next_status,'occurredAt',event.created_at,'replayed',is_replay);
END; $$;
REVOKE ALL ON FUNCTION public.transition_business_access(UUID,UUID,TEXT,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.transition_business_access(UUID,UUID,TEXT,JSONB) TO service_role;

-- Stable pagination and full-dataset counts come from one statement snapshot.
-- Literal substring matching avoids wildcard/filter injection; no dynamically concatenated SQL.
CREATE FUNCTION public.admin_business_directory(p_actor UUID,p_search TEXT,p_status TEXT,p_page INTEGER,p_limit INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; term TEXT:=lower(trim(p_search));
BEGIN
 IF p_search IS NULL OR length(term)>100 OR p_status IS NULL OR p_status NOT IN ('all','pending','active','suspended')
  OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
  THEN RAISE EXCEPTION 'INVALID_DIRECTORY_QUERY'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users a ON a.id=p.id WHERE p.id=p_actor AND p.is_super_admin=true
  AND a.email_confirmed_at IS NOT NULL AND a.email IS NOT NULL AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now()))
  THEN RAISE EXCEPTION 'PLATFORM_ADMIN_REQUIRED'; END IF;
 WITH matched AS MATERIALIZED (
  SELECT o.*,CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('name',p.name,'email',p.email,'phone',p.phone) END AS owner
  FROM public.organizations o LEFT JOIN public.profiles p ON p.id=o.owner_id
  WHERE term='' OR strpos(lower(COALESCE(o.name,'')),term)>0 OR strpos(lower(COALESCE(o.business_tag,'')),term)>0
   OR strpos(lower(COALESCE(p.name,'')),term)>0 OR strpos(lower(COALESCE(p.email,'')),term)>0
 ), eligible AS (SELECT * FROM matched WHERE p_status='all' OR approval_status=p_status),
 paged AS (SELECT * FROM eligible ORDER BY created_at DESC,id DESC LIMIT p_limit OFFSET (p_page-1)*p_limit)
 SELECT jsonb_build_object('page',p_page,'limit',p_limit,'total',(SELECT count(*) FROM eligible),'counts',
  (SELECT jsonb_build_object('all',count(*),'pending',count(*) FILTER(WHERE approval_status='pending'),
   'active',count(*) FILTER(WHERE approval_status='active'),'suspended',count(*) FILTER(WHERE approval_status='suspended')) FROM matched),
  'clients',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'type',o.type,'approval_status',o.approval_status,
   'business_tag',o.business_tag,'created_at',o.created_at,'owner',o.owner,'products',
   COALESCE((SELECT jsonb_agg(jsonb_build_object('product_id',s.product_id,'plan_id',s.plan_id,'status',s.status,
    'current_period_end',s.current_period_end,'cancel_at_period_end',s.cancel_at_period_end) ORDER BY s.product_id)
    FROM public.product_subscriptions s WHERE s.org_id=o.id),'[]'::JSONB)) ORDER BY o.created_at DESC,o.id DESC) FROM paged o),'[]'::JSONB)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.admin_business_directory(UUID,TEXT,TEXT,INTEGER,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_business_directory(UUID,TEXT,TEXT,INTEGER,INTEGER) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
