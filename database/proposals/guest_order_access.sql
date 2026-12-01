-- Forward proposal, not installed or assigned a migration number.
-- Recheck installed history/schema/role memberships before promotion and rehearsal.
-- Deploy session-scoped guest status API/client first. Never edit installed 009.
BEGIN;
ALTER TABLE public.restaurant_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_can_read_order_by_id" ON public.restaurant_orders;
DROP POLICY IF EXISTS "Guest order rows require server authority" ON public.restaurant_orders;
CREATE POLICY "Guest order rows require server authority"
    ON public.restaurant_orders AS RESTRICTIVE FOR ALL TO anon
    USING (false) WITH CHECK (false);

-- Table revocation alone does not remove historical column-level privileges.
REVOKE ALL PRIVILEGES ON TABLE public.restaurant_orders FROM PUBLIC, anon;
DO $guest_columns$
DECLARE column_name text;
BEGIN
    FOR column_name IN
        SELECT attname FROM pg_attribute
        WHERE attrelid = 'public.restaurant_orders'::regclass AND attnum > 0 AND NOT attisdropped
    LOOP
        EXECUTE format('REVOKE SELECT (%1$I), INSERT (%1$I), UPDATE (%1$I), REFERENCES (%1$I) ON TABLE public.restaurant_orders FROM PUBLIC, anon', column_name);
    END LOOP;
END
$guest_columns$;
-- Existing authenticated policies, service privileges, data and publications are preserved.
-- This does not close SECURITY DEFINER RPCs or certify existing realtime channel revocation.
COMMIT;
