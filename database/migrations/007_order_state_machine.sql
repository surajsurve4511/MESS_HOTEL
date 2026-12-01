-- =====================================================
-- Migration 007: Order State Machine
-- Adds audit log table for order status transitions
-- Run via psql
-- =====================================================

-- Audit log for order status changes
CREATE TABLE IF NOT EXISTS public.order_status_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.restaurant_orders(id) ON DELETE CASCADE,
    from_status TEXT NOT NULL,
    to_status TEXT NOT NULL,
    changed_by UUID,  -- NULL for system-triggered transitions
    changed_by_name TEXT, -- Denormalized name for fast audit display
    change_source TEXT NOT NULL DEFAULT 'staff',  -- 'staff', 'kitchen', 'system', 'customer'
    reason TEXT,      -- Optional reason for reject/cancel/void
    metadata JSONB,   -- optional context (e.g., KOT id)
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fast lookups: order timeline
CREATE INDEX IF NOT EXISTS idx_order_status_log_order
    ON public.order_status_log(order_id, created_at);

-- Fast lookups: who changed what
CREATE INDEX IF NOT EXISTS idx_order_status_log_by
    ON public.order_status_log(changed_by, created_at)
    WHERE changed_by IS NOT NULL;

-- Enable realtime for audit log (staff can see status history)
ALTER PUBLICATION supabase_realtime ADD TABLE public.order_status_log;
