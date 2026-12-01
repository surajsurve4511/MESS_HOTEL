/** Guarded numbered migration artifact and transaction refusal regressions. Codex, 2026-10-13. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingOrderRolloutArtifact, billingOrderRequiredSchema } from './billingOrderRollout.mjs';
import { billingOrderInstallationArtifact, billingOrderCatalogAssertion, runBillingOrderInstallation } from './billingOrderInstallation.mjs';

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

/** Supply metadata responses without connecting to any database. */
function database(responses) {
    const calls = [];
    const run = (args, sql) => {
        calls.push({ args, sql });
        const response = responses.shift();
        if (response instanceof Error) throw response;
        if (response === undefined) throw Error('Unexpected database call');
        return typeof response === 'string' ? response : JSON.stringify(response);
    };
    return { calls, run };
}

test('numbered artifact contains exactly the reviewed combined proposal bytes', () => {
    const numbered = billingOrderInstallationArtifact();
    assert.equal(numbered.body, artifact.sql);
    assert.equal(numbered.manifest.status, 'uninstalled');
    assert.equal(numbered.manifest.combined_sha256, 'f5eb80597e850b536b7fc1a45855854942f548fdcbf950a88275e3f256bacc16');
    assert.match(numbered.manifest.sha256, /^[a-f0-9]{64}$/);
});

test('artifact drift is refused before any database operation', () => {
    for (const mutate of [
        (url, value) => url.pathname.endsWith('.sql') ? value + '\n-- drift' : value,
        (url, value) => url.pathname.endsWith('.json') ? value.replace('033_billing', '034_billing') : value,
        (url, value) => url.pathname.endsWith('.json') ? value.replace('f5eb8059', '00000000') : value,
    ]) assert.throws(() => billingOrderInstallationArtifact((url, encoding) => mutate(url, readFileSync(url, encoding))), /artifact|fingerprint/);
});

test('install requires exact numbered SHA before connecting', () => {
    for (const hash of [undefined, '', 'yes', artifact.manifest.combined_sha256, '0'.repeat(64)]) {
        const db = database([]);
        assert.throws(() => runBillingOrderInstallation('install', db.run, hash), /exact approved migration SHA/);
        assert.equal(db.calls.length, 0);
    }
});

test('unsupported mode cannot connect', () => {
    const db = database([]);
    assert.throws(() => runBillingOrderInstallation('apply', db.run), /Unsupported/);
    assert.equal(db.calls.length, 0);
});

test('rehearsal asserts live baseline before DDL, rolls back, then verifies absence', () => {
    const db = database([catalog(), catalog(true), catalog(), '', catalog()]);
    const result = runBillingOrderInstallation('rehearse', db.run);
    assert.equal(result.installed, false);
    assert.equal(result.rollbackVerified, true);
    assert.equal(result.migration, '033');
    assert.equal(result.catalogAssertionsRehearsed, true);
    assert.equal(db.calls.length, 5);
    assert.match(db.calls[0].sql, /^BEGIN READ ONLY;/);
    assert.match(db.calls[1].sql, /BILLING_ORDER_BASELINE_CATALOG_CHANGED/);
    assert.ok(db.calls[1].sql.indexOf('BILLING_ORDER_BASELINE_CATALOG_CHANGED') < db.calls[1].sql.indexOf(artifact.sql));
    assert.match(db.calls[1].sql, /ROLLBACK;$/);
    assert.match(db.calls[2].sql, /^BEGIN READ ONLY;/);
    assert.match(db.calls[3].sql, /BILLING_ORDER_RESULT_CATALOG_CHANGED/);
    assert.match(db.calls[3].sql, /ROLLBACK;$/);
    assert.match(db.calls[4].sql, /^BEGIN READ ONLY;/);
    assert.doesNotMatch(JSON.stringify(result), /source|DECLARE|customer/);
});

test('guarded rehearsal and install transaction differ only in final rollback versus commit', () => {
    const rehearsalDb = database([catalog(), catalog(true), catalog(), '', catalog()]);
    const installDb = database([catalog(), catalog(true), catalog(), '', catalog(true)]);
    runBillingOrderInstallation('rehearse', rehearsalDb.run);
    runBillingOrderInstallation('install', installDb.run, billingOrderInstallationArtifact().manifest.sha256);
    assert.equal(rehearsalDb.calls[3].sql.replace(/ROLLBACK;$/, 'COMMIT;'), installDb.calls[3].sql);
});

