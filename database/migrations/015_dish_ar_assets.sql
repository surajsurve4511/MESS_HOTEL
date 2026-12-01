-- Optional dish AR assets. Author: Codex. Date: 2026-10-01.
-- Forward-only and safe to re-run. Existing dishes retain their standard menu experience.
BEGIN;

ALTER TABLE public.dishes
    ADD COLUMN IF NOT EXISTS ar_model_url VARCHAR(2048),
    ADD COLUMN IF NOT EXISTS ar_ios_model_url VARCHAR(2048);

COMMENT ON COLUMN public.dishes.ar_model_url IS
    'Optional HTTPS GLB URL or /models/ GLB path for customer 3D and AR previews.';
COMMENT ON COLUMN public.dishes.ar_ios_model_url IS
    'Optional HTTPS USDZ URL or /models/ USDZ path for Apple Quick Look.';

COMMIT;
