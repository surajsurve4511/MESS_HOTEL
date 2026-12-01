-- Unnumbered, uninstalled forward proposal. Codex, 2026-10-08.
-- Roll out API-based staff feeds and the legacy RPC restrictions before promoting this.
BEGIN;
DO $core_access$
DECLARE target text; field text; browser_role text; permission text;
    relation oid; service_before boolean[]; service_after boolean[]; table_permissions text[];
    targets text[] := ARRAY['restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log'];
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname IN ('create_qr_order','nextval_text','reset_daily_sequences')
        AND (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'))) THEN
        RAISE EXCEPTION 'CORE_RPC_PRIVILEGE_REVIEW_REQUIRED';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated') AND (rolsuper OR rolbypassrls))
        OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='service_role' AND rolbypassrls) THEN
        RAISE EXCEPTION 'CORE_ROLE_REVIEW_REQUIRED';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname='supabase_realtime' AND puballtables) THEN
        RAISE EXCEPTION 'CORE_PUBLICATION_REVIEW_REQUIRED';
    END IF;
    FOREACH target IN ARRAY targets LOOP
        relation := pg_catalog.to_regclass(pg_catalog.format('public.%I',target));
        IF relation IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE oid=relation AND relkind='r') THEN
            RAISE EXCEPTION 'CORE_TABLE_REVIEW_REQUIRED';
        END IF;
        IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid=relation AND (
            pg_catalog.pg_has_role('anon',c.relowner,'MEMBER') OR pg_catalog.pg_has_role('authenticated',c.relowner,'MEMBER'))) THEN
            RAISE EXCEPTION 'CORE_ROLE_REVIEW_REQUIRED';
        END IF;
        -- Derive privileges from this PostgreSQL version (including MAINTAIN where supported).
        SELECT array_agg(privilege_type ORDER BY privilege_type) INTO table_permissions
            FROM pg_catalog.pg_class c CROSS JOIN LATERAL pg_catalog.aclexplode(pg_catalog.acldefault('r',c.relowner)) AS acl
            WHERE c.oid=relation;
        SELECT array_agg(allowed ORDER BY scope,field_number,permission_name) INTO service_before FROM (
            SELECT 'table' AS scope,0 AS field_number,p AS permission_name,pg_catalog.has_table_privilege('service_role',relation,p) AS allowed
                FROM unnest(table_permissions) AS p
            UNION ALL
            SELECT 'column',a.attnum,p,pg_catalog.has_column_privilege('service_role',relation,a.attnum,p)
                FROM pg_catalog.pg_attribute a CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS p
                WHERE a.attrelid=relation AND a.attnum>0 AND NOT a.attisdropped
        ) AS privileges;
        EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',target);
        EXECUTE pg_catalog.format('DROP POLICY IF EXISTS "Core rows require server authority" ON public.%I',target);
        EXECUTE pg_catalog.format('CREATE POLICY "Core rows require server authority" ON public.%I AS RESTRICTIVE FOR ALL TO anon,authenticated USING(false) WITH CHECK(false)',target);
        EXECUTE pg_catalog.format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated',target);
        FOR field IN SELECT attname FROM pg_catalog.pg_attribute WHERE attrelid=relation AND attnum>0 AND NOT attisdropped LOOP
            EXECUTE pg_catalog.format('REVOKE SELECT (%1$I), INSERT (%1$I), UPDATE (%1$I), REFERENCES (%1$I) ON TABLE public.%2$I FROM PUBLIC,anon,authenticated',field,target);
        END LOOP;
        FOREACH browser_role IN ARRAY ARRAY['anon','authenticated'] LOOP
            FOREACH permission IN ARRAY table_permissions LOOP
                IF pg_catalog.has_table_privilege(browser_role,relation,permission) THEN RAISE EXCEPTION 'CORE_CLIENT_PRIVILEGE_REVIEW_REQUIRED'; END IF;
            END LOOP;
            FOREACH permission IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
                IF pg_catalog.has_any_column_privilege(browser_role,relation,permission) THEN RAISE EXCEPTION 'CORE_CLIENT_PRIVILEGE_REVIEW_REQUIRED'; END IF;
            END LOOP;
        END LOOP;
        SELECT array_agg(allowed ORDER BY scope,field_number,permission_name) INTO service_after FROM (
            SELECT 'table' AS scope,0 AS field_number,p AS permission_name,pg_catalog.has_table_privilege('service_role',relation,p) AS allowed
                FROM unnest(table_permissions) AS p
            UNION ALL
            SELECT 'column',a.attnum,p,pg_catalog.has_column_privilege('service_role',relation,a.attnum,p)
                FROM pg_catalog.pg_attribute a CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS p
                WHERE a.attrelid=relation AND a.attnum>0 AND NOT a.attisdropped
        ) AS privileges;
        IF service_before IS DISTINCT FROM service_after THEN RAISE EXCEPTION 'CORE_SERVICE_PRIVILEGE_REVIEW_REQUIRED'; END IF;
        IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication_rel pr JOIN pg_catalog.pg_publication p ON p.oid=pr.prpubid WHERE p.pubname='supabase_realtime' AND pr.prrelid=relation) THEN
            EXECUTE pg_catalog.format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I',target);
        END IF;
    END LOOP;
    -- Schema publications/other indirect inclusion need a scoped review, not broad removal.
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=ANY(targets)) THEN
        RAISE EXCEPTION 'CORE_PUBLICATION_REVIEW_REQUIRED';
    END IF;
END
$core_access$;
-- Retained records, server policies/triggers/functions and unrelated publications are untouched.
-- ACL/RLS does not secure publicly executable definer functions; review/install RPC proposal too.
COMMIT;
