-- Add Stripe Customer ID to organizations
ALTER TABLE public.organizations
    ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);

-- Add Stripe Subscription details
ALTER TABLE public.saas_subscriptions
    ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS stripe_price_id VARCHAR(255);

-- Update status constraints to accommodate Stripe statuses if necessary
-- For this, we just ensure it can hold strings like 'active', 'past_due', 'canceled', 'unpaid'
-- Since it's currently a VARCHAR(30), this is fine.
