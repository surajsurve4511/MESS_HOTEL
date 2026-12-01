/** Project-guarded migration 032 installation and catalog verification. Codex, 2026-10-09. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const manifestUrl = new URL('../../../database/restaurant-integrity-rollout.json', import.meta.url);
const digest = value => createHash('sha256').update(value).digest('hex');
/** Refuse changed SQL; this manifest identifies the reviewed and rehearsed artifact. */
export function restaurantRolloutArtifact() {
    const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'));
    if (manifest.migration !== '032_restaurant_business_integrity.sql') throw Error('Unexpected rollout artifact');
    const sql = readFileSync(new URL(`../../../database/migrations/${manifest.migration}`, import.meta.url), 'utf8');
    if (digest(sql) !== manifest.sha256) throw Error('Migration fingerprint changed; review/rehearsal required');
    return { manifest, sql };
}

const catalogQuery = `
SELECT json_build_object(
 'functions',(SELECT json_agg(json_build_object('name',p.proname,'source',p.prosrc,'definer',p.prosecdef,'config',p.proconfig,
   'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
   'service',has_function_privilege('service_role',p.oid,'EXECUTE')) ORDER BY p.proname)
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN
  ('nextval_text','reset_daily_sequences','create_qr_order','restaurant_settlement_guard','restaurant_settlement_cleanup',
   'restaurant_price_items','restaurant_assert_action','restaurant_assert_action_after_wait','restaurant_add_items','restaurant_update_kot','create_session_qr_order')),
 'tables',(SELECT json_agg(json_build_object('name',c.relname,'rls',c.relrowsecurity,
  'clientPrivileges',EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated']) role_name
    CROSS JOIN LATERAL aclexplode(acldefault('r',c.relowner)) perm WHERE has_table_privilege(role_name,c.oid,perm.privilege_type))
    OR EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated']) role_name CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) perm
       WHERE has_any_column_privilege(role_name,c.oid,perm)),
  'service',(SELECT bool_and(has_table_privilege('service_role',c.oid,permission)) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) permission),
  'denyPolicy',EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='Core rows require server authority' AND NOT p.polpermissive
    AND pg_get_expr(p.polqual,p.polrelid)='false' AND pg_get_expr(p.polwithcheck,p.polrelid)='false')))
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN
  ('restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log')),
 'publicationRows',(SELECT count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public'
  AND tablename IN ('restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log')),
 'newColumns',(SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND
  ((table_name='restaurant_orders' AND column_name='guest_request' AND data_type='jsonb') OR (table_name='table_sessions' AND column_name='closure_reason' AND data_type='text'))),
 'triggers',(SELECT count(*) FROM pg_trigger WHERE tgrelid='public.restaurant_orders'::regclass
  AND tgname IN ('restaurant_settlement_guard','restaurant_settlement_cleanup') AND tgenabled='O'),
 'states',(SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.restaurant_orders'::regclass AND conname='ro_status_check')
);`;

/** Validate installed function identities and effective capabilities without invoking business writes. */
export function validateRestaurantCatalog(catalog, manifest) {
    const names = [...Object.keys(manifest.function_source_sha256), 'reset_daily_sequences'];
    if (catalog.functions?.length !== names.length) throw Error('Installed function inventory mismatch');
    for (const name of names) {
        const matches = catalog.functions.filter(row => row.name === name);
        const fn = matches[0];
        if (matches.length !== 1 || !fn.definer || !fn.config?.includes('search_path=pg_catalog') || fn.anon || fn.authenticated) throw Error(`Function protection mismatch: ${name}`);
        if (!name.startsWith('restaurant_settlement_') && !fn.service) throw Error(`Missing service RPC authority: ${name}`);
        if (manifest.function_source_sha256[name] && digest(fn.source) !== manifest.function_source_sha256[name]) throw Error(`Installed function body mismatch: ${name}`);
    }
    const tableNames = ['restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log'];
    if (catalog.tables?.length !== 5 || tableNames.some(name => catalog.tables.filter(row => row.name === name).length !== 1)
        || catalog.tables.some(row => !row.rls || row.clientPrivileges || !row.service || !row.denyPolicy)) throw Error('Core table authority mismatch');
    if (catalog.publicationRows !== 0 || catalog.newColumns !== 2 || catalog.triggers !== 2) throw Error('Publication/schema/trigger mismatch');
    if (!['active','partially_ready','bill_requested','rejected'].every(status => catalog.states?.includes(`'${status}'`))) throw Error('Lifecycle constraint mismatch');
    return { migration: '032', functions: names.length, coreTables: 5, triggers: 2, publicationRows: 0, functionFingerprints: names.length - 1 };
}

/** Run only through the caller's project/TLS/credential guard; no secrets or function bodies are printed. */
export function runRestaurantRollout(mode, run) {
    const { manifest, sql } = restaurantRolloutArtifact();
    if (mode === 'rehearse') {
        const raw = run(['--quiet','--tuples-only','--no-align'], sql.replace(/COMMIT;\s*$/, `${catalogQuery}\nROLLBACK;`)).trim();
        return { ...validateRestaurantCatalog(JSON.parse(raw), manifest), rehearsal: 'rolled-back', sha256: manifest.sha256 };
    }
    if (mode === 'install') run([], sql);
    if (!['install','verify'].includes(mode)) throw Error('Unsupported rollout operation');
    const raw = run(['--quiet','--tuples-only','--no-align'], `BEGIN READ ONLY;${catalogQuery}COMMIT;`).trim();
    return { ...validateRestaurantCatalog(JSON.parse(raw), manifest), sha256: manifest.sha256, installed: true };
}
