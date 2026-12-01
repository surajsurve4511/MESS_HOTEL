/** Synthetic catalogue tests; no environment, network, database or provider credentials. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryArtifact, inventoryCatalogQuery, validateInventoryCatalog, verifyRestaurantInventory } from './restaurantInventoryVerification.mjs';

function catalog() {
    return {
        functions: inventoryArtifact().functions.map(fn => ({ ...fn, securityDefiner: true, language: 'plpgsql',
            config: ['search_path=pg_catalog'], owner: 10,
            arguments: fn.name.endsWith('_apply') ? 'uuid, uuid, uuid, uuid, numeric, text' : 'uuid, uuid',
            result: fn.name.endsWith('_apply') ? 'jsonb' : 'uuid', publicExecute: false, anonExecute: false,
            authenticatedExecute: false, serviceExecute: fn.name.endsWith('_apply') })),
        receipt: { rls: true, kind: 'r', owner: 10, policies: 0, publications: 0, publicAccess: false, roleAccess: false,
            columns: ['id:uuid','mess_id:uuid','actor_id:uuid','request_id:uuid','ingredient_id:uuid','type:text',
                'qty:numeric','result:jsonb','created_at:timestamp with time zone','updated_at:timestamp with time zone']
                .map(value => { const [name,type] = value.split(':'); return { name,type,required:true }; }),
            constraints: [
                ['p','PRIMARY KEY (id)'],['u','UNIQUE (mess_id, actor_id, request_id)'],
                ['f','FOREIGN KEY (mess_id) REFERENCES public.messes(id) ON DELETE RESTRICT'],
                ['f','FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE RESTRICT'],
                ['f','FOREIGN KEY (ingredient_id) REFERENCES public.ingredients(id) ON DELETE RESTRICT'],
                ['c','type check'],['c','quantity check'],
            ].map(([type,definition]) => ({type,definition})) },
    };
}
test('exact source and expected protected catalogue verify', () => {
    assert.equal(validateInventoryCatalog(catalog()).functionBodiesVerified, 2);
});
for (const [name, mutate] of [
    ['missing table', c => { c.receipt = null; }],
    ['function overload', c => { c.functions.push(c.functions[0]); }],
    ['altered function body', c => { c.functions[0].body += '-- drift'; }],
    ['unsafe search path', c => { c.functions[0].config = ['search_path=public']; }],
    ['public execute', c => { c.functions[0].publicExecute = true; }],
    ['browser execute', c => { c.functions[1].authenticatedExecute = true; }],
    ['helper service execute', c => { c.functions[0].serviceExecute = true; }],
    ['missing service execute', c => { c.functions[1].serviceExecute = false; }],
    ['changed owner', c => { c.functions[0].owner = 11; }],
    ['wrong signature', c => { c.functions[1].arguments = 'text'; }],
    ['receipt privilege', c => { c.receipt.roleAccess = true; }],
    ['public receipt access', c => { c.receipt.publicAccess = true; }],
    ['receipt publication', c => { c.receipt.publications = 1; }],
    ['receipt policy', c => { c.receipt.policies = 1; }],
    ['missing RLS', c => { c.receipt.rls = false; }],
    ['changed columns', c => { c.receipt.columns[6].type = 'integer'; }],
    ['nullable identity', c => { c.receipt.columns[1].required = false; }],
    ['unsafe retention', c => { c.receipt.constraints[2].definition = 'FOREIGN KEY (mess_id) REFERENCES public.messes(id) ON DELETE CASCADE'; }],
    ['missing constraint', c => { c.receipt.constraints.pop(); }],
]) test(`refuses ${name}`, () => { const value = catalog(); mutate(value); assert.throws(() => validateInventoryCatalog(value)); });
test('operator invokes only metadata query in a read-only transaction', () => {
    let calls = 0;
    const result = verifyRestaurantInventory((args,sql) => {
        calls++; assert.deepEqual(args,['--quiet','--tuples-only','--no-align']); assert.equal(sql,inventoryCatalogQuery);
        assert.match(sql,/BEGIN READ ONLY/); assert.match(sql,/has_any_column_privilege/);
        assert.doesNotMatch(sql,/FROM public\./); return JSON.stringify(catalog());
    });
    assert.equal(calls,1); assert.equal(result.retainedDataRead,false); assert.equal(result.businessFunctionsInvoked,false);
});
