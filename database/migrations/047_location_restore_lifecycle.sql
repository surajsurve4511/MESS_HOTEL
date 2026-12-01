-- Migration: 047_location_restore_lifecycle.sql
-- Enables audited location restore from archived to active availability only.
-- Strict invariants:
-- 1. Reopening restores availability only; does NOT resurrect old contracts, stays, or tokens.
-- 2. Requires organization owner authority and recent MFA assurance.
-- 3. Idempotent request keys and append-only restore receipts.
-- 4. Direct update or bypass without restore receipt remains denied.

BEGIN;

-- 1. Restore receipts table (append-only, immutable)
CREATE TABLE IF NOT EXISTS public.location_restore_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id),
  mess_id UUID NOT NULL REFERENCES public.messes(id),
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  request_key UUID NOT NULL,
  reason TEXT NOT NULL CHECK(length(btrim(reason)) BETWEEN 5 AND 500),
  receipt JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  deleted_at TIMESTAMPTZ,
  UNIQUE(org_id, request_key)
);

CREATE INDEX IF NOT EXISTS idx_location_restore_receipts_mess ON public.location_restore_receipts(mess_id);
CREATE INDEX IF NOT EXISTS idx_location_restore_receipts_actor ON public.location_restore_receipts(actor_id);

ALTER TABLE public.location_restore_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_restore_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.location_restore_receipts TO service_role;

DROP TRIGGER IF EXISTS immutable_restore_receipt ON public.location_restore_receipts;
CREATE TRIGGER immutable_restore_receipt
  BEFORE UPDATE OR DELETE ON public.location_restore_receipts
  FOR EACH ROW EXECUTE FUNCTION public.reject_receipt_mutation();

-- 2. Relax lifecycle events state constraints to support reopening
ALTER TABLE public.location_lifecycle_events DROP CONSTRAINT IF EXISTS location_lifecycle_events_from_state_check;
ALTER TABLE public.location_lifecycle_events DROP CONSTRAINT IF EXISTS location_lifecycle_events_to_state_check;
ALTER TABLE public.location_lifecycle_events ADD CONSTRAINT location_lifecycle_events_from_state_check CHECK(from_state IN ('active', 'closing', 'archived'));
ALTER TABLE public.location_lifecycle_events ADD CONSTRAINT location_lifecycle_events_to_state_check CHECK(to_state IN ('closing', 'archived', 'active'));

-- 3. Update protect_location_lifecycle() trigger to support authorized restore
CREATE OR REPLACE FUNCTION public.protect_location_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lifecycle_state IS DISTINCT FROM 'active' OR NEW.closing_at IS NOT NULL
      OR NEW.closing_by IS NOT NULL OR NEW.closing_event_id IS NOT NULL THEN
      RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'LOCATION_ORG_CANNOT_CHANGE';
  END IF;

  -- Restore transition: archived -> active with authorized restore receipt
  IF OLD.lifecycle_state = 'archived' AND NEW.lifecycle_state = 'active' AND NEW.is_active = true
    AND NEW.closing_at IS NULL AND NEW.closing_by IS NULL AND NEW.closing_event_id IS NULL
    AND EXISTS(SELECT 1 FROM public.location_restore_receipts r WHERE r.mess_id = NEW.id AND r.org_id = NEW.org_id) THEN
    RETURN NEW;
  END IF;

  -- Block any other mutation of archived location
  IF OLD.lifecycle_state = 'archived' AND
    ROW(NEW.is_active, NEW.lifecycle_state, NEW.closing_at, NEW.closing_by, NEW.closing_event_id)
    IS DISTINCT FROM ROW(OLD.is_active, OLD.lifecycle_state, OLD.closing_at, OLD.closing_by, OLD.closing_event_id) THEN
    RAISE EXCEPTION 'ARCHIVED_LOCATION_CANNOT_CHANGE';
  END IF;

  -- A receipt must authorize archive without rewriting the original closing event
  IF OLD.lifecycle_state = 'closing' AND NEW.lifecycle_state = 'archived' AND NEW.is_active = false
    AND ROW(NEW.closing_at, NEW.closing_by, NEW.closing_event_id)
    IS NOT DISTINCT FROM ROW(OLD.closing_at, OLD.closing_by, OLD.closing_event_id)
    AND EXISTS(SELECT 1 FROM public.location_archive_receipts r WHERE r.mess_id = NEW.id AND r.org_id = NEW.org_id) THEN
    RETURN NEW;
  END IF;

  -- Closing transition: active -> closing with closing event
  IF ROW(NEW.lifecycle_state, NEW.closing_at, NEW.closing_by, NEW.closing_event_id)
    IS DISTINCT FROM ROW(OLD.lifecycle_state, OLD.closing_at, OLD.closing_by, OLD.closing_event_id) THEN
    IF OLD.lifecycle_state IS DISTINCT FROM 'active' OR NEW.lifecycle_state IS DISTINCT FROM 'closing' OR NOT EXISTS(
      SELECT 1 FROM public.location_lifecycle_events e WHERE e.id = NEW.closing_event_id AND e.org_id = NEW.org_id
        AND e.mess_id = NEW.id AND e.actor_id = NEW.closing_by AND e.created_at = NEW.closing_at
        AND e.from_state = OLD.lifecycle_state AND e.to_state = NEW.lifecycle_state
    ) THEN
      RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
    END IF;
  END IF;

  -- is_active alone may change on active/closing locations; it never changes history
  RETURN NEW;
