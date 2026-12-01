-- ================================================================
-- Migration: 008_restaurant_rls.sql
-- Purpose:   Enable Row-Level Security on all unprotected restaurant tables
-- Author:    MessMaster Security Hardening
-- Date:      2026-04-25
--
-- SAFETY:
--   - Idempotent: DROP POLICY IF EXISTS before CREATE
--   - Backend uses supabaseAdmin (service_role) which bypasses RLS
--   - QR flow uses create_qr_order RPC with SECURITY DEFINER
--   - No application code changes required
--
-- IMPORTANT:
--   The Express backend authenticates via JWT middleware and then
--   uses supabaseAdmin (service_role) for ALL database operations.
--   service_role bypasses RLS entirely. Therefore these policies
--   only protect against:
--     1. Direct Supabase client access from the frontend
--     2. Rogue/leaked anon keys
--     3. Future frontend-direct queries
-- ================================================================

-- ────────────────────────────────────────────────────────────────
-- STEP 1: HELPER FUNCTIONS
-- ────────────────────────────────────────────────────────────────

-- Returns the org_id of the currently authenticated user
CREATE OR REPLACE FUNCTION auth_org_id()
RETURNS uuid
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT org_id FROM profiles WHERE id = auth.uid()
$$;

-- Returns array of mess_ids the current user has roles in
CREATE OR REPLACE FUNCTION auth_mess_ids()
RETURNS uuid[]
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(mess_id), '{}')
  FROM user_mess_roles
  WHERE user_id = auth.uid()
$$;


-- ════════════════════════════════════════════════════════════════
-- STEP 2: ENABLE RLS ON ALL UNPROTECTED TABLES
-- ════════════════════════════════════════════════════════════════

-- TIER 1 — Critical (order/payment data)
ALTER TABLE restaurant_orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_order_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE kitchen_order_tickets   ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_sessions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_log        ENABLE ROW LEVEL SECURITY;

-- TIER 2 — Operational
ALTER TABLE restaurant_tables       ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_reservations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_customers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_expenses          ENABLE ROW LEVEL SECURITY;
ALTER TABLE waitlist                ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_register           ENABLE ROW LEVEL SECURITY;

-- TIER 3 — Config
ALTER TABLE restaurant_floors       ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish_variants           ENABLE ROW LEVEL SECURITY;
ALTER TABLE modifier_groups         ENABLE ROW LEVEL SECURITY;
ALTER TABLE modifier_options        ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish_modifier_groups    ENABLE ROW LEVEL SECURITY;

-- TIER 4 — Checklists
ALTER TABLE checklist_templates     ENABLE ROW LEVEL SECURITY;
ALTER TABLE checklist_logs          ENABLE ROW LEVEL SECURITY;


-- ════════════════════════════════════════════════════════════════
-- STEP 3: POLICIES — TIER 1 (Critical)
-- ════════════════════════════════════════════════════════════════

-- ──────────── restaurant_orders ────────────
-- Pattern: mess_id = ANY(auth_mess_ids())
-- Note: restaurant_orders has mess_id but NOT org_id directly.
--       We use mess_id membership which is more precise.

DROP POLICY IF EXISTS "Orders: staff can view own mess orders" ON restaurant_orders;
CREATE POLICY "Orders: staff can view own mess orders"
  ON restaurant_orders FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Orders: staff can create orders" ON restaurant_orders;
CREATE POLICY "Orders: staff can create orders"
  ON restaurant_orders FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Orders: staff can update own mess orders" ON restaurant_orders;
CREATE POLICY "Orders: staff can update own mess orders"
  ON restaurant_orders FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()))
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

-- No DELETE policy — orders are never deleted
DROP POLICY IF EXISTS "Orders: no delete" ON restaurant_orders;
CREATE POLICY "Orders: no delete"
  ON restaurant_orders FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── restaurant_order_items ────────────
-- Pattern: parent order lookup via order_id

DROP POLICY IF EXISTS "Order items: staff can view" ON restaurant_order_items;
CREATE POLICY "Order items: staff can view"
  ON restaurant_order_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM restaurant_orders ro
      WHERE ro.id = restaurant_order_items.order_id
      AND ro.mess_id = ANY(auth_mess_ids())
    )
  );

