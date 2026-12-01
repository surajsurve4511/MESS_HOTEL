-- =====================================================
-- Migration 006: Table Sessions
-- Introduces session layer between QR scan and ordering
-- Run via psql
-- =====================================================

-- Session table
CREATE TABLE IF NOT EXISTS public.table_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_id UUID NOT NULL REFERENCES public.restaurant_tables(id),
    mess_id UUID NOT NULL REFERENCES public.messes(id),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    closed_at TIMESTAMPTZ,
    order_count INTEGER NOT NULL DEFAULT 0,
    max_orders INTEGER NOT NULL DEFAULT 20,
    is_active BOOLEAN NOT NULL DEFAULT true,
    device_fingerprint TEXT,  -- future-ready: browser fingerprint
    ip_address TEXT,          -- track session origin
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fast lookups: active sessions for a table
CREATE INDEX IF NOT EXISTS idx_table_sessions_active
    ON public.table_sessions(table_id, is_active)
    WHERE is_active = true;

-- Fast lookups: cleanup expired sessions
CREATE INDEX IF NOT EXISTS idx_table_sessions_expires
    ON public.table_sessions(expires_at)
    WHERE is_active = true;

-- Link orders to sessions (nullable for backward compat with existing orders)
ALTER TABLE public.restaurant_orders
    ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.table_sessions(id);

-- Enable realtime for sessions (staff can see active sessions)
ALTER PUBLICATION supabase_realtime ADD TABLE public.table_sessions;
