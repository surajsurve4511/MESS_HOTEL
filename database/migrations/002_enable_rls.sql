-- Migration: Enable RLS on all public tables
-- Since we access data through pg.Pool as the 'postgres' superuser,
-- RLS is automatically bypassed for our Express backend queries.
-- This ONLY blocks direct access via Supabase's PostgREST API (anon key).

-- Enable RLS on all 36 tables
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_mess_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE messes ENABLE ROW LEVEL SECURITY;
ALTER TABLE dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE central_store ENABLE ROW LEVEL SECURITY;
ALTER TABLE mess_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_txns ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE central_purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE local_purchase_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispatch_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispatch_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispatch_variances ENABLE ROW LEVEL SECURITY;
ALTER TABLE workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE worker_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE worker_salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriber_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriber_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE inspection_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_credits ENABLE ROW LEVEL SECURITY;

-- Allow the service_role to bypass RLS (our backend uses postgres user which already bypasses)
-- No additional policies needed since:
-- 1. Our Express backend uses pg.Pool with postgres superuser → bypasses RLS
-- 2. Supabase Auth admin client uses service_role → bypasses RLS
-- 3. Anonymous PostgREST access → BLOCKED (no policies = no access)