DROP POLICY IF EXISTS "Order items: staff can insert" ON restaurant_order_items;
CREATE POLICY "Order items: staff can insert"
  ON restaurant_order_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM restaurant_orders ro
      WHERE ro.id = restaurant_order_items.order_id
      AND ro.mess_id = ANY(auth_mess_ids())
    )
  );

DROP POLICY IF EXISTS "Order items: staff can update" ON restaurant_order_items;
CREATE POLICY "Order items: staff can update"
  ON restaurant_order_items FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM restaurant_orders ro
      WHERE ro.id = restaurant_order_items.order_id
      AND ro.mess_id = ANY(auth_mess_ids())
    )
  );

DROP POLICY IF EXISTS "Order items: no delete" ON restaurant_order_items;
CREATE POLICY "Order items: no delete"
  ON restaurant_order_items FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── kitchen_order_tickets ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "KOT: staff can view" ON kitchen_order_tickets;
CREATE POLICY "KOT: staff can view"
  ON kitchen_order_tickets FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "KOT: staff can create" ON kitchen_order_tickets;
CREATE POLICY "KOT: staff can create"
  ON kitchen_order_tickets FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "KOT: staff can update" ON kitchen_order_tickets;
CREATE POLICY "KOT: staff can update"
  ON kitchen_order_tickets FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "KOT: no delete" ON kitchen_order_tickets;
CREATE POLICY "KOT: no delete"
  ON kitchen_order_tickets FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── table_sessions ────────────
-- Pattern: direct mess_id
-- NOTE: QR flow creates sessions via service_role (publicQR.js uses supabaseAdmin)
--       so no anon policy is needed.

DROP POLICY IF EXISTS "Sessions: staff can view" ON table_sessions;
CREATE POLICY "Sessions: staff can view"
  ON table_sessions FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Sessions: staff can create" ON table_sessions;
CREATE POLICY "Sessions: staff can create"
  ON table_sessions FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Sessions: staff can update" ON table_sessions;
CREATE POLICY "Sessions: staff can update"
  ON table_sessions FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Sessions: no delete" ON table_sessions;
CREATE POLICY "Sessions: no delete"
  ON table_sessions FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── order_status_log ────────────
-- Pattern: parent order lookup (immutable audit log)

DROP POLICY IF EXISTS "Audit log: staff can view" ON order_status_log;
CREATE POLICY "Audit log: staff can view"
  ON order_status_log FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM restaurant_orders ro
      WHERE ro.id = order_status_log.order_id
      AND ro.mess_id = ANY(auth_mess_ids())
    )
  );

DROP POLICY IF EXISTS "Audit log: staff can insert" ON order_status_log;
CREATE POLICY "Audit log: staff can insert"
  ON order_status_log FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM restaurant_orders ro
      WHERE ro.id = order_status_log.order_id
      AND ro.mess_id = ANY(auth_mess_ids())
    )
  );

-- Immutable — no updates or deletes
DROP POLICY IF EXISTS "Audit log: no update" ON order_status_log;
CREATE POLICY "Audit log: no update"
  ON order_status_log FOR UPDATE
  TO authenticated
  USING (false);

DROP POLICY IF EXISTS "Audit log: no delete" ON order_status_log;
CREATE POLICY "Audit log: no delete"
  ON order_status_log FOR DELETE
  TO authenticated
  USING (false);


-- ════════════════════════════════════════════════════════════════
-- STEP 4: POLICIES — TIER 2 (Operational)
-- ════════════════════════════════════════════════════════════════

-- ──────────── restaurant_tables ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "Tables: staff can view" ON restaurant_tables;
CREATE POLICY "Tables: staff can view"
  ON restaurant_tables FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Tables: staff can create" ON restaurant_tables;
CREATE POLICY "Tables: staff can create"
  ON restaurant_tables FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Tables: staff can update" ON restaurant_tables;
CREATE POLICY "Tables: staff can update"
  ON restaurant_tables FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Tables: no delete" ON restaurant_tables;
CREATE POLICY "Tables: no delete"
  ON restaurant_tables FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── table_reservations ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "Reservations: staff can view" ON table_reservations;
CREATE POLICY "Reservations: staff can view"
  ON table_reservations FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Reservations: staff can create" ON table_reservations;
