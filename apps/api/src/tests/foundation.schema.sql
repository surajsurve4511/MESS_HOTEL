-- Minimal schema-shaped local fixture for foundation transactions, never customer data.
-- Author: Codex, 2026-10-02. Used only in a fresh isolated PostgreSQL cluster.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users (
 id UUID PRIMARY KEY,email TEXT UNIQUE,phone TEXT,email_confirmed_at TIMESTAMPTZ,raw_user_meta_data JSONB DEFAULT '{}',
 banned_until TIMESTAMPTZ,deleted_at TIMESTAMPTZ,created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE public.organizations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),name TEXT NOT NULL,owner_id UUID,type TEXT,
 business_tag VARCHAR(40) UNIQUE,approval_status TEXT DEFAULT 'pending',created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE public.profiles (
 id UUID PRIMARY KEY,org_id UUID REFERENCES public.organizations(id),name TEXT NOT NULL,email TEXT UNIQUE,
 phone VARCHAR(20),language_pref TEXT,avatar_url TEXT,is_super_admin BOOLEAN DEFAULT false,created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.organizations ADD FOREIGN KEY(owner_id) REFERENCES public.profiles(id);
CREATE TABLE public.roles (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),name TEXT NOT NULL,permissions JSONB,is_system BOOLEAN
);
CREATE TABLE public.user_mess_roles (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),user_id UUID REFERENCES public.profiles(id),role_id UUID REFERENCES public.roles(id),
 mess_id UUID,granted_by UUID REFERENCES public.profiles(id)
);
CREATE TABLE public.saas_subscriptions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID UNIQUE REFERENCES public.organizations(id),plan_name TEXT,status TEXT,
 current_period_end TIMESTAMPTZ,created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE public.messes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),name TEXT,is_active BOOLEAN DEFAULT true);
CREATE TABLE public.subscribers (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),status TEXT DEFAULT 'active',balance_credits NUMERIC DEFAULT 0);
CREATE TABLE public.invoices (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),amount_due NUMERIC,status TEXT);
CREATE TABLE public.payments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),invoice_id UUID REFERENCES public.invoices(id),amount NUMERIC);
ALTER TABLE public.payments ADD COLUMN method TEXT,ADD COLUMN reference TEXT,ADD COLUMN recorded_by UUID REFERENCES public.profiles(id),ADD COLUMN paid_at TIMESTAMPTZ DEFAULT now();
CREATE TABLE public.product_subscriptions(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),product_id TEXT,status TEXT CHECK(status IN ('created','authenticated','trial','active','pending','halted','cancelled','completed','paused')),current_period_end TIMESTAMPTZ,UNIQUE(org_id,product_id));
ALTER TABLE public.product_subscriptions ADD COLUMN plan_id TEXT,ADD COLUMN cancel_at_period_end BOOLEAN DEFAULT false;
CREATE TABLE public.pos_orders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),status TEXT,payment_method TEXT,total_amount NUMERIC);
CREATE TABLE public.restaurant_orders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),status TEXT,payment_status TEXT,order_number TEXT);
CREATE TABLE public.table_sessions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),is_active BOOLEAN,expires_at TIMESTAMPTZ);
CREATE TABLE public.hotel_rooms (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),mess_id UUID REFERENCES public.messes(id),room_number TEXT);
CREATE TABLE public.hotel_stays (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),room_id UUID REFERENCES public.hotel_rooms(id),status TEXT,guest_name TEXT,guest_token_hash TEXT,expires_at TIMESTAMPTZ);
CREATE TABLE public.service_orders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),mess_id UUID REFERENCES public.messes(id),stay_id UUID REFERENCES public.hotel_stays(id),status TEXT,total_paise BIGINT,idempotency_key UUID,request_items JSONB);
CREATE TABLE public.stay_folio_payments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),stay_id UUID REFERENCES public.hotel_stays(id),amount_paise BIGINT);
CREATE TABLE public.table_reservations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),status TEXT);
CREATE TABLE public.dispatch_orders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),org_id UUID REFERENCES public.organizations(id),to_mess_id UUID REFERENCES public.messes(id),status TEXT);
CREATE TABLE public.mess_inventory (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),current_stock NUMERIC);
-- Additional column shapes used only by the closing migration and synthetic tests.
ALTER TABLE public.subscribers ADD COLUMN plan_id UUID,ADD COLUMN start_date DATE,ADD COLUMN end_date DATE;
ALTER TABLE public.restaurant_orders ADD COLUMN subtotal NUMERIC,ADD COLUMN total_amount NUMERIC;
CREATE TABLE public.subscription_plans(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID REFERENCES public.messes(id),name TEXT);
CREATE TABLE public.pos_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),order_id UUID REFERENCES public.pos_orders(id),qty INTEGER,unit_price NUMERIC,subtotal NUMERIC);
CREATE TABLE public.restaurant_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),order_id UUID REFERENCES public.restaurant_orders(id),quantity INTEGER,unit_price NUMERIC,subtotal NUMERIC,status TEXT);
CREATE TABLE public.service_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),order_id UUID REFERENCES public.service_orders(id),quantity INTEGER,unit_price_paise INTEGER);
CREATE TABLE public.subscriber_attendance(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),subscriber_id UUID REFERENCES public.subscribers(id),mess_id UUID REFERENCES public.messes(id),status TEXT);
ALTER TABLE public.subscribers ADD COLUMN profile_id UUID REFERENCES public.profiles(id);
ALTER TABLE public.subscription_plans ADD COLUMN price_monthly NUMERIC,ADD COLUMN price_per_meal NUMERIC DEFAULT 0,ADD COLUMN absence_credit BOOLEAN DEFAULT false,ADD COLUMN meals_included JSONB;
ALTER TABLE public.invoices ADD COLUMN subscriber_id UUID REFERENCES public.subscribers(id),ADD COLUMN month DATE,ADD COLUMN credits NUMERIC DEFAULT 0;
ALTER TABLE public.subscriber_attendance ADD COLUMN date DATE,ADD COLUMN meal_type TEXT;
GRANT DELETE ON public.organizations,public.profiles,public.messes TO anon,authenticated;
DO $$ DECLARE target TEXT; BEGIN
 FOR target IN SELECT tablename FROM pg_tables WHERE schemaname IN ('public','auth') LOOP
   IF target='users' THEN ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;
   ELSE EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',target); END IF;
 END LOOP;
END; $$;
