-- =====================================================
-- Migration 004b: Updated RPC — Defer KOT to confirmation
--
-- Changes from 003b:
--   - Order items status = 'pending' (not 'sent_to_kitchen')
--   - NO KOT created (deferred to staff confirmation)
--   - NO sent_to_kitchen_at timestamp
--   - Removed v_kot_number from order creation
--   - Removed v_kot_items building (moved to confirm step)
--
-- Run via psql: PGPASSWORD=... psql "postgresql://..." -f 004b_rpc_defer_kot.sql
-- =====================================================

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
AS $body$
DECLARE
    v_order_id UUID;
    v_order_number TEXT;
    v_subtotal NUMERIC := 0;
    v_tax_amount NUMERIC;
    v_total_amount NUMERIC;
    v_item JSONB;
    v_item_price NUMERIC;
    v_item_subtotal NUMERIC;
    v_item_quantity INTEGER;
    v_date_str TEXT;
    v_seq_val INTEGER;
    v_existing_id UUID;
    v_existing_order_num TEXT;
    v_existing_status TEXT;
    v_table_status VARCHAR;
    v_table_mess_id UUID;
    v_dish_name VARCHAR;
    v_dish_price NUMERIC;
BEGIN
    -- STEP 0: Idempotency check
    IF p_idempotency_key IS NOT NULL THEN
        v_existing_id := (
            SELECT id FROM public.restaurant_orders
            WHERE idempotency_key = p_idempotency_key LIMIT 1
        );

        IF v_existing_id IS NOT NULL THEN
            v_existing_order_num := (
                SELECT order_number FROM public.restaurant_orders
                WHERE id = v_existing_id
            );
            v_existing_status := (
                SELECT status FROM public.restaurant_orders
                WHERE id = v_existing_id
            );

            RETURN jsonb_build_object(
                'order_id', v_existing_id,
                'order_number', v_existing_order_num,
                'status', v_existing_status,
                'deduplicated', true
            );
        END IF;
    END IF;

    -- STEP 1: Validate table
    v_table_status := (
        SELECT status FROM public.restaurant_tables WHERE id = p_table_id
    );
    v_table_mess_id := (
        SELECT mess_id FROM public.restaurant_tables WHERE id = p_table_id
    );

    IF v_table_status IS NULL THEN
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

    -- STEP 2: Validate items and compute server-side prices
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
        v_dish_name := (
            SELECT name FROM public.dishes
            WHERE id = (v_item->>'dishId')::UUID
        );
        v_dish_price := (
            SELECT est_cost_per_portion FROM public.dishes
            WHERE id = (v_item->>'dishId')::UUID
        );

        IF v_dish_name IS NULL THEN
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
    END LOOP;

    -- STEP 3: Totals
    v_tax_amount := ROUND(v_subtotal * 0.05, 2);
    v_total_amount := v_subtotal + v_tax_amount;

    -- STEP 4: Order number (atomic sequence)
    v_date_str := to_char(now(), 'MMDD');
    v_seq_val := nextval('public.restaurant_order_seq');
    v_order_number := 'ORD-' || v_date_str || '-' || lpad(v_seq_val::TEXT, 4, '0');

    -- STEP 5: Insert order as PENDING (no KOT yet)
    -- KOT is created only when staff confirms the order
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

    -- STEP 6: Insert order items as PENDING (not sent to kitchen)
    -- No kot_number, no sent_to_kitchen_at — those are set on confirmation
    INSERT INTO public.restaurant_order_items (
        order_id, dish_id, variant_name,
        quantity, unit_price, subtotal,
        modifiers, cooking_notes,
        status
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
        'pending'
    FROM jsonb_array_elements(p_items) AS elem
    JOIN public.dishes d ON d.id = (elem->>'dishId')::UUID;

    -- STEP 7: Update table status (mark as occupied even for pending)
    UPDATE public.restaurant_tables
    SET status = 'occupied',
        current_order_id = v_order_id
    WHERE id = p_table_id
      AND status IN ('available', 'occupied', 'reserved');

    -- NO KOT CREATED HERE — deferred to staff confirmation

    -- Return result
    RETURN jsonb_build_object(
        'order_id', v_order_id,
        'order_number', v_order_number,
        'status', 'pending',
        'subtotal', v_subtotal,
        'tax_amount', v_tax_amount,
        'total_amount', v_total_amount,
        'deduplicated', false
    );
END;
$body$;

GRANT EXECUTE ON FUNCTION public.create_qr_order TO service_role;
