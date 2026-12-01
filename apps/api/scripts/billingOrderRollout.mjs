/** Pinned, metadata-only preflight and rollback-only rehearsal. Codex, 2026-10-13. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { restaurantRolloutArtifact, validateRestaurantCatalog } from './restaurantIntegrityRollout.mjs';

const root = new URL('../../../database/', import.meta.url);
const digest = value => createHash('sha256').update(value).digest('hex');
const quote = value => `'${value.replaceAll("'", "''")}'`;
const receiptName = 'restaurant_staff_order_requests';
const proposals = ['restaurant_staff_acceptance', 'legacy_invoice_generation', 'restaurant_sequence_width'];
const baselineSignatures = {
    nextval_text: 'text', reset_daily_sequences: '', restaurant_settlement_guard: '', restaurant_settlement_cleanup: '',
    restaurant_price_items: 'uuid, jsonb', restaurant_assert_action: 'uuid, uuid, text', restaurant_assert_action_after_wait: 'uuid, uuid, text',
    restaurant_add_items: 'uuid, uuid, uuid, jsonb', restaurant_update_kot: 'uuid, uuid, uuid, text, text',
    create_qr_order: 'uuid, uuid, jsonb, text, text, text', create_session_qr_order: 'uuid, jsonb, text, text, text, boolean',
};
const newSignatures = {
    restaurant_confirm_order: 'uuid, uuid, uuid', restaurant_create_staff_order: 'uuid, uuid, jsonb',
    restaurant_cancel_staff_order_request: 'uuid, uuid, uuid', generate_legacy_member_invoice: 'uuid, uuid, uuid, uuid, date',
};
const coreTables = ['restaurant_orders', 'restaurant_order_items', 'kitchen_order_tickets', 'table_sessions', 'order_status_log'];
// PostgreSQL typname, rather than presentation widths, keeps varchar/numeric typmods intact in the inventory.
const textTypes = ['text', 'varchar', 'bpchar'];
const columns = definition => Object.fromEntries(definition.split(' ').map(pair => {
    const [name, type] = pair.split(':');
    return [name, type === 'text' ? textTypes : [type]];
}));
export const billingOrderRequiredSchema = {
    organizations: columns('id:uuid owner_id:uuid approval_status:text'),
    profiles: columns('id:uuid org_id:uuid'),
    messes: columns('id:uuid org_id:uuid is_active:bool lifecycle_state:text'),
    roles: columns('id:uuid org_id:uuid is_system:bool name:text permissions:jsonb'),
    user_mess_roles: columns('user_id:uuid mess_id:uuid role_id:uuid'),
    product_subscriptions: columns('id:uuid org_id:uuid product_id:text status:text current_period_end:timestamptz'),
    subscribers: columns('id:uuid mess_id:uuid plan_id:uuid billing_mode:text status:text'),
    subscription_plans: columns('id:uuid mess_id:uuid price_monthly:numeric price_per_meal:numeric absence_credit:bool'),
    invoices: columns('id:uuid subscriber_id:uuid mess_id:uuid month:date total_slots:int4 present_count:int4 absent_count:int4 credits:numeric amount_due:numeric status:text'),
    subscriber_attendance: columns('id:uuid subscriber_id:uuid mess_id:uuid date:date status:text meal_type:text'),
    member_fixed_contracts: columns('id:uuid subscriber_id:uuid'),
    dishes: columns('id:uuid org_id:uuid name:text est_cost_per_portion:numeric'),
    dish_variants: columns('dish_id:uuid name:text price:numeric'),
    modifier_groups: columns('id:uuid org_id:uuid min_select:int4 max_select:int4 is_required:bool selection_type:text'),
    modifier_options: columns('id:uuid group_id:uuid name:text price_add:numeric'),
    dish_modifier_groups: columns('dish_id:uuid group_id:uuid'),
    restaurant_tables: columns('id:uuid mess_id:uuid status:text current_order_id:uuid'),
    restaurant_orders: columns('id:uuid mess_id:uuid order_number:text order_type:text table_id:uuid waiter_id:uuid customer_name:text customer_phone:text covers:int4 special_instructions:text subtotal:numeric tax_amount:numeric total_amount:numeric status:text payment_status:text created_by:uuid created_at:timestamptz idempotency_key:text guest_request:jsonb'),
    restaurant_order_items: columns('id:uuid order_id:uuid dish_id:uuid variant_name:text quantity:int4 unit_price:numeric subtotal:numeric modifiers:jsonb cooking_notes:text status:text kot_number:int4 sent_to_kitchen_at:timestamptz'),
    kitchen_order_tickets: columns('id:uuid mess_id:uuid order_id:uuid kot_number:int4 station:text status:text items:jsonb'),
    order_status_log: columns('id:uuid order_id:uuid from_status:text to_status:text changed_by:uuid change_source:text metadata:jsonb'),
    table_sessions: columns('id:uuid mess_id:uuid closure_reason:text'),
};
const receiptColumns = columns('id:uuid mess_id:uuid actor_id:uuid request_id:uuid state:text request:jsonb result:jsonb order_id:uuid created_at:timestamptz updated_at:timestamptz');
const requiredForeignKeys = [
    ['messes', 'org_id', 'organizations'], ['profiles', 'org_id', 'organizations'],
    ['subscribers', 'mess_id', 'messes'], ['subscription_plans', 'mess_id', 'messes'],
    ['invoices', 'subscriber_id', 'subscribers'], ['invoices', 'mess_id', 'messes'],
    ['subscriber_attendance', 'subscriber_id', 'subscribers'], ['subscriber_attendance', 'mess_id', 'messes'],
    ['restaurant_orders', 'mess_id', 'messes'], ['restaurant_order_items', 'order_id', 'restaurant_orders'],
    ['kitchen_order_tickets', 'order_id', 'restaurant_orders'], ['order_status_log', 'order_id', 'restaurant_orders'],
];
const requiredTriggers = [
    ['restaurant_orders', 'restaurant_settlement_guard', 'restaurant_settlement_guard', 19, ''],
    ['restaurant_orders', 'restaurant_settlement_cleanup', 'restaurant_settlement_cleanup', 17, ''],
    ['restaurant_orders', 'location_commitment_guard', 'guard_location_commitment', 23, '6d6573735f696400'],
    ['invoices', 'fixed_invoice_guard', 'guard_fixed_invoice', 31, ''],
    ['invoices', 'activate_paid_fixed_member', 'activate_paid_fixed_member', 17, ''],
];

function sources(sql) {
    return [...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\([\s\S]*?\bAS\s+(\$[a-z_]*\$)([\s\S]*?)\2/g)]
        .map(match => ({ name: match[1], source: match[3] }));
}

/** The manifest pins all three reviewed files; it is never regenerated automatically. */
export function billingOrderRolloutArtifact(read = readFileSync) {
    const manifest = JSON.parse(read(new URL('billing-order-rollout.json', root), 'utf8'));
    if (manifest.version !== 1 || JSON.stringify(Object.keys(manifest.proposal_sha256 ?? {})) !== JSON.stringify(proposals)) {
        throw Error('Unexpected billing/order rollout artifact');
    }
    const baseline = restaurantRolloutArtifact();
    if (manifest.baseline_sha256 !== baseline.manifest.sha256) throw Error('Billing/order baseline fingerprint changed');
    const bodies = proposals.map(name => {
        const sql = read(new URL(`proposals/${name}.sql`, root), 'utf8');
        if (digest(sql) !== manifest.proposal_sha256[name]) throw Error(`Proposal fingerprint changed: ${name}; review/rehearsal required`);
        // Only the outer transaction is removed. Unexpected outer SQL is refused, never rewritten.
        if (!/^(?:\s*--[^\n]*\n)*\s*BEGIN;/.test(sql) || !/COMMIT;\s*$/.test(sql)) throw Error(`Proposal transaction wrapper mismatch: ${name}`);
        return sql.replace(/^(?:\s*--[^\n]*\n)*\s*BEGIN;/, '').replace(/COMMIT;\s*$/, '');
    });
    const sql = bodies.join('\n');
    const functions = sources(sql);
    const expected = [...Object.keys(newSignatures), 'create_qr_order'];
    if (functions.length !== expected.length || expected.some(name => functions.filter(fn => fn.name === name).length !== 1)) {
        throw Error('Proposal function inventory mismatch');
    }
    const functionHashes = Object.fromEntries(functions.map(fn => [fn.name, digest(fn.source)]));
    if (JSON.stringify(functionHashes) !== JSON.stringify(manifest.function_source_sha256)) throw Error('Proposal function fingerprints changed');
    if (digest(sql) !== manifest.combined_sha256) throw Error('Combined proposal fingerprint changed');
    return { manifest, sql, baseline };
}

