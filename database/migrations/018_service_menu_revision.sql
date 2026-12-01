-- Prevent stale staff edits from overwriting concurrent guest serving deductions.
-- Author: Codex, 2026-10-02. Additive, existing serving allocations are preserved.
BEGIN;
ALTER TABLE public.service_menu_items ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0 CHECK(revision>=0);
CREATE OR REPLACE FUNCTION public.increment_service_menu_revision()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 NEW.revision:=OLD.revision+1;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.increment_service_menu_revision() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS service_menu_revision ON public.service_menu_items;
CREATE TRIGGER service_menu_revision BEFORE UPDATE ON public.service_menu_items
FOR EACH ROW EXECUTE FUNCTION public.increment_service_menu_revision();
COMMIT;