CREATE POLICY "Reservations: staff can create"
  ON table_reservations FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Reservations: staff can update" ON table_reservations;
CREATE POLICY "Reservations: staff can update"
  ON table_reservations FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Reservations: no delete" ON table_reservations;
CREATE POLICY "Reservations: no delete"
  ON table_reservations FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── restaurant_customers ────────────
-- Pattern: org_id

DROP POLICY IF EXISTS "Customers: staff can view" ON restaurant_customers;
CREATE POLICY "Customers: staff can view"
  ON restaurant_customers FOR SELECT
  TO authenticated
  USING (org_id = auth_org_id());

DROP POLICY IF EXISTS "Customers: staff can create" ON restaurant_customers;
CREATE POLICY "Customers: staff can create"
  ON restaurant_customers FOR INSERT
  TO authenticated
  WITH CHECK (org_id = auth_org_id());

DROP POLICY IF EXISTS "Customers: staff can update" ON restaurant_customers;
CREATE POLICY "Customers: staff can update"
  ON restaurant_customers FOR UPDATE
  TO authenticated
  USING (org_id = auth_org_id());

DROP POLICY IF EXISTS "Customers: no delete" ON restaurant_customers;
CREATE POLICY "Customers: no delete"
  ON restaurant_customers FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── daily_expenses ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "Expenses: staff can view" ON daily_expenses;
CREATE POLICY "Expenses: staff can view"
  ON daily_expenses FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Expenses: staff can create" ON daily_expenses;
CREATE POLICY "Expenses: staff can create"
  ON daily_expenses FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Expenses: staff can update" ON daily_expenses;
CREATE POLICY "Expenses: staff can update"
  ON daily_expenses FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Expenses: no delete" ON daily_expenses;
CREATE POLICY "Expenses: no delete"
  ON daily_expenses FOR DELETE
  TO authenticated
  USING (false);


-- ──────────── waitlist ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "Waitlist: staff can view" ON waitlist;
CREATE POLICY "Waitlist: staff can view"
  ON waitlist FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Waitlist: staff can create" ON waitlist;
CREATE POLICY "Waitlist: staff can create"
  ON waitlist FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Waitlist: staff can update" ON waitlist;
CREATE POLICY "Waitlist: staff can update"
  ON waitlist FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Waitlist: staff can delete" ON waitlist;
CREATE POLICY "Waitlist: staff can delete"
  ON waitlist FOR DELETE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));


-- ──────────── cash_register ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "Cash register: staff can view" ON cash_register;
CREATE POLICY "Cash register: staff can view"
  ON cash_register FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Cash register: staff can create" ON cash_register;
CREATE POLICY "Cash register: staff can create"
  ON cash_register FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Cash register: staff can update" ON cash_register;
CREATE POLICY "Cash register: staff can update"
  ON cash_register FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Cash register: no delete" ON cash_register;
CREATE POLICY "Cash register: no delete"
  ON cash_register FOR DELETE
  TO authenticated
  USING (false);


-- ════════════════════════════════════════════════════════════════
-- STEP 5: POLICIES — TIER 3 (Config)
-- ════════════════════════════════════════════════════════════════

-- ──────────── restaurant_floors ────────────
-- Pattern: direct mess_id (allows delete for floor management)

DROP POLICY IF EXISTS "Floors: staff can view" ON restaurant_floors;
CREATE POLICY "Floors: staff can view"
  ON restaurant_floors FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Floors: staff can create" ON restaurant_floors;
CREATE POLICY "Floors: staff can create"
  ON restaurant_floors FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Floors: staff can update" ON restaurant_floors;
CREATE POLICY "Floors: staff can update"
  ON restaurant_floors FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Floors: staff can delete" ON restaurant_floors;
CREATE POLICY "Floors: staff can delete"
  ON restaurant_floors FOR DELETE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));


-- ──────────── dish_variants ────────────
-- Pattern: parent dish lookup → dishes.org_id

DROP POLICY IF EXISTS "Variants: staff can view" ON dish_variants;
CREATE POLICY "Variants: staff can view"
  ON dish_variants FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_variants.dish_id
      AND d.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Variants: staff can create" ON dish_variants;
CREATE POLICY "Variants: staff can create"
  ON dish_variants FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_variants.dish_id
      AND d.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Variants: staff can update" ON dish_variants;
