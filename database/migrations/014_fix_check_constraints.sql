-- 014: Fix CHECK constraints — add missing status values

-- H3: Add 'pending_payment' to saas_subscriptions status
ALTER TABLE public.saas_subscriptions 
  DROP CONSTRAINT IF EXISTS saas_sub_status_check;
ALTER TABLE public.saas_subscriptions
  ADD CONSTRAINT saas_sub_status_check 
  CHECK (status IN ('active', 'past_due', 'canceled', 'trialing', 'trial', 'pending_approval', 'pending_payment', 'suspended'));

-- M7: Add 'pending_approval' to organizations approval_status
ALTER TABLE public.organizations 
  DROP CONSTRAINT IF EXISTS org_approval_status_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT org_approval_status_check 
  CHECK (approval_status IN ('pending', 'pending_approval', 'active', 'suspended', 'rejected'));
