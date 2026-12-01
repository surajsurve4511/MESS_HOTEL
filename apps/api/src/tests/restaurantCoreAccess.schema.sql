-- Synthetic historical RLS fixture, not a production schema bootstrap. Codex, 2026-10-08.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::UUID $$;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
CREATE TABLE public.profiles(id UUID PRIMARY KEY,org_id UUID);
CREATE TABLE public.user_mess_roles(user_id UUID,mess_id UUID,role_id UUID);
CREATE TABLE public.dishes(id UUID PRIMARY KEY,org_id UUID);
CREATE TABLE public.restaurant_orders(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID,status TEXT,customer_phone TEXT);
CREATE TABLE public.restaurant_order_items(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),order_id UUID,status TEXT,quantity INTEGER);
CREATE TABLE public.kitchen_order_tickets(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),order_id UUID,mess_id UUID,status TEXT);
CREATE TABLE public.table_sessions(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),table_id UUID,mess_id UUID,is_active BOOLEAN,expires_at TIMESTAMPTZ);
CREATE TABLE public.order_status_log(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),order_id UUID,from_status TEXT,to_status TEXT);
DO $$ DECLARE target TEXT; BEGIN
    FOREACH target IN ARRAY ARRAY['restaurant_tables','table_reservations','restaurant_customers','daily_expenses','waitlist','cash_register','restaurant_floors','dish_variants','modifier_groups','modifier_options','dish_modifier_groups','checklist_templates','checklist_logs'] LOOP
        EXECUTE format('CREATE TABLE public.%I(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),mess_id UUID,org_id UUID,dish_id UUID,group_id UUID,order_id UUID)',target);
    END LOOP;
END $$;
CREATE TABLE public.fixture_unrelated_events(id UUID);
CREATE PUBLICATION supabase_realtime FOR TABLE public.restaurant_orders,public.restaurant_order_items,public.kitchen_order_tickets,public.table_sessions,public.order_status_log,public.fixture_unrelated_events;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon,authenticated,service_role;
GRANT SELECT(customer_phone),UPDATE(status) ON public.restaurant_orders TO PUBLIC;
INSERT INTO public.profiles VALUES('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
-- A malformed foreign grant is intentionally allowed by the historical helper, which reads IDs only.
INSERT INTO public.user_mess_roles VALUES
    ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001'),
    ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000003');
INSERT INTO public.restaurant_orders VALUES
    ('40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','pending','TEST ONLY A private'),
    ('40000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','pending','TEST ONLY B private'),
    ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','pending','TEST ONLY foreign private');
INSERT INTO public.restaurant_order_items VALUES('60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','pending',1);
INSERT INTO public.kitchen_order_tickets VALUES('70000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','new');
INSERT INTO public.table_sessions VALUES('80000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',true,now()+interval '1 hour');
INSERT INTO public.order_status_log VALUES('a0000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','pending','confirmed');
