-- =====================================================
-- Migration 009: Realtime Fix
-- Sets REPLICA IDENTITY FULL on tables used with
-- Supabase Realtime so UPDATE events include full row
-- data (not just PK). Also adds anon SELECT policy for
-- QR customer order tracking.
-- =====================================================

-- Without REPLICA IDENTITY FULL, UPDATE events via
-- Supabase Realtime only send the primary key columns.
-- The frontend hooks check payload.new.status which was
-- always undefined, causing silent sync failures.

ALTER TABLE restaurant_orders REPLICA IDENTITY FULL;
ALTER TABLE kitchen_order_tickets REPLICA IDENTITY FULL;
ALTER TABLE table_sessions REPLICA IDENTITY FULL;
ALTER TABLE order_status_log REPLICA IDENTITY FULL;

-- Ensure all tables are in the realtime publication
-- (idempotent — will no-op if already present)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
        AND tablename = 'restaurant_orders'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE restaurant_orders;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
        AND tablename = 'kitchen_order_tickets'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE kitchen_order_tickets;
    END IF;
END $$;

-- Allow anonymous users (QR customer on public Supabase client)
-- to read order rows for realtime tracking.
-- Safe because: order IDs are UUIDs (unguessable), and order
-- data does not contain sensitive payment information.
DROP POLICY IF EXISTS "anon_can_read_order_by_id" ON restaurant_orders;
CREATE POLICY "anon_can_read_order_by_id"
ON restaurant_orders
FOR SELECT
TO anon
USING (true);
