-- Preserve pause/resume when backfilling pilot migrations after 041. Codex, 2026-10-26.
-- Apply after 035–039. This changes only the lifecycle trigger function; its
-- existing owner/ACL and the installed profile-context function are preserved.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.location_archive_receipts') IS NULL
 OR to_regprocedure('public.protect_location_lifecycle()') IS NULL THEN
  RAISE EXCEPTION 'FIXED_PILOT_LOCATION_PREREQUISITES_REQUIRED';
 END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.protect_location_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.lifecycle_state IS DISTINCT FROM 'active' OR NEW.closing_at IS NOT NULL
   OR NEW.closing_by IS NOT NULL OR NEW.closing_event_id IS NOT NULL THEN
   RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
  RAISE EXCEPTION 'LOCATION_ORG_CANNOT_CHANGE';
 END IF;
 IF OLD.lifecycle_state='archived' AND
  ROW(NEW.is_active,NEW.lifecycle_state,NEW.closing_at,NEW.closing_by,NEW.closing_event_id)
  IS DISTINCT FROM ROW(OLD.is_active,OLD.lifecycle_state,OLD.closing_at,OLD.closing_by,OLD.closing_event_id) THEN
  RAISE EXCEPTION 'ARCHIVED_LOCATION_CANNOT_CHANGE';
 END IF;
 -- A receipt must authorize archive without rewriting the original closing event.
 IF OLD.lifecycle_state='closing' AND NEW.lifecycle_state='archived' AND NEW.is_active=false
  AND ROW(NEW.closing_at,NEW.closing_by,NEW.closing_event_id)
  IS NOT DISTINCT FROM ROW(OLD.closing_at,OLD.closing_by,OLD.closing_event_id)
  AND EXISTS(SELECT 1 FROM public.location_archive_receipts r WHERE r.mess_id=NEW.id AND r.org_id=NEW.org_id) THEN
  RETURN NEW;
 END IF;
 IF ROW(NEW.lifecycle_state,NEW.closing_at,NEW.closing_by,NEW.closing_event_id)
  IS DISTINCT FROM ROW(OLD.lifecycle_state,OLD.closing_at,OLD.closing_by,OLD.closing_event_id) THEN
  IF OLD.lifecycle_state IS DISTINCT FROM 'active' OR NEW.lifecycle_state IS DISTINCT FROM 'closing' OR NOT EXISTS(
   SELECT 1 FROM public.location_lifecycle_events e WHERE e.id=NEW.closing_event_id AND e.org_id=NEW.org_id
    AND e.mess_id=NEW.id AND e.actor_id=NEW.closing_by AND e.created_at=NEW.closing_at
    AND e.from_state=OLD.lifecycle_state AND e.to_state=NEW.lifecycle_state
  ) THEN RAISE EXCEPTION 'LOCATION_LIFECYCLE_REQUIRED'; END IF;
 END IF;
 -- is_active alone may change on active/closing locations; it never changes history.
 RETURN NEW;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
