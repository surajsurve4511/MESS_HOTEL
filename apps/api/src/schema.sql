-- MessMaster Pro — Full Database Schema for PostgreSQL 18
-- Run this against your local PostgreSQL to create all tables

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================
-- 1. Organizations
-- ============================================
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 2. Profiles (all users)
-- ============================================
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(255) UNIQUE,
    password_hash VARCHAR(255),
    avatar_url TEXT,
    language_pref VARCHAR(10) DEFAULT 'en',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add FK from organizations to profiles
ALTER TABLE organizations
    ADD CONSTRAINT fk_org_owner FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE SET NULL;

-- ============================================
-- 3. Roles
-- ============================================
CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    permissions JSONB DEFAULT '{}',
    is_system BOOLEAN DEFAULT false
);

-- ============================================
-- 4. User-Mess-Roles (who has what role where)
-- ============================================
CREATE TABLE IF NOT EXISTS user_mess_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    mess_id UUID,
    role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
    granted_by UUID REFERENCES profiles(id),
    granted_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 5. Messes
-- ============================================
CREATE TABLE IF NOT EXISTS messes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    address TEXT,
    coords JSONB,
    capacity INT DEFAULT 100,
    timezone VARCHAR(50) DEFAULT 'Asia/Kolkata',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE user_mess_roles
    ADD CONSTRAINT fk_umr_mess FOREIGN KEY (mess_id) REFERENCES messes(id) ON DELETE CASCADE;

-- ============================================
-- 6. Dishes (Dish Library)
-- ============================================
CREATE TABLE IF NOT EXISTS dishes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100),
    is_veg BOOLEAN DEFAULT true,
    prep_time_mins INT DEFAULT 30,
    est_cost_per_portion NUMERIC(10,2) DEFAULT 0,
    notes TEXT,
    image_url TEXT
);

-- ============================================
-- 7. Ingredients
-- ============================================
CREATE TABLE IF NOT EXISTS ingredients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    unit VARCHAR(50),
    category VARCHAR(50), -- dry/fresh/dairy/spice
    is_central BOOLEAN DEFAULT false
);

-- ============================================
-- 8. Dish Ingredients (Recipe mapping)
-- ============================================
CREATE TABLE IF NOT EXISTS dish_ingredients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dish_id UUID REFERENCES dishes(id) ON DELETE CASCADE,
    ingredient_id UUID REFERENCES ingredients(id) ON DELETE CASCADE,
    qty_per_portion NUMERIC(10,3) DEFAULT 0,
    unit VARCHAR(50)
);

-- ============================================
-- 9. Menu Weeks
-- ============================================
CREATE TABLE IF NOT EXISTS menu_weeks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    week_start_date DATE NOT NULL,
    status VARCHAR(20) DEFAULT 'draft', -- draft / published
    published_at TIMESTAMPTZ,
    created_by UUID REFERENCES profiles(id)
);

-- ============================================
-- 10. Menu Slots
-- ============================================
CREATE TABLE IF NOT EXISTS menu_slots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    menu_week_id UUID REFERENCES menu_weeks(id) ON DELETE CASCADE,
    day_of_week INT CHECK (day_of_week BETWEEN 1 AND 7),
    meal_type VARCHAR(20), -- breakfast/lunch/snacks/dinner
    dishes JSONB DEFAULT '[]',
    portions INT DEFAULT 50,
    notes TEXT
);

-- ============================================
-- 11. Central Store
-- ============================================
CREATE TABLE IF NOT EXISTS central_store (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    ingredient_id UUID REFERENCES ingredients(id) ON DELETE CASCADE,
    current_stock NUMERIC(10,3) DEFAULT 0,
    reorder_threshold NUMERIC(10,3) DEFAULT 0,
    unit_cost NUMERIC(10,2) DEFAULT 0,
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 12. Mess Inventory (per-mess stock)
-- ============================================
CREATE TABLE IF NOT EXISTS mess_inventory (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    ingredient_id UUID REFERENCES ingredients(id) ON DELETE CASCADE,
    current_stock NUMERIC(10,3) DEFAULT 0,
    reorder_threshold NUMERIC(10,3) DEFAULT 5,
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 13. Inventory Transactions (audit trail)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory_txns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source VARCHAR(20), -- central / mess
    location_id UUID,
    ingredient_id UUID REFERENCES ingredients(id),
    type VARCHAR(20), -- in / out / waste / adjustment
    qty NUMERIC(10,3),
    reference_id UUID,
    done_by UUID REFERENCES profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 14. Suppliers
-- ============================================
CREATE TABLE IF NOT EXISTS suppliers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    type VARCHAR(20), -- central / local
    items_supplied TEXT,
    payment_terms TEXT
);

-- ============================================
-- 15. Central Purchase Orders
-- ============================================
CREATE TABLE IF NOT EXISTS central_purchase_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    supplier_id UUID REFERENCES suppliers(id),
    status VARCHAR(20) DEFAULT 'pending',
    items JSONB DEFAULT '[]',
    total_cost NUMERIC(12,2) DEFAULT 0,
    approved_by UUID REFERENCES profiles(id),
    expected_at TIMESTAMPTZ
);