const names = [...Object.keys(baselineSignatures), ...Object.keys(newSignatures)];
const tables = [...Object.keys(billingOrderRequiredSchema), receiptName];
const list = values => values.map(quote).join(',');
const hookFields = `'name',e.evtname,'event',e.evtevent,'tags',e.evttags,'enabled',e.evtenabled,
 'function',p.proname,'schema',n.nspname,'sourceSha256',encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),
 'definitionSha256',encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'),
 'language',l.lanname,'definer',p.prosecdef,'config',p.proconfig,'owner',pg_get_userbyid(p.proowner)`;
const hookFrom = `FROM pg_event_trigger e JOIN pg_proc p ON p.oid=e.evtfoid JOIN pg_namespace n ON n.oid=p.pronamespace
 JOIN pg_language l ON l.oid=p.prolang WHERE e.evtenabled<>'D'`;
// pg_catalog and metadata only: never select business rows or invoke application functions.
export const billingOrderCatalogQuery = `
SELECT json_build_object(
 'functions',(SELECT coalesce(json_agg(json_build_object('name',p.proname,'signature',oidvectortypes(p.proargtypes),
  'source',p.prosrc,'definer',p.prosecdef,'config',p.proconfig,'returns',p.prorettype::regtype::text,
  'public',EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'),
  'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
  'service',has_function_privilege('service_role',p.oid,'EXECUTE')) ORDER BY p.proname),'[]'::json)
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN (${list(names)})),
 'tables',(SELECT coalesce(json_agg(json_build_object('name',c.relname,'kind',c.relkind,'rls',c.relrowsecurity,
  'columns',(SELECT json_agg(json_build_object('name',a.attname,'type',t.typname,'formattedType',format_type(a.atttypid,a.atttypmod),'notNull',a.attnotnull) ORDER BY a.attnum)
   FROM pg_attribute a JOIN pg_type t ON t.oid=a.atttypid WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
  'keys',(SELECT coalesce(json_agg(json_build_object('kind',k.contype,'columns',(SELECT json_agg(a.attname ORDER BY x.ord)
   FROM unnest(k.conkey) WITH ORDINALITY x(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=x.attnum))), '[]'::json)
   FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype IN ('p','u')),
  'foreignKeys',(SELECT coalesce(json_agg(json_build_object('validated',k.convalidated,'columns',(SELECT json_agg(a.attname ORDER BY x.ord)
   FROM unnest(k.conkey) WITH ORDINALITY x(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=x.attnum),
   'targetSchema',nt.nspname,'target',ct.relname,'targetColumns',(SELECT json_agg(a.attname ORDER BY x.ord)
   FROM unnest(k.confkey) WITH ORDINALITY x(attnum,ord) JOIN pg_attribute a ON a.attrelid=k.confrelid AND a.attnum=x.attnum),'deleteAction',k.confdeltype)), '[]'::json)
   FROM pg_constraint k JOIN pg_class ct ON ct.oid=k.confrelid JOIN pg_namespace nt ON nt.oid=ct.relnamespace WHERE k.conrelid=c.oid AND k.contype='f'),
  'triggers',(SELECT coalesce(json_agg(json_build_object('name',t.tgname,'enabled',t.tgenabled,'function',p.proname,'schema',np.nspname,
   'type',t.tgtype,'columns',t.tgattr::text,'condition',t.tgqual IS NOT NULL,'arguments',encode(t.tgargs,'hex'))), '[]'::json)
   FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace np ON np.oid=p.pronamespace WHERE t.tgrelid=c.oid AND NOT t.tgisinternal),
  'policyCount',(SELECT count(*) FROM pg_policy p WHERE p.polrelid=c.oid),
  'publicPrivileges',EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee=0)
   OR EXISTS(SELECT 1 FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl WHERE a.attrelid=c.oid AND acl.grantee=0),
  'clientPrivileges',EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated']) role_name CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) perm WHERE has_table_privilege(role_name,c.oid,perm))
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated']) role_name CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) perm WHERE has_any_column_privilege(role_name,c.oid,perm)),
  'servicePrivileges',EXISTS(SELECT 1 FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) perm WHERE has_table_privilege('service_role',c.oid,perm))
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) perm WHERE has_any_column_privilege('service_role',c.oid,perm)),
  'service',(SELECT bool_and(has_table_privilege('service_role',c.oid,permission)) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) permission),
  'denyPolicy',EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='Core rows require server authority' AND NOT p.polpermissive
   AND pg_get_expr(p.polqual,p.polrelid)='false' AND pg_get_expr(p.polwithcheck,p.polrelid)='false'),
  'publications',(SELECT coalesce(json_agg(pubname), '[]'::json) FROM pg_publication_tables p WHERE p.schemaname=n.nspname AND p.tablename=c.relname))) , '[]'::json)
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN (${list(tables)})),
 'sequences',(SELECT coalesce(json_agg(json_build_object('name',c.relname,'kind',c.relkind)), '[]'::json)
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('restaurant_order_seq','restaurant_kot_seq')),
 'eventTriggers',(SELECT coalesce(json_agg(json_build_object(${hookFields}) ORDER BY e.evtname), '[]'::json) ${hookFrom}),
 'states',(SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid=to_regclass('public.restaurant_orders') AND conname='ro_status_check')
);`;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function checkColumns(table, required) {
    if (!table || table.kind !== 'r') throw Error(`Required table missing or not an ordinary table: ${table?.name ?? 'unknown'}`);
    for (const [name, accepted] of Object.entries(required)) {
        const found = table.columns?.filter(column => column.name === name) ?? [];
        if (found.length !== 1 || !accepted.includes(found[0].type)) {
            throw Error(`Schema mismatch: ${table.name}.${name}; expected ${accepted.join('/')}, found ${found[0]?.formattedType ?? found[0]?.type ?? 'missing'}`);
        }
        if (found[0].type === 'numeric') {
            const precision = /^numeric\((\d+),(-?\d+)\)$/.exec(found[0].formattedType ?? '');
            if (found[0].formattedType !== 'numeric' && (!precision || Number(precision[2]) < 2)) {
                throw Error(`Monetary scale mismatch: ${table.name}.${name}; expected exact cents, found ${found[0].formattedType ?? 'missing precision metadata'}`);
            }
        }
    }
}
function checkKey(table, cols, primary = false) {
    if (!table.keys?.some(key => (primary ? key.kind === 'p' : ['p', 'u'].includes(key.kind)) && same(key.columns, cols))) {
        throw Error(`Missing ${primary ? 'primary' : 'unique'} key: ${table.name}(${cols.join(',')})`);
    }
}
function checkForeignKey(table, column, target, restrict = false) {
    if (!table.foreignKeys?.some(key => key.validated && same(key.columns, [column]) && key.targetSchema === 'public'
        && key.target === target && same(key.targetColumns, ['id']) && (!restrict || key.deleteAction === 'r'))) {
        throw Error(`Missing validated foreign key: ${table.name}.${column} -> public.${target}.id`);
    }
}

