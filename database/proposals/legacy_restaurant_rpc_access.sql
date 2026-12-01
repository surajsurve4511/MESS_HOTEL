-- Forward proposal, unnumbered/uninstalled. Codex, 2026-10-08.
-- Promote only after project-bound installed-history/schema/role/default-ACL review.
BEGIN;
-- Unexpected overloads must be reviewed rather than silently leaving a second public entry point.
DO $rpc_inventory$
BEGIN
    IF (SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname IN ('create_qr_order','nextval_text','reset_daily_sequences')) <> 3 THEN
        RAISE EXCEPTION 'LEGACY_RPC_SIGNATURE_REVIEW_REQUIRED';
    END IF;
    IF pg_catalog.to_regprocedure('public.create_qr_order(uuid,uuid,jsonb,text,text,text)') IS NULL
        OR pg_catalog.to_regprocedure('public.nextval_text(text)') IS NULL
        OR pg_catalog.to_regprocedure('public.reset_daily_sequences()') IS NULL THEN
        RAISE EXCEPTION 'LEGACY_RPC_SIGNATURE_REVIEW_REQUIRED';
    END IF;
END
$rpc_inventory$;

-- The historical order function references application tables/sequences explicitly.
-- Keep only catalog resolution for its builtins, excluding caller/public/temp paths.
ALTER FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT) SET search_path = pg_catalog;
ALTER FUNCTION public.reset_daily_sequences() SET search_path = pg_catalog;

-- The server calls exactly these two numbering sequences. Never resolve an arbitrary name
-- using the definer's privileges or let the caller's temporary schema choose the sequence.
CREATE OR REPLACE FUNCTION public.nextval_text(seq_name TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $sequence$
BEGIN
    CASE seq_name
        WHEN 'restaurant_order_seq', 'public.restaurant_order_seq' THEN RETURN pg_catalog.nextval('public.restaurant_order_seq'::pg_catalog.regclass);
        WHEN 'restaurant_kot_seq', 'public.restaurant_kot_seq' THEN RETURN pg_catalog.nextval('public.restaurant_kot_seq'::pg_catalog.regclass);
        ELSE RAISE EXCEPTION 'SEQUENCE_NOT_ALLOWED' USING ERRCODE='22023';
    END CASE;
END
$sequence$;

REVOKE ALL ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT), public.nextval_text(TEXT), public.reset_daily_sequences() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_qr_order(UUID,UUID,JSONB,TEXT,TEXT,TEXT), public.nextval_text(TEXT), public.reset_daily_sequences() TO service_role;
-- Other inherited role grants are not ours to rewrite. Refuse deployment if they
-- would leave either browser role able to execute any targeted function.
DO $client_privileges$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid IN (
            'public.create_qr_order(uuid,uuid,jsonb,text,text,text)'::pg_catalog.regprocedure,
            'public.nextval_text(text)'::pg_catalog.regprocedure,
            'public.reset_daily_sequences()'::pg_catalog.regprocedure
        ) AND (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
            OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'))
    ) THEN RAISE EXCEPTION 'LEGACY_RPC_CLIENT_PRIVILEGE_REVIEW_REQUIRED'; END IF;
END
$client_privileges$;
-- No invocation, sequence reset, new default ACL, financial-policy change or data rewrite.
-- Other role inheritance, DEFINER actor validation and authenticated table writes need separate proof.
COMMIT;
