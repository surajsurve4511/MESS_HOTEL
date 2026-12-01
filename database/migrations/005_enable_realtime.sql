-- =====================================================
-- Migration 005: Enable Supabase Realtime
-- Enables realtime broadcasts on the tables that need
-- live updates: orders (staff + customer) and KOTs (KDS)
-- =====================================================

-- Enable realtime for restaurant_orders
ALTER PUBLICATION supabase_realtime ADD TABLE public.restaurant_orders;

-- Enable realtime for kitchen_order_tickets
ALTER PUBLICATION supabase_realtime ADD TABLE public.kitchen_order_tickets;