/** Catalog bodies are only hashed locally; summaries and exceptions contain metadata, never source or customer rows. */
export function validateBillingOrderCatalog(catalog, artifact, phase = 'preflight') {
    if (!['preflight', 'rehearsal'].includes(phase)) throw Error('Unsupported catalog phase');
    const reviewedHooks = artifact.manifest.event_triggers ?? [];
    if (!Array.isArray(catalog.eventTriggers) || !same(catalog.eventTriggers, reviewedHooks)) {
        throw Error(`DDL event triggers require side-effect review before rehearsal: ${JSON.stringify(catalog.eventTriggers ?? 'missing inventory')}`);
    }
    const installed = phase === 'rehearsal';
    const functions = catalog.functions ?? [];
    const expectedNames = installed ? names : Object.keys(baselineSignatures);
    if (functions.length !== expectedNames.length || expectedNames.some(name => functions.filter(fn => fn.name === name).length !== 1)) {
        throw Error('Function inventory mismatch; new functions must all be absent before rehearsal');
    }
    for (const fn of functions) {
        const expected = baselineSignatures[fn.name] ?? newSignatures[fn.name];
        if (fn.signature !== expected || fn.public) throw Error(`Function signature/PUBLIC authority mismatch: ${fn.name}`);
    }
    const tableMap = new Map((catalog.tables ?? []).map(table => [table.name, table]));
    if ((catalog.tables ?? []).length !== Object.keys(billingOrderRequiredSchema).length + Number(installed)
        || tableMap.size !== catalog.tables.length || Boolean(tableMap.has(receiptName)) !== installed) {
        throw Error('Table inventory mismatch; staff receipt table must be absent before rehearsal');
    }
    for (const [name, required] of Object.entries(billingOrderRequiredSchema)) {
        const table = tableMap.get(name);
        if (!table) throw Error(`Required table missing: ${name}`);
        checkColumns(table, required);
        if ('id' in required) checkKey(table, ['id'], true);
    }
    checkKey(tableMap.get('product_subscriptions'), ['org_id', 'product_id']);
    for (const [table, column, target] of requiredForeignKeys) checkForeignKey(tableMap.get(table), column, target);
    for (const [table, name, fn, type, args] of requiredTriggers) {
        if (!tableMap.get(table).triggers?.some(trigger => trigger.name === name && trigger.enabled === 'O' && trigger.schema === 'public' && trigger.function === fn
            && trigger.type === type && trigger.columns === '' && trigger.condition === false && trigger.arguments === args)) {
            throw Error(`Missing/enabled-trigger mismatch: ${table}.${name}`);
        }
    }
    const baselineManifest = structuredClone(artifact.baseline.manifest);
    if (installed) baselineManifest.function_source_sha256.create_qr_order = artifact.manifest.function_source_sha256.create_qr_order;
    const protectedTables = coreTables.map(name => tableMap.get(name));
    const baseline = validateRestaurantCatalog({
        functions: functions.filter(fn => fn.name in baselineSignatures), tables: protectedTables,
        publicationRows: protectedTables.reduce((sum, table) => sum + table.publications.length, 0),
        newColumns: 2, triggers: 2, states: catalog.states,
    }, baselineManifest);
    if (catalog.sequences?.length !== 2 || ['restaurant_order_seq', 'restaurant_kot_seq'].some(name => !catalog.sequences.some(sequence => sequence.name === name && sequence.kind === 'S'))) {
        throw Error('Required sequence inventory mismatch');
    }
    if (installed) {
        for (const name of Object.keys(newSignatures)) {
            const fn = functions.find(item => item.name === name);
            const expectedPath = name === 'generate_legacy_member_invoice' ? 'search_path=""' : 'search_path=pg_catalog';
            if (!fn.definer || !same(fn.config, [expectedPath]) || fn.returns !== 'jsonb' || fn.anon || fn.authenticated || !fn.service
                || digest(fn.source) !== artifact.manifest.function_source_sha256[name]) throw Error(`New function protection/fingerprint mismatch: ${name}`);
        }
        const receipt = tableMap.get(receiptName);
        checkColumns(receipt, receiptColumns);
        checkKey(receipt, ['mess_id', 'actor_id', 'request_id'], true);
        checkKey(receipt, ['id']); checkKey(receipt, ['order_id']);
        checkForeignKey(receipt, 'order_id', 'restaurant_orders', true);
        if (!receipt.rls || receipt.publicPrivileges || receipt.clientPrivileges || receipt.servicePrivileges || receipt.policyCount !== 0 || receipt.publications.length) {
            throw Error('Staff receipt authority/publication mismatch');
        }
    }
    return { baseline: { ...baseline, functionFingerprints: 9 }, proposalFingerprints: 3,
        schemaTables: Object.keys(billingOrderRequiredSchema).length, schemaColumns: Object.values(billingOrderRequiredSchema).reduce((sum, values) => sum + Object.keys(values).length, 0),
        newFunctions: installed ? Object.keys(newSignatures).length : 0, receiptTable: installed ? 'rehearsed' : 'absent',
        combinedSha256: artifact.manifest.combined_sha256, installed: false };
}