-- ============================================
-- 16. Local Purchase Requests
-- ============================================
CREATE TABLE IF NOT EXISTS local_purchase_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    requested_by UUID REFERENCES profiles(id),
    items JSONB DEFAULT '[]',
    estimated_cost NUMERIC(10,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'pending',
    approved_by UUID REFERENCES profiles(id),
    budget_approved NUMERIC(10,2)
);

-- ============================================
-- 17. Dispatch Orders
-- ============================================
CREATE TABLE IF NOT EXISTS dispatch_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    to_mess_id UUID REFERENCES messes(id),
    items JSONB DEFAULT '[]',
    assigned_to UUID REFERENCES profiles(id),
    status VARCHAR(20) DEFAULT 'pending',
    scheduled_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

-- ============================================
-- 18. Dispatch Stops
-- ============================================
CREATE TABLE IF NOT EXISTS dispatch_stops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dispatch_order_id UUID REFERENCES dispatch_orders(id) ON DELETE CASCADE,
    mess_id UUID REFERENCES messes(id),
    items JSONB DEFAULT '[]',
    stop_order INT DEFAULT 1,
    status VARCHAR(20) DEFAULT 'pending',
    confirmed_by UUID REFERENCES profiles(id),
    confirmed_at TIMESTAMPTZ
);

-- ============================================
-- 19. Dispatch Variances
-- ============================================
CREATE TABLE IF NOT EXISTS dispatch_variances (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dispatch_stop_id UUID REFERENCES dispatch_stops(id) ON DELETE CASCADE,
    ingredient_id UUID REFERENCES ingredients(id),
    dispatched_qty NUMERIC(10,3),
    received_qty NUMERIC(10,3),
    reason TEXT
);

-- ============================================
-- 20. Workers
-- ============================================
CREATE TABLE IF NOT EXISTS workers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    role_id UUID REFERENCES roles(id),
    shift_start TIME,
    shift_end TIME,
    salary_monthly NUMERIC(10,2) DEFAULT 0,
    joining_date DATE DEFAULT CURRENT_DATE,
    status VARCHAR(20) DEFAULT 'active'
);

-- ============================================
-- 21. Worker Attendance
-- ============================================
CREATE TABLE IF NOT EXISTS worker_attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    worker_id UUID REFERENCES workers(id) ON DELETE CASCADE,
    mess_id UUID REFERENCES messes(id),
    date DATE DEFAULT CURRENT_DATE,
    status VARCHAR(20) DEFAULT 'present', -- present/absent/late/half_day
    check_in TIMESTAMPTZ,
    check_out TIMESTAMPTZ,
    marked_by UUID REFERENCES profiles(id)
);

-- ============================================
-- 22. Worker Salary Records
-- ============================================
CREATE TABLE IF NOT EXISTS worker_salary_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    worker_id UUID REFERENCES workers(id) ON DELETE CASCADE,
    month DATE,
    days_present INT DEFAULT 0,
    working_days INT DEFAULT 26,
    payable_salary NUMERIC(10,2) DEFAULT 0,
    paid_at TIMESTAMPTZ,
    paid_by UUID REFERENCES profiles(id)
);

-- ============================================
-- 23. Tasks
-- ============================================
CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    type VARCHAR(50),
    title VARCHAR(500) NOT NULL,
    description TEXT,
    assigned_to UUID REFERENCES profiles(id),
    priority VARCHAR(20) DEFAULT 'normal', -- low/normal/high/critical
    status VARCHAR(20) DEFAULT 'open', -- open/assigned/in_progress/done/overdue
    due_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    linked_menu_slot_id UUID,
    linked_dispatch_id UUID,
    linked_lpr_id UUID,
    created_by UUID REFERENCES profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 24. Task Comments
-- ============================================
CREATE TABLE IF NOT EXISTS task_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    task_id UUID REFERENCES tasks(id) ON DELETE CASCADE,
    author_id UUID REFERENCES profiles(id),
    content TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 25. Subscription Plans
-- ============================================
CREATE TABLE IF NOT EXISTS subscription_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    meals_included JSONB DEFAULT '["breakfast","lunch","dinner"]',
    price_monthly NUMERIC(10,2) DEFAULT 0,
    price_per_meal NUMERIC(10,2) DEFAULT 0,
    absence_credit BOOLEAN DEFAULT false
);

-- ============================================
-- 25b. SaaS Subscriptions
-- ============================================
CREATE TABLE IF NOT EXISTS saas_subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    plan_name VARCHAR(50) NOT NULL DEFAULT 'starter',
    status VARCHAR(30) NOT NULL DEFAULT 'trial',
    current_period_end TIMESTAMPTZ,
    notes TEXT,
    stripe_subscription_id VARCHAR(255),
    stripe_price_id VARCHAR(255),
    razorpay_subscription_id VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (org_id)
);

