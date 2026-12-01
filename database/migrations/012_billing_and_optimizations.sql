-- 1. Create saas_payment_history table
CREATE TABLE IF NOT EXISTS public.saas_payment_history (
    id uuid NOT NULL DEFAULT uuid_generate_v4(),
    org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    razorpay_order_id character varying,
    razorpay_payment_id character varying,
    amount numeric NOT NULL,
    currency character varying DEFAULT 'INR'::character varying,
    plan_name character varying,
    status character varying,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT saas_payment_history_pkey PRIMARY KEY (id)
);

-- Enable RLS
ALTER TABLE public.saas_payment_history ENABLE ROW LEVEL SECURITY;

-- Policy: Only allow org users to view their payment history
CREATE POLICY "Users can view own payment history"
    ON public.saas_payment_history FOR SELECT
    USING (
        org_id IN (
            SELECT org_id FROM public.profiles WHERE id = auth.uid()
        )
    );

-- 2. Add Missing UNIQUE Constraints (Data Integrity)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'mess_inventory_mess_id_ingredient_id_key'
    ) THEN
        ALTER TABLE public.mess_inventory ADD CONSTRAINT mess_inventory_mess_id_ingredient_id_key UNIQUE (mess_id, ingredient_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'central_store_org_id_ingredient_id_key'
    ) THEN
        ALTER TABLE public.central_store ADD CONSTRAINT central_store_org_id_ingredient_id_key UNIQUE (org_id, ingredient_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'dish_ingredients_dish_id_ingredient_id_key'
    ) THEN
        ALTER TABLE public.dish_ingredients ADD CONSTRAINT dish_ingredients_dish_id_ingredient_id_key UNIQUE (dish_id, ingredient_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_mess_roles_user_id_mess_id_role_id_key'
    ) THEN
        ALTER TABLE public.user_mess_roles ADD CONSTRAINT user_mess_roles_user_id_mess_id_role_id_key UNIQUE (user_id, mess_id, role_id);
    END IF;
END $$;


-- 3. Add Performance Indexes
CREATE INDEX IF NOT EXISTS idx_messes_org_id ON public.messes(org_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_mess_id ON public.restaurant_orders(mess_id);
CREATE INDEX IF NOT EXISTS idx_restaurant_orders_status ON public.restaurant_orders(status);
CREATE INDEX IF NOT EXISTS idx_inventory_txns_ingredient_id ON public.inventory_txns(ingredient_id);
CREATE INDEX IF NOT EXISTS idx_saas_payment_history_org_id ON public.saas_payment_history(org_id);
