-- Add organization type column for multi-vertical support (mess, restaurant, hotel)
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS type VARCHAR DEFAULT 'mess';
COMMENT ON COLUMN public.organizations.type IS 'Organization type: mess, restaurant, hotel';