CREATE POLICY "Variants: staff can update"
  ON dish_variants FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_variants.dish_id
      AND d.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Variants: staff can delete" ON dish_variants;
CREATE POLICY "Variants: staff can delete"
  ON dish_variants FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_variants.dish_id
      AND d.org_id = auth_org_id()
    )
  );


-- ──────────── modifier_groups ────────────
-- Pattern: direct org_id

DROP POLICY IF EXISTS "Modifier groups: staff can view" ON modifier_groups;
CREATE POLICY "Modifier groups: staff can view"
  ON modifier_groups FOR SELECT
  TO authenticated
  USING (org_id = auth_org_id());

DROP POLICY IF EXISTS "Modifier groups: staff can create" ON modifier_groups;
CREATE POLICY "Modifier groups: staff can create"
  ON modifier_groups FOR INSERT
  TO authenticated
  WITH CHECK (org_id = auth_org_id());

DROP POLICY IF EXISTS "Modifier groups: staff can update" ON modifier_groups;
CREATE POLICY "Modifier groups: staff can update"
  ON modifier_groups FOR UPDATE
  TO authenticated
  USING (org_id = auth_org_id());

DROP POLICY IF EXISTS "Modifier groups: staff can delete" ON modifier_groups;
CREATE POLICY "Modifier groups: staff can delete"
  ON modifier_groups FOR DELETE
  TO authenticated
  USING (org_id = auth_org_id());


-- ──────────── modifier_options ────────────
-- Pattern: parent group lookup → modifier_groups.org_id

DROP POLICY IF EXISTS "Modifier options: staff can view" ON modifier_options;
CREATE POLICY "Modifier options: staff can view"
  ON modifier_options FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM modifier_groups mg
      WHERE mg.id = modifier_options.group_id
      AND mg.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Modifier options: staff can create" ON modifier_options;
CREATE POLICY "Modifier options: staff can create"
  ON modifier_options FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM modifier_groups mg
      WHERE mg.id = modifier_options.group_id
      AND mg.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Modifier options: staff can update" ON modifier_options;
CREATE POLICY "Modifier options: staff can update"
  ON modifier_options FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM modifier_groups mg
      WHERE mg.id = modifier_options.group_id
      AND mg.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Modifier options: staff can delete" ON modifier_options;
CREATE POLICY "Modifier options: staff can delete"
  ON modifier_options FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM modifier_groups mg
      WHERE mg.id = modifier_options.group_id
      AND mg.org_id = auth_org_id()
    )
  );


-- ──────────── dish_modifier_groups (join table) ────────────
-- Pattern: parent dish lookup → dishes.org_id

DROP POLICY IF EXISTS "Dish-modifier links: staff can view" ON dish_modifier_groups;
CREATE POLICY "Dish-modifier links: staff can view"
  ON dish_modifier_groups FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_modifier_groups.dish_id
      AND d.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Dish-modifier links: staff can create" ON dish_modifier_groups;
CREATE POLICY "Dish-modifier links: staff can create"
  ON dish_modifier_groups FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_modifier_groups.dish_id
      AND d.org_id = auth_org_id()
    )
  );

DROP POLICY IF EXISTS "Dish-modifier links: staff can delete" ON dish_modifier_groups;
CREATE POLICY "Dish-modifier links: staff can delete"
  ON dish_modifier_groups FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM dishes d
      WHERE d.id = dish_modifier_groups.dish_id
      AND d.org_id = auth_org_id()
    )
  );


-- ════════════════════════════════════════════════════════════════
-- STEP 6: POLICIES — TIER 4 (Checklists)
-- ════════════════════════════════════════════════════════════════

-- ──────────── checklist_templates ────────────
-- Pattern: direct org_id

DROP POLICY IF EXISTS "Checklists: staff can view" ON checklist_templates;
CREATE POLICY "Checklists: staff can view"
  ON checklist_templates FOR SELECT
  TO authenticated
  USING (org_id = auth_org_id());

DROP POLICY IF EXISTS "Checklists: staff can create" ON checklist_templates;
CREATE POLICY "Checklists: staff can create"
  ON checklist_templates FOR INSERT
  TO authenticated
  WITH CHECK (org_id = auth_org_id());

