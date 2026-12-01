-- Schema-shaped synthetic fixture for actual legacy order functions, no production bootstrap.
-- Codex, 2026-10-08.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
CREATE TABLE public.restaurant_tables(id UUID PRIMARY KEY, mess_id UUID, status TEXT, current_order_id UUID);
CREATE TABLE public.dishes(id UUID PRIMARY KEY, name TEXT, est_cost_per_portion NUMERIC);
CREATE TABLE public.restaurant_orders(
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mess_id UUID, order_number TEXT, order_type TEXT,
    table_id UUID, customer_name TEXT, customer_phone TEXT, subtotal NUMERIC, tax_amount NUMERIC,
    total_amount NUMERIC, status TEXT, payment_status TEXT, created_by UUID, created_at TIMESTAMPTZ,
    session_id UUID
);
CREATE TABLE public.restaurant_order_items(
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID, dish_id UUID, variant_name TEXT,
    quantity INTEGER, unit_price NUMERIC, subtotal NUMERIC, modifiers JSONB, cooking_notes TEXT, status TEXT
);
ALTER TABLE public.restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;
CREATE SEQUENCE public.private_financial_seq START 700;
INSERT INTO public.restaurant_tables VALUES('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','available',NULL);
INSERT INTO public.dishes VALUES('30000000-0000-4000-8000-000000000001','TEST ONLY dish',100);
