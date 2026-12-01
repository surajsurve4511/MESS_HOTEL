/** Read-only verification of the exact installed 034 artifact; no business functions invoked. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const inventorySha256 = 'f802b9c9af7c19aa0155badf6e2b80b2b987a644ab69e5eb191e832d1eaa16ec';
export function inventoryArtifact() {
    const source = readFileSync(new URL('../../../database/migrations/034_restaurant_inventory.sql', import.meta.url), 'utf8');
    if (createHash('sha256').update(source).digest('hex') !== inventorySha256) throw Error('Installed inventory artifact changed');
    const functions = [...source.matchAll(/CREATE FUNCTION public\.(\w+)\(([^)]*)\)[\s\S]*? AS \$\$([\s\S]*?)\$\$;/g)]
        .map(([, name, , body]) => ({ name, body }));
    if (functions.length !== 2) throw Error('Inventory function inventory changed');
    return { source, functions };
}

export const inventoryCatalogQuery = `BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SELECT jsonb_build_object(
 'functions', (SELECT jsonb_agg(jsonb_build_object('name',p.proname,'body',p.prosrc,'securityDefiner',p.prosecdef,
   'config',p.proconfig,'language',l.lanname,'owner',p.proowner,'arguments',oidvectortypes(p.proargtypes),
   'result',pg_get_function_result(p.oid),
   'publicExecute',EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'),
   'anonExecute',has_function_privilege('anon',p.oid,'EXECUTE'),
   'authenticatedExecute',has_function_privilege('authenticated',p.oid,'EXECUTE'),
   'serviceExecute',has_function_privilege('service_role',p.oid,'EXECUTE')) ORDER BY p.proname)
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
   WHERE n.nspname='public' AND p.proname IN ('restaurant_inventory_assert','restaurant_inventory_apply')),
 'receipt', (SELECT jsonb_build_object('rls',c.relrowsecurity,'kind',c.relkind,'owner',c.relowner,
   'policies',(SELECT count(*) FROM pg_policy WHERE polrelid=c.oid),
   'publications',(SELECT count(*) FROM pg_publication_tables WHERE schemaname='public' AND tablename=c.relname),
   'publicAccess',EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee=0),
   'roleAccess',EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r WHERE
     has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')),
   'columns',(SELECT jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull) ORDER BY a.attnum)
     FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
   'constraints',(SELECT jsonb_agg(jsonb_build_object('type',k.contype,'definition',pg_get_constraintdef(k.oid)) ORDER BY k.conname)
     FROM pg_constraint k WHERE k.conrelid=c.oid))
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='restaurant_inventory_requests')
);
COMMIT;`;

/** Reject absent/altered functions, unsafe effective grants, or altered receipt storage. */
export function validateInventoryCatalog(catalog, artifact = inventoryArtifact()) {
    if (catalog.functions?.length !== 2) throw Error('Inventory functions missing or overloaded');
    const receipt = catalog.receipt;
    if (!receipt || !receipt.rls || receipt.kind !== 'r' || receipt.policies !== 0 || receipt.publications !== 0
        || receipt.publicAccess || receipt.roleAccess) throw Error('Inventory receipt authority changed');
    for (const expected of artifact.functions) {
        const fn = catalog.functions.find(value => value.name === expected.name);
        const apply = expected.name === 'restaurant_inventory_apply';
        if (!fn || fn.body !== expected.body || !fn.securityDefiner || fn.language !== 'plpgsql'
            || JSON.stringify(fn.config) !== JSON.stringify(['search_path=pg_catalog']) || fn.owner !== receipt.owner
            || fn.arguments !== (apply ? 'uuid, uuid, uuid, uuid, numeric, text' : 'uuid, uuid')
            || fn.result !== (apply ? 'jsonb' : 'uuid') || fn.publicExecute || fn.anonExecute || fn.authenticatedExecute
            || fn.serviceExecute !== apply) throw Error(`Inventory function verification failed: ${expected.name}`);
    }
    const columns = ['id:uuid','mess_id:uuid','actor_id:uuid','request_id:uuid','ingredient_id:uuid','type:text',
        'qty:numeric','result:jsonb','created_at:timestamp with time zone','updated_at:timestamp with time zone'];
    if (JSON.stringify(receipt.columns?.map(column => `${column.name}:${column.type}`)) !== JSON.stringify(columns)
        || receipt.columns.some(column => !column.required)) throw Error('Inventory receipt columns changed');
    const definitions = receipt.constraints?.map(value => value.definition) ?? [];
    for (const definition of ['PRIMARY KEY (id)', 'UNIQUE (mess_id, actor_id, request_id)',
        'FOREIGN KEY (mess_id) REFERENCES public.messes(id) ON DELETE RESTRICT',
        'FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE RESTRICT',
        'FOREIGN KEY (ingredient_id) REFERENCES public.ingredients(id) ON DELETE RESTRICT']) {
        if (!definitions.includes(definition)) throw Error('Inventory receipt key/retention changed');
    }
    if (receipt.constraints.filter(value => value.type === 'c').length !== 2 || receipt.constraints.length !== 7)
        throw Error('Inventory receipt constraints changed');
    return { migration: '034', installed: true, sha256: inventorySha256, functionBodiesVerified: 2,
        receiptColumnsVerified: columns.length, receiptAuthorityVerified: true, retainedDataRead: false, businessFunctionsInvoked: false };
}

export function verifyRestaurantInventory(run) {
    const artifact = inventoryArtifact();
    const catalog = JSON.parse(run(['--quiet', '--tuples-only', '--no-align'], inventoryCatalogQuery).trim());
    return validateInventoryCatalog(catalog, artifact);
}