ALTER TABLE organizations ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS razorpay_customer_id VARCHAR(255);

-- ============================================
-- 26. Subscribers
-- ============================================
CREATE TABLE IF NOT EXISTS subscribers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    plan_id UUID REFERENCES subscription_plans(id),
    start_date DATE DEFAULT CURRENT_DATE,
    end_date DATE,
    balance_credits NUMERIC(10,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'active', -- active/paused/cancelled/expired
    qr_code TEXT
);

-- ============================================
-- 27. Subscriber Attendance
-- ============================================
CREATE TABLE IF NOT EXISTS subscriber_attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    subscriber_id UUID REFERENCES subscribers(id) ON DELETE CASCADE,
    date DATE DEFAULT CURRENT_DATE,
    meal_type VARCHAR(20),
    status VARCHAR(20) DEFAULT 'present', -- present/absent/credit
    cutoff_passed BOOLEAN DEFAULT false,
    marked_by UUID REFERENCES profiles(id),
    marked_at TIMESTAMPTZ,
    scan_verified BOOLEAN DEFAULT false
);

-- ============================================
-- 28. Invoices
-- ============================================
CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subscriber_id UUID REFERENCES subscribers(id) ON DELETE CASCADE,
    mess_id UUID REFERENCES messes(id),
    month DATE,
    total_slots INT DEFAULT 0,
    present_count INT DEFAULT 0,
    absent_count INT DEFAULT 0,
    credits NUMERIC(10,2) DEFAULT 0,
    amount_due NUMERIC(10,2) DEFAULT 0,
    status VARCHAR(20) DEFAULT 'generated', -- generated/sent/paid/overdue
    generated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 29. Payments
-- ============================================
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE,
    amount NUMERIC(10,2) DEFAULT 0,
    method VARCHAR(20), -- cash/upi/card/bank_transfer
    reference VARCHAR(255),
    recorded_by UUID REFERENCES profiles(id),
    paid_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 30. Subscriber Feedback
-- ============================================
CREATE TABLE IF NOT EXISTS subscriber_feedback (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    subscriber_id UUID REFERENCES subscribers(id),
    date DATE DEFAULT CURRENT_DATE,
    meal_type VARCHAR(20),
    rating INT CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 31. Inspection Visits
-- ============================================
CREATE TABLE IF NOT EXISTS inspection_visits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    visited_by UUID REFERENCES profiles(id),
    visit_date DATE DEFAULT CURRENT_DATE,
    duration_mins INT,
    notes TEXT,
    follow_up_tasks JSONB DEFAULT '[]'
);

-- ============================================
-- 32. Notifications
-- ============================================
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    type VARCHAR(50),
    title VARCHAR(255),
    body TEXT,
    metadata JSONB DEFAULT '{}',
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 33. Audit Logs (append-only)
-- ============================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id),
    actor_id UUID REFERENCES profiles(id),
    action VARCHAR(50),
    entity_type VARCHAR(50),
    entity_id UUID,
    old_val JSONB,
    new_val JSONB,
    ip VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 34. POS Orders (Walk-ins)
-- ============================================
CREATE TABLE IF NOT EXISTS pos_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mess_id UUID REFERENCES messes(id) ON DELETE CASCADE,
    recorded_by UUID REFERENCES profiles(id),
    customer_name VARCHAR(255),
    customer_phone VARCHAR(20),
    total_amount NUMERIC(10,2) NOT NULL,
    payment_method VARCHAR(50), -- cash/upi/card
    status VARCHAR(20) DEFAULT 'completed', -- completed / cancelled
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 35. POS Order Items
-- ============================================
CREATE TABLE IF NOT EXISTS pos_order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES pos_orders(id) ON DELETE CASCADE,
    dish_id UUID REFERENCES dishes(id),
    qty INT NOT NULL,
    unit_price NUMERIC(10,2) NOT NULL,
    subtotal NUMERIC(10,2) NOT NULL
);

-- ============================================
-- 36. Task Credits (gamification / worker performance tracking)
-- ============================================
CREATE TABLE IF NOT EXISTS task_credits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    worker_id UUID REFERENCES workers(id) ON DELETE CASCADE,
    task_id UUID REFERENCES tasks(id) ON DELETE CASCADE,
    credits INT DEFAULT 0,
    task_type VARCHAR(50),
    month DATE,
    earned_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- Indexes for performance
-- ============================================
CREATE INDEX IF NOT EXISTS idx_messes_org ON messes(org_id);
CREATE INDEX IF NOT EXISTS idx_profiles_org ON profiles(org_id);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
CREATE INDEX IF NOT EXISTS idx_workers_mess ON workers(mess_id);
CREATE INDEX IF NOT EXISTS idx_subscribers_mess ON subscribers(mess_id);
CREATE INDEX IF NOT EXISTS idx_tasks_mess ON tasks(mess_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_subscriber_attendance_date ON subscriber_attendance(date);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_org ON audit_logs(org_id);

-- Done!
SELECT 'MessMaster Pro schema created successfully!' AS result;
