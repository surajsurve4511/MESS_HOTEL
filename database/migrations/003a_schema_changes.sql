-- =====================================================
-- Migration 003a: Schema changes (run FIRST)
-- =====================================================

-- 1. Sequences
CREATE SEQUENCE IF NOT EXISTS public.restaurant_order_seq START WITH 1 INCREMENT BY 1 NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS public.restaurant_kot_seq START WITH 1 INCREMENT BY 1 NO MAXVALUE CACHE 1;

-- 2. Add idempotency column
ALTER TABLE public.restaurant_orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- 3. Unique index on idempotency_key (partial — only non-null)
CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_orders_idempotency_key
    ON public.restaurant_orders(idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- 4. Unique index on (mess_id, order_number)
CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_orders_mess_order_number
    ON public.restaurant_orders(mess_id, order_number);
