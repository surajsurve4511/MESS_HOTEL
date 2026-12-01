-- Commercial access: unique business tag + subscription table + approval default

ALTER TABLE public.organizations
    ADD COLUMN IF NOT EXISTS business_tag VARCHAR(40),
    ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) DEFAULT 'pending';

COMMENT ON COLUMN public.organizations.business_tag IS 'Unique slug per property — prevents duplicate trial signups';
COMMENT ON COLUMN public.organizations.approval_status IS 'pending | active | suspended';

-- Unique tag when set (multiple NULLs allowed for legacy rows)
CREATE UNIQUE INDEX IF NOT EXISTS organizations_business_tag_unique
    ON public.organizations (business_tag)
    WHERE business_tag IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.saas_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plan_name VARCHAR(50) NOT NULL DEFAULT 'starter',
    status VARCHAR(30) NOT NULL DEFAULT 'trial',
    current_period_end TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (org_id)
);

COMMENT ON TABLE public.saas_subscriptions IS 'Manual billing — plans assigned by super admin';
