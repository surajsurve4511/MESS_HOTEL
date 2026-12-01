-- =====================================================
-- Restaurant Management Tables Migration
-- Run against Supabase PostgreSQL
-- =====================================================

-- 1. Restaurant Floors / Sections
CREATE TABLE IF NOT EXISTS public.restaurant_floors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    sort_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT true
);

-- 2. Restaurant Tables
CREATE TABLE IF NOT EXISTS public.restaurant_tables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    floor_id UUID REFERENCES public.restaurant_floors(id) ON DELETE CASCADE,
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    table_number VARCHAR NOT NULL,
    capacity INTEGER DEFAULT 4,
    shape VARCHAR DEFAULT 'square',
    status VARCHAR DEFAULT 'available',
    position_x NUMERIC DEFAULT 0,
    position_y NUMERIC DEFAULT 0,
    current_order_id UUID,
    qr_code TEXT,
    UNIQUE(mess_id, table_number)
);

-- 3. Dish Variants (Half/Full, Small/Medium/Large)
CREATE TABLE IF NOT EXISTS public.dish_variants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dish_id UUID REFERENCES public.dishes(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    price NUMERIC NOT NULL,
    is_default BOOLEAN DEFAULT false,
    sort_order INTEGER DEFAULT 0
);

-- 4. Modifier Groups (Spice Level, Toppings, etc.)
CREATE TABLE IF NOT EXISTS public.modifier_groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    selection_type VARCHAR DEFAULT 'single',
    min_select INTEGER DEFAULT 0,
    max_select INTEGER DEFAULT 1,
    is_required BOOLEAN DEFAULT false
);

-- 5. Modifier Options
CREATE TABLE IF NOT EXISTS public.modifier_options (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id UUID REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    price_add NUMERIC DEFAULT 0,
    is_default BOOLEAN DEFAULT false,
    sort_order INTEGER DEFAULT 0
);

-- 6. Dish ↔ Modifier Group Link
CREATE TABLE IF NOT EXISTS public.dish_modifier_groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dish_id UUID REFERENCES public.dishes(id) ON DELETE CASCADE,
    group_id UUID REFERENCES public.modifier_groups(id) ON DELETE CASCADE
);

-- 7. Restaurant Orders
CREATE TABLE IF NOT EXISTS public.restaurant_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    order_number VARCHAR NOT NULL,
    order_type VARCHAR NOT NULL DEFAULT 'dine_in',
    table_id UUID REFERENCES public.restaurant_tables(id),
    waiter_id UUID REFERENCES public.profiles(id),
    customer_name VARCHAR,
    customer_phone VARCHAR,
    customer_id UUID,
    covers INTEGER DEFAULT 1,
    status VARCHAR DEFAULT 'active',
    subtotal NUMERIC DEFAULT 0,
    discount_type VARCHAR,
    discount_value NUMERIC DEFAULT 0,
    discount_reason VARCHAR,
    tax_amount NUMERIC DEFAULT 0,
    service_charge NUMERIC DEFAULT 0,
    packing_charge NUMERIC DEFAULT 0,
    delivery_charge NUMERIC DEFAULT 0,
    tip_amount NUMERIC DEFAULT 0,
    total_amount NUMERIC DEFAULT 0,
    round_off NUMERIC DEFAULT 0,
    payment_status VARCHAR DEFAULT 'unpaid',
    payment_method VARCHAR,
    payment_splits JSONB DEFAULT '[]',
    delivery_address TEXT,
    delivery_partner VARCHAR,
    delivery_partner_order_id VARCHAR,
    delivery_status VARCHAR,
    estimated_delivery TIMESTAMPTZ,
    special_instructions TEXT,
    voided_by UUID REFERENCES public.profiles(id),
    void_reason TEXT,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    billed_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ
);

-- 8. Restaurant Order Items
CREATE TABLE IF NOT EXISTS public.restaurant_order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES public.restaurant_orders(id) ON DELETE CASCADE,
    dish_id UUID REFERENCES public.dishes(id),
    variant_name VARCHAR,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price NUMERIC NOT NULL,
    subtotal NUMERIC NOT NULL,
    modifiers JSONB DEFAULT '[]',
    cooking_notes VARCHAR,
    status VARCHAR DEFAULT 'pending',
    sent_to_kitchen_at TIMESTAMPTZ,
    ready_at TIMESTAMPTZ,
    served_at TIMESTAMPTZ,
    cancelled_by UUID REFERENCES public.profiles(id),
    cancel_reason VARCHAR,
    is_complimentary BOOLEAN DEFAULT false,
    is_returned BOOLEAN DEFAULT false,
    return_reason VARCHAR,
    kot_number INTEGER
);

-- 9. Kitchen Order Tickets (KOT)
CREATE TABLE IF NOT EXISTS public.kitchen_order_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    order_id UUID REFERENCES public.restaurant_orders(id) ON DELETE CASCADE,
    kot_number INTEGER NOT NULL,
    station VARCHAR DEFAULT 'main',
    status VARCHAR DEFAULT 'new',
    items JSONB NOT NULL DEFAULT '[]',
    printed_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    ready_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 10. Restaurant Customers (CRM + Loyalty)