function transactionGuard(artifact) {
    const checks = Object.entries(artifact.baseline.manifest.function_source_sha256).map(([name, hash]) =>
        `(SELECT count(*)=1 AND bool_and(encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=${quote(hash)}
          AND p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog']::text[]
          AND oidvectortypes(p.proargtypes)=${quote(baselineSignatures[name])}
          AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=${quote(name)})`).join(' AND\n');
    return `DO $rollout_guard$ BEGIN
 IF NOT (${checks}) OR to_regclass('public.${receiptName}') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN (${list(Object.keys(newSignatures))}))
 OR (SELECT coalesce(jsonb_agg(jsonb_build_object(${hookFields}) ORDER BY e.evtname),'[]'::jsonb) ${hookFrom}) IS DISTINCT FROM ${quote(JSON.stringify(artifact.manifest.event_triggers ?? []))}::jsonb
 THEN RAISE EXCEPTION 'BILLING_ORDER_BASELINE_CHANGED_OR_PARTIAL_INSTALL'; END IF;
 END; $rollout_guard$;`;
}

/** Explicit read-only source inspection for manual review of DDL hooks; never executes hooks or reads application rows. */
export function inspectBillingOrderHooks(run) {
    const query = `BEGIN READ ONLY; SET LOCAL statement_timeout='30s'; SET LOCAL search_path=pg_catalog;
 SELECT coalesce(json_agg(json_build_object(${hookFields},'definition',pg_get_functiondef(p.oid)) ORDER BY e.evtname),'[]'::json) ${hookFrom}; COMMIT;`;
    return JSON.parse(run(['--quiet', '--tuples-only', '--no-align'], query).trim());
}

