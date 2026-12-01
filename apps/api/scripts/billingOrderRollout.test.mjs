/** Guarded rollout refusal and rollback evidence regressions. Codex, 2026-10-13. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingOrderRolloutArtifact, billingOrderRequiredSchema, billingOrderCatalogQuery, inspectBillingOrderHooks,
    validateBillingOrderCatalog, runBillingOrderRollout } from './billingOrderRollout.mjs';

const artifact = billingOrderRolloutArtifact();
const signatures = {
    nextval_text: 'text', reset_daily_sequences: '', restaurant_settlement_guard: '', restaurant_settlement_cleanup: '',
    restaurant_price_items: 'uuid, jsonb', restaurant_assert_action: 'uuid, uuid, text', restaurant_assert_action_after_wait: 'uuid, uuid, text',
    restaurant_add_items: 'uuid, uuid, uuid, jsonb', restaurant_update_kot: 'uuid, uuid, uuid, text, text',
    create_qr_order: 'uuid, uuid, jsonb, text, text, text', create_session_qr_order: 'uuid, jsonb, text, text, text, boolean',
    restaurant_confirm_order: 'uuid, uuid, uuid', restaurant_create_staff_order: 'uuid, uuid, jsonb',
    restaurant_cancel_staff_order_request: 'uuid, uuid, uuid', generate_legacy_member_invoice: 'uuid, uuid, uuid, uuid, date',
};
function functions(sql) {
    return [...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\([\s\S]*?\bAS\s+(\$[a-z_]*\$)([\s\S]*?)\2/g)]
        .map(match => ({ name: match[1], source: match[3], signature: signatures[match[1]], returns: 'jsonb', definer: true,
            config: [match[1] === 'generate_legacy_member_invoice' ? 'search_path=""' : 'search_path=pg_catalog'],
            public: false, anon: false, authenticated: false, service: true }));
}
function foreign(column, target) {
    return { columns: [column], targetSchema: 'public', target, targetColumns: ['id'], validated: true, deleteAction: 'r' };
}
function table(name, fields) {
    return { name, kind: 'r', rls: true, publicPrivileges: false, clientPrivileges: false, service: true, servicePrivileges: true,
        denyPolicy: true, policyCount: 1, publications: [], columns: Object.entries(fields).map(([name, types]) => ({ name, type: types[0], formattedType: types[0] })),
        keys: [{ kind: 'p', columns: ['id'] }], foreignKeys: [], triggers: [] };
}
function catalog(installed = false) {
    const rows = Object.entries(billingOrderRequiredSchema).map(([name, fields]) => table(name, fields));
    const byName = name => rows.find(row => row.name === name);
    byName('product_subscriptions').keys.push({ kind: 'u', columns: ['org_id', 'product_id'] });
    for (const [name, column, target] of [
        ['messes', 'org_id', 'organizations'], ['profiles', 'org_id', 'organizations'],
        ['subscribers', 'mess_id', 'messes'], ['subscription_plans', 'mess_id', 'messes'],
        ['invoices', 'subscriber_id', 'subscribers'], ['invoices', 'mess_id', 'messes'],
        ['subscriber_attendance', 'subscriber_id', 'subscribers'], ['subscriber_attendance', 'mess_id', 'messes'],
        ['restaurant_orders', 'mess_id', 'messes'], ['restaurant_order_items', 'order_id', 'restaurant_orders'],
        ['kitchen_order_tickets', 'order_id', 'restaurant_orders'], ['order_status_log', 'order_id', 'restaurant_orders'],
    ]) byName(name).foreignKeys.push(foreign(column, target));
    for (const [name, trigger, fn, type, args] of [
        ['restaurant_orders', 'restaurant_settlement_guard', 'restaurant_settlement_guard', 19, ''],
        ['restaurant_orders', 'restaurant_settlement_cleanup', 'restaurant_settlement_cleanup', 17, ''],
        ['restaurant_orders', 'location_commitment_guard', 'guard_location_commitment', 23, '6d6573735f696400'],
        ['invoices', 'fixed_invoice_guard', 'guard_fixed_invoice', 31, ''], ['invoices', 'activate_paid_fixed_member', 'activate_paid_fixed_member', 17, ''],
    ]) byName(name).triggers.push({ name: trigger, function: fn, schema: 'public', enabled: 'O', type, arguments: args, condition: false, columns: '' });
    let fn = functions(artifact.baseline.sql);
    fn.push({ name: 'reset_daily_sequences', signature: '', definer: true, config: ['search_path=pg_catalog'],
        public: false, anon: false, authenticated: false, service: true });
    if (installed) {
        fn = [...fn.filter(row => row.name !== 'create_qr_order'), ...functions(artifact.sql)];
        const receipt = table('restaurant_staff_order_requests', {
            id: ['uuid'], mess_id: ['uuid'], actor_id: ['uuid'], request_id: ['uuid'], state: ['text'], request: ['jsonb'], result: ['jsonb'],
            order_id: ['uuid'], created_at: ['timestamptz'], updated_at: ['timestamptz'],
        });
        receipt.keys = [{ kind: 'p', columns: ['mess_id', 'actor_id', 'request_id'] }, { kind: 'u', columns: ['id'] }, { kind: 'u', columns: ['order_id'] }];
        receipt.foreignKeys = [foreign('order_id', 'restaurant_orders')];
        receipt.service = false; receipt.servicePrivileges = false; receipt.policyCount = 0;
        rows.push(receipt);
    }
    return { functions: fn, tables: rows, eventTriggers: structuredClone(artifact.manifest.event_triggers),
        sequences: ['restaurant_order_seq', 'restaurant_kot_seq'].map(name => ({ name, kind: 'S' })),
        states: "'active','partially_ready','bill_requested','rejected'" };
}

test('accepts only the pinned absent baseline and complete rehearsed catalog', () => {
    assert.equal(validateBillingOrderCatalog(catalog(), artifact).receiptTable, 'absent');
    const result = validateBillingOrderCatalog(catalog(true), artifact, 'rehearsal');
    assert.equal(result.newFunctions, 4);
    assert.equal(result.installed, false);
    assert.equal(result.baseline.functionFingerprints, 9);
    assert.doesNotMatch(JSON.stringify(result), /DECLARE|source|customer/);
});

for (const [reason, mutate, phase = 'preflight'] of [
    ['changed installed function body', c => { c.functions[0].source += '\n-- drift'; }],
    ['unexpected function overload', c => c.functions.push(c.functions[0])],
    ['changed input signature', c => { c.functions[0].signature = 'jsonb'; }],
    ['PUBLIC function grant', c => { c.functions[0].public = true; }],
    ['anonymous function grant', c => { c.functions[0].anon = true; }],
    ['missing service function grant', c => { c.functions[0].service = false; }],
    ['unsafe installed search path', c => { c.functions[0].config = ['search_path=public']; }],
    ['partial new function install', c => c.functions.push(functions(artifact.sql)[0])],
    ['partial receipt table install', c => c.tables.push(catalog(true).tables.at(-1))],
    ['missing table', c => c.tables.pop()],
    ['table replaced by view', c => { c.tables[0].kind = 'v'; }],
    ['missing column', c => c.tables[0].columns.pop()],
    ['changed column type', c => { c.tables[0].columns[0].type = 'text'; }],
    ['lost primary key', c => { c.tables[0].keys = []; }],
    ['ambiguous product subscription', c => { c.tables.find(t => t.name === 'product_subscriptions').keys.pop(); }],
    ['unvalidated relationship', c => { c.tables.find(t => t.name === 'invoices').foreignKeys[0].validated = false; }],
    ['foreign key to another schema', c => { c.tables.find(t => t.name === 'invoices').foreignKeys[0].targetSchema = 'private'; }],
    ['disabled invoice guard', c => { c.tables.find(t => t.name === 'invoices').triggers[0].enabled = 'D'; }],
    ['trigger points to another function', c => { c.tables.find(t => t.name === 'invoices').triggers[0].function = 'unknown'; }],
    ['trigger fires on wrong event', c => { c.tables.find(t => t.name === 'restaurant_orders').triggers[0].type = 7; }],
    ['trigger has a WHEN filter', c => { c.tables.find(t => t.name === 'restaurant_orders').triggers[0].condition = true; }],
    ['trigger only watches unrelated column', c => { c.tables.find(t => t.name === 'restaurant_orders').triggers[0].columns = '5'; }],
    ['location guard has wrong argument', c => { c.tables.find(t => t.name === 'restaurant_orders').triggers[2].arguments = ''; }],
    ['core publication through any publication', c => { c.tables.find(t => t.name === 'restaurant_orders').publications.push('new_publication'); }],
    ['missing sequence', c => c.sequences.pop()],
    ['sequence replaced by table', c => { c.sequences[0].kind = 'r'; }],
    ['enabled DDL hook', c => c.eventTriggers.push({ name: 'unknown', event: 'ddl_command_end', sourceSha256: 'abc' })],
    ['removed reviewed DDL hook', c => c.eventTriggers.pop()],
    ['changed reviewed DDL hook body', c => { c.eventTriggers[0].sourceSha256 = '0'.repeat(64); }],
    ['changed reviewed DDL hook definition', c => { c.eventTriggers[0].definitionSha256 = '0'.repeat(64); }],
    ['changed reviewed DDL hook tags', c => { c.eventTriggers[0].tags = null; }],
    ['changed reviewed DDL hook owner', c => { c.eventTriggers[0].owner = 'postgres'; }],
    ['missing DDL hook inventory', c => { delete c.eventTriggers; }],
    ['changed new function source', c => { c.functions.at(-1).source += '-- changed'; }, 'rehearsal'],
    ['unprotected new function path', c => { c.functions.find(f => f.name === 'generate_legacy_member_invoice').config = ['search_path=public']; }, 'rehearsal'],
    ['wrong new function return type', c => { c.functions.find(f => f.name === 'restaurant_confirm_order').returns = 'text'; }, 'rehearsal'],
    ['receipt RLS disabled', c => { c.tables.at(-1).rls = false; }, 'rehearsal'],
    ['receipt PUBLIC table or column grant', c => { c.tables.at(-1).publicPrivileges = true; }, 'rehearsal'],
    ['receipt client table or column grant', c => { c.tables.at(-1).clientPrivileges = true; }, 'rehearsal'],
    ['receipt service table or column grant', c => { c.tables.at(-1).servicePrivileges = true; }, 'rehearsal'],
    ['receipt RLS policy', c => { c.tables.at(-1).policyCount = 1; }, 'rehearsal'],
    ['receipt published', c => { c.tables.at(-1).publications.push('supabase_realtime'); }, 'rehearsal'],
    ['receipt cascade deletes', c => { c.tables.at(-1).foreignKeys[0].deleteAction = 'c'; }, 'rehearsal'],
    ['receipt composite request identity changed', c => { c.tables.at(-1).keys[0].columns = ['request_id']; }, 'rehearsal'],
]) test(`refuses ${reason}`, () => {
    const input = catalog(phase === 'rehearsal'); mutate(input);
    assert.throws(() => validateBillingOrderCatalog(input, artifact, phase));
});

test('type refusal describes the exact metadata mismatch without dumping the catalog', () => {
    const input = catalog();
    Object.assign(input.tables.find(t => t.name === 'invoices').columns.find(c => c.name === 'month'), { type: 'text', formattedType: 'text' });
    assert.throws(() => validateBillingOrderCatalog(input, artifact), /invoices\.month; expected date, found text/);
});
test('changed proposal bytes are refused before any database call', () => {
    assert.throws(() => billingOrderRolloutArtifact((url, encoding) => {
        const value = readFileSync(url, encoding);
        return url.pathname.endsWith('restaurant_staff_acceptance.sql') ? `${value}\n-- changed` : value;
    }), /Proposal fingerprint changed/);
});
for (const type of ['numeric(12,0)', 'numeric(12,1)', 'numeric(12,-1)']) test(`rejects invoice cents rounding under ${type}`, () => {
    const input = catalog();
    input.tables.find(t => t.name === 'invoices').columns.find(c => c.name === 'amount_due').formattedType = type;
    assert.throws(() => validateBillingOrderCatalog(input, artifact), /Monetary scale mismatch: invoices.amount_due/);
});
test('accepts a constrained numeric that preserves exact cents', () => {
    const input = catalog();
    input.tables.find(t => t.name === 'invoices').columns.find(c => c.name === 'amount_due').formattedType = 'numeric(10,2)';
    assert.equal(validateBillingOrderCatalog(input, artifact).installed, false);
});
test('changed manifest function fingerprint is refused', () => {
    assert.throws(() => billingOrderRolloutArtifact((url, encoding) => {
        const value = readFileSync(url, encoding);
        if (!url.pathname.endsWith('billing-order-rollout.json')) return value;
        const manifest = JSON.parse(value); manifest.function_source_sha256.restaurant_confirm_order = '0'.repeat(64);
        return JSON.stringify(manifest);
    }), /Proposal function fingerprints changed/);
});
test('read-only preflight never executes proposals or business queries', () => {
    let calls = 0;
    const result = runBillingOrderRollout('preflight', (args, sql) => {
        calls++;
        assert.deepEqual(args, ['--quiet', '--tuples-only', '--no-align']);
        assert.match(sql, /^BEGIN READ ONLY;/); assert.match(sql, /COMMIT;$/);
        assert.doesNotMatch(sql, /CREATE|ALTER|REVOKE|GRANT|nextval\(|FROM public\./);
        assert.equal(sql.includes(billingOrderCatalogQuery), true);
        return JSON.stringify(catalog());
    });
    assert.equal(calls, 1); assert.equal(result.preflight, 'passed'); assert.equal(result.installed, false);
});
test('rehearsal reads baseline, guards before DDL, rolls back and proves absence independently', () => {
    let calls = 0;
    const result = runBillingOrderRollout('rehearse', (_args, sql) => {
        calls++;
        if (calls !== 2) {
            assert.match(sql, /^BEGIN READ ONLY;/);
            return JSON.stringify(catalog());
        }
        assert.match(sql, /^BEGIN; SET LOCAL lock_timeout='3s';/);
        assert.match(sql, /SET LOCAL statement_timeout='30s'/);
        assert.match(sql, /ROLLBACK;\s*$/);
        assert.doesNotMatch(sql, /^COMMIT;/m);
        assert.ok(sql.indexOf('BILLING_ORDER_BASELINE_CHANGED_OR_PARTIAL_INSTALL') < sql.indexOf('CREATE TABLE'));
        assert.match(sql, /FROM pg_event_trigger e/);
        assert.ok(sql.includes(artifact.sql));
        return JSON.stringify(catalog(true));
    });
    assert.equal(calls, 3); assert.equal(result.rehearsal, 'rolled-back'); assert.equal(result.rollbackVerified, true);
});
test('preflight rejection prevents every DDL attempt', () => {
    let calls = 0;
    assert.throws(() => runBillingOrderRollout('rehearse', () => {
        calls++; const input = catalog(); input.functions[0].source += 'changed'; return JSON.stringify(input);
    }), /body mismatch/);
    assert.equal(calls, 1);
});
test('rehearsal connection failure cannot claim successful rollback', () => {
    let calls = 0;
    assert.throws(() => runBillingOrderRollout('rehearse', () => {
        calls++; if (calls === 2) throw Error('connection lost'); return JSON.stringify(catalog());
    }), /connection lost/);
    assert.equal(calls, 2);
});
test('incomplete rollback evidence refuses successful rehearsal', () => {
    let calls = 0;
    assert.throws(() => runBillingOrderRollout('rehearse', () => JSON.stringify(catalog(++calls > 1))), /inventory mismatch/);
    assert.equal(calls, 3);
});
test('install and unknown modes are refused before any connection', () => {
    for (const mode of ['install', 'verify', undefined]) assert.throws(() => runBillingOrderRollout(mode, () => assert.fail('must not connect')), /installation is not available/);
});
test('hook inspection is explicitly read only and separate from proposal application', () => {
    assert.deepEqual(inspectBillingOrderHooks((_args, sql) => {
        assert.match(sql, /^BEGIN READ ONLY;/);
        assert.match(sql, /'definition',pg_get_functiondef/);
        assert.doesNotMatch(sql, /CREATE OR REPLACE|REVOKE|GRANT|FROM public\./);
        return '[]';
    }), []);
});