CREATE TABLE IF NOT EXISTS public.restaurant_customers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    phone VARCHAR,
    email VARCHAR,
    date_of_birth DATE,
    anniversary DATE,
    loyalty_points INTEGER DEFAULT 0,
    total_visits INTEGER DEFAULT 0,
    total_spent NUMERIC DEFAULT 0,
    avg_order_value NUMERIC DEFAULT 0,
    favourite_dishes JSONB DEFAULT '[]',
    dietary_pref JSONB DEFAULT '[]',
    tags JSONB DEFAULT '[]',
    last_visit_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 11. Table Reservations
CREATE TABLE IF NOT EXISTS public.table_reservations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.restaurant_customers(id),
    customer_name VARCHAR NOT NULL,
    customer_phone VARCHAR NOT NULL,
    party_size INTEGER NOT NULL DEFAULT 2,
    date DATE NOT NULL,
    time_slot TIME NOT NULL,
    duration_mins INTEGER DEFAULT 90,
    table_id UUID REFERENCES public.restaurant_tables(id),
    status VARCHAR DEFAULT 'confirmed',
    special_requests TEXT,
    source VARCHAR DEFAULT 'phone',
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 12. Waitlist
CREATE TABLE IF NOT EXISTS public.waitlist (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    customer_name VARCHAR NOT NULL,
    customer_phone VARCHAR,
    party_size INTEGER NOT NULL DEFAULT 2,
    estimated_wait_mins INTEGER,
    status VARCHAR DEFAULT 'waiting',
    added_at TIMESTAMPTZ DEFAULT now(),
    notified_at TIMESTAMPTZ,
    seated_at TIMESTAMPTZ
);

-- 13. Daily Expenses
CREATE TABLE IF NOT EXISTS public.daily_expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    date DATE DEFAULT CURRENT_DATE,
    category VARCHAR NOT NULL,
    description VARCHAR,
    amount NUMERIC NOT NULL,
    payment_method VARCHAR DEFAULT 'cash',
    vendor_name VARCHAR,
    receipt_url TEXT,
    recorded_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 14. Cash Register
CREATE TABLE IF NOT EXISTS public.cash_register (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    date DATE DEFAULT CURRENT_DATE,
    opening_cash NUMERIC DEFAULT 0,
    total_cash_sales NUMERIC DEFAULT 0,
    total_card_sales NUMERIC DEFAULT 0,
    total_upi_sales NUMERIC DEFAULT 0,
    total_online_sales NUMERIC DEFAULT 0,
    total_expenses NUMERIC DEFAULT 0,
    tips_collected NUMERIC DEFAULT 0,
    expected_closing NUMERIC DEFAULT 0,
    actual_closing NUMERIC DEFAULT 0,
    variance NUMERIC DEFAULT 0,
    notes TEXT,
    closed_by UUID REFERENCES public.profiles(id),
    closed_at TIMESTAMPTZ
);

-- 15. Checklist Templates (Opening / Closing)
CREATE TABLE IF NOT EXISTS public.checklist_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    name VARCHAR NOT NULL,
    type VARCHAR DEFAULT 'opening',
    items JSONB NOT NULL DEFAULT '[]'
);

-- 16. Checklist Logs
CREATE TABLE IF NOT EXISTS public.checklist_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    template_id UUID REFERENCES public.checklist_templates(id) ON DELETE CASCADE,
    mess_id UUID REFERENCES public.messes(id) ON DELETE CASCADE,
    date DATE DEFAULT CURRENT_DATE,
    completed_items JSONB DEFAULT '[]',
    status VARCHAR DEFAULT 'in_progress',
    completed_by UUID REFERENCES public.profiles(id),
    completed_at TIMESTAMPTZ
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_mess_id ON public.restaurant_orders(mess_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_status ON public.restaurant_orders(status);
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_created_at ON public.restaurant_orders(created_at);
CREATE INDEX IF NOT EXISTS idx_restaurant_order_items_order_id ON public.restaurant_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_order_items_status ON public.restaurant_order_items(status);
CREATE INDEX IF NOT EXISTS idx_restaurant_tables_mess_id ON public.restaurant_tables(mess_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_tables_status ON public.restaurant_tables(status);
CREATE INDEX IF NOT EXISTS idx_kitchen_order_tickets_mess_id ON public.kitchen_order_tickets(mess_id);
CREATE INDEX IF NOT EXISTS idx_kitchen_order_tickets_status ON public.kitchen_order_tickets(status);
CREATE INDEX IF NOT EXISTS idx_restaurant_customers_org_id ON public.restaurant_customers(org_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_customers_phone ON public.restaurant_customers(phone);
CREATE INDEX IF NOT EXISTS idx_table_reservations_mess_id ON public.table_reservations(mess_id);
CREATE INDEX IF NOT EXISTS idx_table_reservations_date ON public.table_reservations(date);
CREATE INDEX IF NOT EXISTS idx_daily_expenses_mess_id ON public.daily_expenses(mess_id);
CREATE INDEX IF NOT EXISTS idx_daily_expenses_date ON public.daily_expenses(date);