DROP POLICY IF EXISTS "Checklists: staff can update" ON checklist_templates;
CREATE POLICY "Checklists: staff can update"
  ON checklist_templates FOR UPDATE
  TO authenticated
  USING (org_id = auth_org_id());

DROP POLICY IF EXISTS "Checklists: staff can delete" ON checklist_templates;
CREATE POLICY "Checklists: staff can delete"
  ON checklist_templates FOR DELETE
  TO authenticated
  USING (org_id = auth_org_id());


-- ──────────── checklist_logs ────────────
-- Pattern: direct mess_id

DROP POLICY IF EXISTS "Checklist logs: staff can view" ON checklist_logs;
CREATE POLICY "Checklist logs: staff can view"
  ON checklist_logs FOR SELECT
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Checklist logs: staff can create" ON checklist_logs;
CREATE POLICY "Checklist logs: staff can create"
  ON checklist_logs FOR INSERT
  TO authenticated
  WITH CHECK (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Checklist logs: staff can update" ON checklist_logs;
CREATE POLICY "Checklist logs: staff can update"
  ON checklist_logs FOR UPDATE
  TO authenticated
  USING (mess_id = ANY(auth_mess_ids()));

DROP POLICY IF EXISTS "Checklist logs: no delete" ON checklist_logs;
CREATE POLICY "Checklist logs: no delete"
  ON checklist_logs FOR DELETE
  TO authenticated
  USING (false);


-- ════════════════════════════════════════════════════════════════
-- STEP 7: CONFIRM create_qr_order IS SECURITY DEFINER
-- ════════════════════════════════════════════════════════════════
-- Already confirmed: create_qr_order has prosecdef = true
-- This means the QR ordering flow (anon) bypasses RLS via the RPC.
-- No anon policies are needed on any restaurant table.


-- ════════════════════════════════════════════════════════════════
-- VERIFICATION QUERIES (run manually after migration)
-- ════════════════════════════════════════════════════════════════

/*
-- 1. Confirm ALL tables now have RLS enabled:
SELECT
  schemaname || '.' || tablename AS table_name,
  rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
AND tablename IN (
  'restaurant_orders', 'restaurant_order_items', 'kitchen_order_tickets',
  'table_sessions', 'order_status_log', 'restaurant_tables',
  'table_reservations', 'restaurant_customers', 'daily_expenses',
  'waitlist', 'cash_register', 'restaurant_floors', 'dish_variants',
  'modifier_groups', 'modifier_options', 'dish_modifier_groups',
  'checklist_templates', 'checklist_logs'
)
ORDER BY tablename;

-- 2. List all policies on restaurant tables:
SELECT
  schemaname || '.' || tablename AS table_name,
  policyname,
  permissive,
  cmd AS operation,
  roles
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN (
  'restaurant_orders', 'restaurant_order_items', 'kitchen_order_tickets',
  'table_sessions', 'order_status_log', 'restaurant_tables',
  'table_reservations', 'restaurant_customers', 'daily_expenses',
  'waitlist', 'cash_register', 'restaurant_floors', 'dish_variants',
  'modifier_groups', 'modifier_options', 'dish_modifier_groups',
  'checklist_templates', 'checklist_logs'
)
ORDER BY tablename, policyname;

-- 3. Count policies per table (expect 3-4 each):
SELECT
  tablename,
  COUNT(*) AS policy_count
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN (
  'restaurant_orders', 'restaurant_order_items', 'kitchen_order_tickets',
  'table_sessions', 'order_status_log', 'restaurant_tables',
  'table_reservations', 'restaurant_customers', 'daily_expenses',
  'waitlist', 'cash_register', 'restaurant_floors', 'dish_variants',
  'modifier_groups', 'modifier_options', 'dish_modifier_groups',
  'checklist_templates', 'checklist_logs'
)
GROUP BY tablename
ORDER BY tablename;

-- 4. Confirm create_qr_order is SECURITY DEFINER:
SELECT proname, prosecdef
FROM pg_proc
WHERE proname = 'create_qr_order'
AND pronamespace = 'public'::regnamespace;

-- 5. Confirm helper functions exist:
SELECT proname, prosecdef
FROM pg_proc
WHERE proname IN ('auth_org_id', 'auth_mess_ids')
AND pronamespace = 'public'::regnamespace;
*/