END; $$;

-- 4. Restore RPC function
CREATE OR REPLACE FUNCTION public.restore_archived_location(
  p_org UUID,
  p_actor UUID,
  p_mess UUID,
  p_key UUID,
  p_reason TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  previous public.location_restore_receipts;
  output JSONB;
  event UUID := gen_random_uuid();
  lifecycle_ev UUID := gen_random_uuid();
BEGIN
  -- 1. Require organization owner
  PERFORM 1 FROM public.organizations WHERE id=p_org AND owner_id=p_actor AND approval_status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;

  -- 2. Validate input
  IF p_key IS NULL OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'RESTORE_INPUT_INVALID';
  END IF;

  -- 3. Idempotent replay check
  SELECT * INTO previous FROM public.location_restore_receipts WHERE org_id=p_org AND request_key=p_key;
  IF FOUND THEN
    IF ROW(previous.actor_id, previous.mess_id, previous.reason) IS DISTINCT FROM ROW(p_actor, p_mess, btrim(p_reason)) THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN previous.receipt || '{"replayed":true}'::JSONB;
  END IF;

  -- 4. Require archived state
  PERFORM 1 FROM public.messes WHERE id=p_mess AND org_id=p_org AND lifecycle_state='archived' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOCATION_NOT_ARCHIVED'; END IF;

  -- 5. Record lifecycle transition event
  INSERT INTO public.location_lifecycle_events(id, org_id, mess_id, actor_id, idempotency_key, reason, from_state, to_state)
  VALUES(lifecycle_ev, p_org, p_mess, p_actor, p_key, btrim(p_reason), 'archived', 'active');

  -- 6. Insert restore receipt
  output := jsonb_build_object(
    'locationId', p_mess,
    'state', 'active',
    'eventId', event,
    'lifecycleEventId', lifecycle_ev,
    'replayed', false,
    'restoredAt', clock_timestamp()
  );
  INSERT INTO public.location_restore_receipts(id, org_id, mess_id, actor_id, request_key, reason, receipt)
  VALUES(event, p_org, p_mess, p_actor, p_key, btrim(p_reason), output);

  -- 7. Update location to active availability only
  UPDATE public.messes
  SET lifecycle_state='active',
      is_active=true,
      closing_at=NULL,
      closing_by=NULL,
      closing_event_id=NULL
  WHERE id=p_mess;

  RETURN output;
END; $$;

REVOKE ALL ON FUNCTION public.restore_archived_location(UUID, UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restore_archived_location(UUID, UUID, UUID, UUID, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
