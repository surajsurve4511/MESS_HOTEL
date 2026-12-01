-- Forward proposal after installed migration 032. Codex, 2026-10-12.
-- Preserve every sequence digit in QR order numbers; PostgreSQL lpad truncates
-- values longer than its width. Retained receipts, rows and sequence positions
-- are unchanged. Number/install only after the current installed-history review.
BEGIN;
DO $sequence_width_preflight$
BEGIN
 IF to_regprocedure('public.create_qr_order(uuid,uuid,jsonb,text,text,text)') IS NULL
  OR to_regprocedure('public.create_session_qr_order(uuid,jsonb,text,text,text,boolean)') IS NULL
  OR to_regprocedure('public.restaurant_price_items(uuid,jsonb)') IS NULL
 THEN RAISE EXCEPTION 'RESTAURANT_INTEGRITY_BASELINE_REQUIRED'; END IF;
END;
$sequence_width_preflight$;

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
SECURITY DEFINER SET search_path=pg_catalog
AS $body$
DECLARE
    v_lines JSONB;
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
    v_seq_val BIGINT;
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

    -- Price and snapshot exactly the allowed selections at this location.
    v_lines := public.restaurant_price_items(p_mess_id,p_items);
    SELECT sum((line->>'subtotal')::NUMERIC) INTO v_subtotal FROM jsonb_array_elements(v_lines) line;

    -- STEP 3: Totals
    v_tax_amount := ROUND(v_subtotal * 0.05, 2);
    v_total_amount := v_subtotal + v_tax_amount;

    -- STEP 4: Order number (atomic sequence)
    v_date_str := to_char(now(), 'MMDD');
    v_seq_val := nextval('public.restaurant_order_seq');
    v_order_number := 'ORD-' || v_date_str || '-' || lpad(v_seq_val::TEXT, GREATEST(4, length(v_seq_val::TEXT)), '0');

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
        (elem->>'dish_id')::UUID,
        elem->>'variant_name',
        (elem->>'quantity')::INTEGER,
        (elem->>'unit_price')::NUMERIC,
        (elem->>'subtotal')::NUMERIC,
        elem->'modifiers',
        elem->>'cooking_notes',
        'pending'
    FROM jsonb_array_elements(v_lines) AS elem;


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

REVOKE ALL ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT) TO service_role;

COMMIT;