/** Caller must enforce the known project, explicit operation flag, credentials and verified TLS. No install operation exists. */
export function runBillingOrderRollout(mode, run) {
    if (!['preflight', 'rehearse'].includes(mode)) throw Error('Unsupported billing/order operation; installation is not available');
    const artifact = billingOrderRolloutArtifact();
    const args = ['--quiet', '--tuples-only', '--no-align'];
    const readOnly = `BEGIN READ ONLY; SET LOCAL statement_timeout='30s'; SET LOCAL search_path=pg_catalog;\n${billingOrderCatalogQuery}\nCOMMIT;`;
    const before = validateBillingOrderCatalog(JSON.parse(run(args, readOnly).trim()), artifact);
    if (mode === 'preflight') return { ...before, preflight: 'passed' };
    const sql = `BEGIN; SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s'; SET LOCAL search_path=pg_catalog;\n${transactionGuard(artifact)}\n${artifact.sql}\n${billingOrderCatalogQuery}\nROLLBACK;`;
    const result = validateBillingOrderCatalog(JSON.parse(run(args, sql).trim()), artifact, 'rehearsal');
    // Independent read-only proof that the final ROLLBACK left the baseline and absence intact.
    validateBillingOrderCatalog(JSON.parse(run(args, readOnly).trim()), artifact);
    return { ...result, rehearsal: 'rolled-back', rollbackVerified: true };
}