test('changed baseline cannot start a rehearsal', () => {
    const changed = catalog(); changed.functions[0].source += '\n-- drift';
    const db = database([changed]);
    assert.throws(() => runBillingOrderInstallation('rehearse', db.run), /mismatch/);
    assert.equal(db.calls.length, 1);
});

test('invalid rehearsed result cannot reach install', () => {
    const changed = catalog(true); changed.tables.at(-1).servicePrivileges = true;
    const db = database([catalog(), changed]);
    assert.throws(() => runBillingOrderInstallation('install', db.run, billingOrderInstallationArtifact().manifest.sha256), /authority/);
    assert.equal(db.calls.length, 2);
    assert.match(db.calls[1].sql, /ROLLBACK;$/);
});

test('failed rollback proof cannot reach install', () => {
    const db = database([catalog(), catalog(true), catalog(true)]);
    assert.throws(() => runBillingOrderInstallation('install', db.run, billingOrderInstallationArtifact().manifest.sha256), /inventory/);
    assert.equal(db.calls.length, 3);
});

test('install checks the validated full post-DDL catalog before COMMIT', () => {
    const db = database([catalog(), catalog(true), catalog(), '', catalog(true)]);
    const result = runBillingOrderInstallation('install', db.run, billingOrderInstallationArtifact().manifest.sha256);
    assert.equal(result.installed, true);
    assert.equal(result.catalogValidatedBeforeCommit, true);
    assert.equal(db.calls.length, 5);
    const write = db.calls[3].sql;
    assert.ok(write.indexOf('BILLING_ORDER_BASELINE_CATALOG_CHANGED') < write.indexOf(artifact.sql));
    assert.ok(write.indexOf(artifact.sql) < write.indexOf('BILLING_ORDER_RESULT_CATALOG_CHANGED'));
    assert.ok(write.indexOf('BILLING_ORDER_RESULT_CATALOG_CHANGED') < write.lastIndexOf('COMMIT;'));
    assert.match(write, /COMMIT;$/);
    assert.match(db.calls[4].sql, /^BEGIN READ ONLY;/);
    assert.doesNotMatch(JSON.stringify(result), /source|DECLARE|customer/);
});

test('in-transaction baseline or result refusal stops installation without further statements', () => {
    for (const phase of ['BASELINE', 'RESULT']) {
        const db = database([catalog(), catalog(true), catalog(), Error(`BILLING_ORDER_${phase}_CATALOG_CHANGED`)]);
        assert.throws(() => runBillingOrderInstallation('install', db.run, billingOrderInstallationArtifact().manifest.sha256), new RegExp(phase));
        assert.equal(db.calls.length, 4);
    }
});

test('verify reads metadata and requires the complete protected installed catalog', () => {
    const db = database([catalog(true)]);
    const result = runBillingOrderInstallation('verify', db.run);
    assert.equal(result.installed, true);
    assert.equal(result.receiptTable, 'installed');
    assert.equal(db.calls.length, 1);
    assert.match(db.calls[0].sql, /^BEGIN READ ONLY;/);
    assert.throws(() => runBillingOrderInstallation('verify', database([catalog()]).run), /inventory/);
});

test('catalog assertion safely quotes source text and retains ordered scalar array semantics', () => {
    const sql = billingOrderCatalogAssertion({ functions: [{ source: "quote ' \\ $installation_guard$" }] }, 'baseline');
    assert.match(sql, /\$catalog_[a-f0-9]{64}\$/);
    assert.match(sql, /ORDER BY cardinality\(path\) DESC/);
    assert.match(sql, /jsonb_typeof\(value->0\)='object'/);
    assert.match(sql, /path\[cardinality\(path\)\] IN \('publications','tags'\)/);
    assert.match(sql, /IS DISTINCT FROM/);
    assert.throws(() => billingOrderCatalogAssertion({}, 'arbitrary'), /Unsupported/);
});
