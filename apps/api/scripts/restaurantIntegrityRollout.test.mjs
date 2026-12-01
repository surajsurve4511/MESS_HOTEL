/** Deployment refusal regressions. Codex, 2026-10-09. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { restaurantRolloutArtifact, validateRestaurantCatalog, runRestaurantRollout } from './restaurantIntegrityRollout.mjs';

const { manifest, sql } = restaurantRolloutArtifact();
function installedCatalog() {
    const functions = [...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\([\s\S]*?\bAS\s+(\$[a-z_]*\$)([\s\S]*?)\2/g)]
        .map(match => ({ name: match[1], source: match[3], definer: true, config: ['search_path=pg_catalog'], anon: false, authenticated: false, service: true }));
    functions.push({ name: 'reset_daily_sequences', definer: true, config: ['search_path=pg_catalog'], anon: false, authenticated: false, service: true });
    return { functions, tables: ['restaurant_orders','restaurant_order_items','kitchen_order_tickets','table_sessions','order_status_log']
        .map(name => ({ name, rls: true, clientPrivileges: false, service: true, denyPolicy: true })),
    publicationRows: 0, newColumns: 2, triggers: 2, states: "'active','partially_ready','bill_requested','rejected'" };
}

test('accepts the exact reviewed function bodies and protected catalog', () => {
    assert.equal(validateRestaurantCatalog(installedCatalog(), manifest).functionFingerprints, 10);
});
for (const [reason, mutate] of [
    ['public RPC execution', c => { c.functions[0].anon = true; }],
    ['authenticated RPC execution', c => { c.functions[0].authenticated = true; }],
    ['changed function body', c => { c.functions[0].source += '-- drift'; }],
    ['unsafe search path', c => { c.functions[0].config = ['search_path=public']; }],
    ['unexpected overload', c => { c.functions.push(c.functions[0]); }],
    ['missing service RPC grant', c => { c.functions[0].service = false; }],
    ['browser table or column privilege', c => { c.tables[0].clientPrivileges = true; }],
    ['missing service table grant', c => { c.tables[0].service = false; }],
    ['disabled RLS', c => { c.tables[0].rls = false; }],
    ['missing restrictive policy', c => { c.tables[0].denyPolicy = false; }],
    ['wrong table inventory', c => { c.tables[0].name = c.tables[1].name; }],
    ['retained raw publication', c => { c.publicationRows = 1; }],
    ['missing schema column', c => { c.newColumns = 1; }],
    ['disabled settlement trigger', c => { c.triggers = 1; }],
    ['unsupported lifecycle', c => { c.states = "'active'"; }],
]) test(`refuses ${reason}`, () => {
    const catalog = installedCatalog();
    mutate(catalog);
    assert.throws(() => validateRestaurantCatalog(catalog, manifest));
});
test('rehearsal verifies inside its transaction and always ends in rollback', () => {
    let calls = 0;
    const result = runRestaurantRollout('rehearse', (_args, statement) => {
        calls++;
        assert.match(statement, /SELECT json_build_object\([\s\S]*ROLLBACK;\s*$/);
        assert.doesNotMatch(statement, /^COMMIT;/m);
        return JSON.stringify(installedCatalog());
    });
    assert.equal(calls, 1);
    assert.equal(result.rehearsal, 'rolled-back');
});
test('catalog verification performs no installation', () => {
    runRestaurantRollout('verify', (_args, statement) => {
        assert.match(statement, /^BEGIN READ ONLY;/);
        assert.doesNotMatch(statement, /CREATE|ALTER|REVOKE|GRANT/);
        return JSON.stringify(installedCatalog());
    });
});
test('failed install does not claim success or run follow-up queries', () => {
    let calls = 0;
    assert.throws(() => runRestaurantRollout('install', () => { calls++; throw Error('connection lost'); }), /connection lost/);
    assert.equal(calls, 1);
});
