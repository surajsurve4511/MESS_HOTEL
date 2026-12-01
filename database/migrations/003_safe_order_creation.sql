-- =====================================================
-- Migration 003: Safe Atomic Order Creation
-- Fixes: race conditions, non-atomic writes, price trust
-- Run against Supabase PostgreSQL (SQL Editor)
-- =====================================================

-- ============================================
-- 1. SEQUENCES — Atomic number generation
--    Replaces COUNT(*)+1 and MAX()+1 patterns
-- ============================================

-- Order number sequence (daily counter appended to ORD-MMDD- prefix)
-- Reset this daily via pg_cron or application logic:
--   SELECT setval('restaurant_order_seq', 0, false);
CREATE SEQUENCE IF NOT EXISTS public.restaurant_order_seq
    START WITH 1
    INCREMENT BY 1
    NO MAXVALUE
    CACHE 1;

-- KOT number sequence (daily counter for kitchen tickets)
-- Reset this daily alongside order sequence
CREATE SEQUENCE IF NOT EXISTS public.restaurant_kot_seq
    START WITH 1
    INCREMENT BY 1
    NO MAXVALUE
    CACHE 1;

-- ============================================
-- 2. SCHEMA CHANGES — Idempotency + constraints
-- ============================================

-- Add idempotency_key to restaurant_orders (nullable for existing rows)
ALTER TABLE public.restaurant_orders
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Unique constraint on idempotency_key (only non-null values)
CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_orders_idempotency_key
    ON public.restaurant_orders(idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Unique constraint on (mess_id, order_number) to prevent duplicates
CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_orders_mess_order_number
    ON public.restaurant_orders(mess_id, order_number);

-- ============================================
-- 3. RPC FUNCTION — Atomic QR order creation
--    Everything in one transaction: order creation,
--    item insertion, KOT creation, table update.
--    Prices are verified from the dishes table.
-- ============================================

CREATE OR REPLACE FUNCTION public.create_qr_order(
    p_mess_id UUID,
    p_table_id UUID,
    p_items JSONB,
    p_customer_name TEXT DEFAULT 'QR Customer',
    p_customer_phone TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_order_id UUID;
    v_order_number TEXT;
    v_kot_number INTEGER;
    v_subtotal NUMERIC := 0;
    v_tax_amount NUMERIC;
    v_total_amount NUMERIC;
    v_item JSONB;
    v_item_price NUMERIC;
    v_item_subtotal NUMERIC;
    v_item_quantity INTEGER;
    v_date_str TEXT;
    v_seq_val INTEGER;
    v_kot_items JSONB := '[]'::JSONB;
    -- Scalar variables instead of RECORD types (avoids Supabase SQL editor parsing issues)
    v_existing_id UUID;
    v_existing_order_num TEXT;
    v_existing_kot INTEGER;
    v_table_status VARCHAR;
    v_table_mess_id UUID;
    v_dish_name VARCHAR;
    v_dish_price NUMERIC;
BEGIN
    -- ============================
    -- STEP 0: Idempotency check
    -- ============================
    IF p_idempotency_key IS NOT NULL THEN
        SELECT id, order_number
        INTO v_existing_id, v_existing_order_num
        FROM public.restaurant_orders
        WHERE idempotency_key = p_idempotency_key
        LIMIT 1;

        IF FOUND THEN
            SELECT kot_number INTO v_existing_kot
            FROM public.kitchen_order_tickets
            WHERE order_id = v_existing_id
            ORDER BY created_at DESC LIMIT 1;

            RETURN jsonb_build_object(
                'order_id', v_existing_id,
                'order_number', v_existing_order_num,
                'kot_number', v_existing_kot,
                'deduplicated', true
            );
        END IF;
    END IF;

    -- ============================
    -- STEP 1: Validate table
    -- ============================
    SELECT status, mess_id
    INTO v_table_status, v_table_mess_id
    FROM public.restaurant_tables
    WHERE id = p_table_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'TABLE_NOT_FOUND: Table does not exist'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_table_mess_id != p_mess_id THEN
        RAISE EXCEPTION 'TABLE_MISMATCH: Table does not belong to this restaurant'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_table_status IN ('blocked', 'dirty') THEN
        RAISE EXCEPTION 'TABLE_UNAVAILABLE: Table is currently unavailable'
            USING ERRCODE = 'P0001';
    END IF;

    -- ============================
    -- STEP 2: Validate items + compute prices server-side
    -- ============================
    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'INVALID_ITEMS: At least one item is required'
            USING ERRCODE = 'P0001';
    END IF;

    IF jsonb_array_length(p_items) > 50 THEN
        RAISE EXCEPTION 'INVALID_ITEMS: Maximum 50 items per order'
            USING ERRCODE = 'P0001';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        SELECT name, est_cost_per_portion
        INTO v_dish_name, v_dish_price
        FROM public.dishes
        WHERE id = (v_item->>'dishId')::UUID;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'INVALID_DISH: Dish not found'
                USING ERRCODE = 'P0001';
        END IF;

        v_item_quantity := COALESCE((v_item->>'quantity')::INTEGER, 1);

        IF v_item_quantity < 1 OR v_item_quantity > 99 THEN
            RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be between 1 and 99'
                USING ERRCODE = 'P0001';
        END IF;

        v_item_price := COALESCE(v_dish_price, 0);
        v_item_subtotal := v_item_price * v_item_quantity;
        v_subtotal := v_subtotal + v_item_subtotal;

        v_kot_items := v_kot_items || jsonb_build_object(
            'dishName', v_dish_name,
            'quantity', v_item_quantity,
            'variant', v_item->>'variantName',
            'modifiers', COALESCE(v_item->'modifiers', '[]'::JSONB),
            'notes', v_item->>'notes'
        );
    END LOOP;

    -- ============================
    -- STEP 3: Calculate totals
    -- ============================
    v_tax_amount := ROUND(v_subtotal * 0.05, 2);
    v_total_amount := v_subtotal + v_tax_amount;

    -- ============================
    -- STEP 4: Generate order number (atomic via sequence)
    -- ============================
    v_date_str := to_char(now(), 'MMDD');
    v_seq_val := nextval('public.restaurant_order_seq');
    v_order_number := 'ORD-' || v_date_str || '-' || lpad(v_seq_val::TEXT, 4, '0');

    -- ============================
    -- STEP 5: Generate KOT number (atomic via sequence)
    -- ============================
    v_kot_number := nextval('public.restaurant_kot_seq');

    -- ============================
    -- STEP 6: Insert order
    -- ============================
    INSERT INTO public.restaurant_orders (
        mess_id, order_number, order_type, table_id,
        customer_name, customer_phone,
        subtotal, tax_amount, total_amount,
        status, payment_status,
        idempotency_key, created_by, created_at
    ) VALUES (
        p_mess_id, v_order_number, 'dine_in', p_table_id,
        COALESCE(p_customer_name, 'QR Customer'), p_customer_phone,
        v_subtotal, v_tax_amount, v_total_amount,
        'pending', 'unpaid',
        p_idempotency_key, NULL, now()
    )
    RETURNING id INTO v_order_id;

    -- ============================
    -- STEP 7: Insert order items (server-verified prices)
    -- ============================
    INSERT INTO public.restaurant_order_items (
        order_id, dish_id, variant_name,
        quantity, unit_price, subtotal,
        modifiers, cooking_notes,
        status, sent_to_kitchen_at, kot_number
    )
    SELECT
        v_order_id,
        (elem->>'dishId')::UUID,
        elem->>'variantName',
        COALESCE((elem->>'quantity')::INTEGER, 1),
        d.est_cost_per_portion,
        d.est_cost_per_portion * COALESCE((elem->>'quantity')::INTEGER, 1),
        COALESCE(elem->'modifiers', '[]'::JSONB),
        elem->>'notes',
        'sent_to_kitchen',
        now(),
        v_kot_number
    FROM jsonb_array_elements(p_items) AS elem
    JOIN public.dishes d ON d.id = (elem->>'dishId')::UUID;

    -- ============================
    -- STEP 8: Create Kitchen Order Ticket
    -- ============================
    INSERT INTO public.kitchen_order_tickets (
        mess_id, order_id, kot_number,
        station, status, items, created_at
    ) VALUES (
        p_mess_id, v_order_id, v_kot_number,
        'Main Kitchen', 'new', v_kot_items, now()
    );

    -- ============================
    -- STEP 9: Update table status
    -- ============================
    UPDATE public.restaurant_tables
    SET status = 'occupied',
        current_order_id = v_order_id
    WHERE id = p_table_id
      AND status IN ('available', 'occupied', 'reserved');

    -- ============================
    -- DONE: Return result
    -- ============================
    RETURN jsonb_build_object(
        'order_id', v_order_id,
        'order_number', v_order_number,
        'kot_number', v_kot_number,
        'subtotal', v_subtotal,
        'tax_amount', v_tax_amount,
        'total_amount', v_total_amount,
        'deduplicated', false
    );
END;
$$;

-- Grant execute to service role (used by backend)
GRANT EXECUTE ON FUNCTION public.create_qr_order TO service_role;

-- ============================================
-- 4. HELPER: Daily sequence reset function
--    Call via pg_cron at midnight, or from app
-- ============================================

CREATE OR REPLACE FUNCTION public.reset_daily_sequences()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    PERFORM setval('public.restaurant_order_seq', 0, false);
    PERFORM setval('public.restaurant_kot_seq', 0, false);
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_daily_sequences TO service_role;

-- ============================================
-- 5. HELPER: nextval wrapper for Supabase client
--    The Supabase JS client can't run raw SQL,
--    so we expose nextval() as an RPC function.
--    Used by the staff-side order creation in
--    restaurant.js to share the same sequences.
-- ============================================

CREATE OR REPLACE FUNCTION public.nextval_text(seq_name TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN nextval(seq_name);
END;
$$;

GRANT EXECUTE ON FUNCTION public.nextval_text TO service_role;
