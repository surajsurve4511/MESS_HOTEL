-- =====================================================
-- Migration 004: Staff Confirmation Gate
-- Adds confirmation columns + updates RPC to defer KOT
-- Run via psql (Supabase SQL editor can't handle PL/pgSQL)
-- =====================================================

-- 1. Add confirmation/rejection columns
ALTER TABLE public.restaurant_orders
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS confirmed_by UUID REFERENCES public.profiles(id),
    ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES public.profiles(id),
    ADD COLUMN IF NOT EXISTS reject_reason TEXT;

-- 2. Index for fast pending orders lookup (staff dashboard)
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_pending
    ON public.restaurant_orders(mess_id, status)
    WHERE status = 'pending';
