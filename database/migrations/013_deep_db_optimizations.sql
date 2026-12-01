-- Deep DB Optimizations: State Machines, Indexes, Cascades

-- 1. Enforce State Machines via CHECK constraints
ALTER TABLE public.organizations 
  DROP CONSTRAINT IF EXISTS org_approval_status_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT org_approval_status_check 
  CHECK (approval_status IN ('pending', 'active', 'suspended', 'rejected'));

ALTER TABLE public.organizations 
  DROP CONSTRAINT IF EXISTS org_type_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT org_type_check 
  CHECK (type IN ('mess', 'restaurant', 'canteen'));

ALTER TABLE public.restaurant_orders 
  DROP CONSTRAINT IF EXISTS ro_order_type_check;
ALTER TABLE public.restaurant_orders
  ADD CONSTRAINT ro_order_type_check 
  CHECK (order_type IN ('dine_in', 'takeaway', 'delivery', 'room_service'));

ALTER TABLE public.restaurant_orders 
  DROP CONSTRAINT IF EXISTS ro_status_check;
ALTER TABLE public.restaurant_orders
  ADD CONSTRAINT ro_status_check 
  CHECK (status IN ('active', 'completed', 'cancelled', 'voided', 'confirmed', 'preparing', 'paid', 'ready', 'pending', 'served', 'billed'));

ALTER TABLE public.saas_subscriptions 
  DROP CONSTRAINT IF EXISTS saas_sub_status_check;
ALTER TABLE public.saas_subscriptions
  ADD CONSTRAINT saas_sub_status_check 
  CHECK (status IN ('active', 'past_due', 'canceled', 'trialing', 'trial', 'pending_approval', 'suspended'));

-- 2. Time-Series Indexes for Analytics Performance
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_created_at ON public.restaurant_orders(created_at);
CREATE INDEX IF NOT EXISTS idx_pos_orders_created_at ON public.pos_orders(created_at);
CREATE INDEX IF NOT EXISTS idx_worker_attendance_date ON public.worker_attendance(date);
CREATE INDEX IF NOT EXISTS idx_daily_expenses_date ON public.daily_expenses(date);
CREATE INDEX IF NOT EXISTS idx_cash_register_date ON public.cash_register(date);

-- 3. Adding ON DELETE CASCADE to Prevent Orphaned Data

-- Mems -> Org
ALTER TABLE public.messes
  DROP CONSTRAINT IF EXISTS messes_org_id_fkey;
ALTER TABLE public.messes
  ADD CONSTRAINT messes_org_id_fkey
  FOREIGN KEY (org_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

-- Restaurant Orders -> Mess
ALTER TABLE public.restaurant_orders
  DROP CONSTRAINT IF EXISTS restaurant_orders_mess_id_fkey;
ALTER TABLE public.restaurant_orders
  ADD CONSTRAINT restaurant_orders_mess_id_fkey
  FOREIGN KEY (mess_id) REFERENCES public.messes(id) ON DELETE CASCADE;

-- POS Orders -> Mess
ALTER TABLE public.pos_orders
  DROP CONSTRAINT IF EXISTS pos_orders_mess_id_fkey;
ALTER TABLE public.pos_orders
  ADD CONSTRAINT pos_orders_mess_id_fkey
  FOREIGN KEY (mess_id) REFERENCES public.messes(id) ON DELETE CASCADE;

-- Subscribers -> Mess
ALTER TABLE public.subscribers
  DROP CONSTRAINT IF EXISTS subscribers_mess_id_fkey;
ALTER TABLE public.subscribers
  ADD CONSTRAINT subscribers_mess_id_fkey
  FOREIGN KEY (mess_id) REFERENCES public.messes(id) ON DELETE CASCADE;
