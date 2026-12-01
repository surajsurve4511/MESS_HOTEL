/** Mounted-role and route-location boundaries with mocked persistence. Codex, 2026-10-08. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn() } }));
import kitchen from '../operations/ordering/kitchen.routes.js';
import global from '../operations/reporting/global.routes.js';
import transport from '../operations/dispatch/transport.routes.js';
import { requireRole } from '../platform/security/security.js';
const org = '10000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000002';
const siteA = '20000000-0000-4000-8000-000000000001';
const siteB = '20000000-0000-4000-8000-000000000002';
const id = '30000000-0000-4000-8000-000000000001';
const grant = (mess_id, name = 'admin', permissions = {}) => ({ mess_id, roles: { org_id: org, name, permissions } });
const writes = () => state.queries.filter(entry => entry.calls.some(([method]) => ['update', 'insert'].includes(method)));

/** Record query scopes without loading environment credentials or opening sockets. */
function query(table) {
    const entry = { table, calls: [] }; state.queries.push(entry); const builder = {};
    for (const method of ['select', 'eq', 'in', 'gte', 'order', 'limit', 'update', 'insert']) {
        builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
    }
    const reply = () => { if (!state.replies.length) throw Error('Unexpected query'); return state.replies.shift(); };
    builder.single = builder.maybeSingle = () => Promise.resolve(reply()); builder.then = (a, b) => Promise.resolve(reply()).then(a, b);
    return builder;
}
/** Include each route's real role middleware as mounted in index.js. */
async function invoke(router, method, path, body = {}) {
    const req = { method: method.toUpperCase(), body, query: {}, params: { id }, user: { id: actor, org_id: org } };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    const guard = router === global ? requireRole('admin', 'owner') : router === transport ? requireRole('admin', 'owner', 'manager') : null;
    if (guard) { let proceed = false; await guard(req, res, () => { proceed = true; }); if (!proceed) return res; }
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
    for (const layer of route.stack) { let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break; }
    return res;
}
function authority(grants = [grant(siteA)]) { state.replies.push({ data: { owner_id: 'owner' } }, { data: grants }); }
beforeEach(() => { state.replies.length = 0; state.queries.length = 0; state.db.from.mockReset().mockImplementation(query); });

describe('legacy kitchen status', () => {
    it('resource lookup failure returns unavailable without disclosing details or writing', async () => {
        authority([grant(siteA, 'chef', { 'orders:TransitionKitchen': true })]); state.replies.push({ error: { message: 'private failure' } });
        const res = await invoke(kitchen, 'put', '/:id/status', { status: 'ready' });
        expect(res.statusCode).toBe(500); expect(JSON.stringify(res.body)).not.toContain('private failure'); expect(writes()).toEqual([]);
    });
    it('cannot use A kitchen permission to update a B order', async () => {
        authority([grant(siteA, 'chef', { 'orders:TransitionKitchen': true })]);
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } }, { data: { id: siteB, org_id: org } });
        const res = await invoke(kitchen, 'put', '/:id/status', { status: 'ready', messId: siteA });
        expect(res.statusCode).toBe(403); expect(writes()).toEqual([]);
    });
    it('cannot borrow A permission when the actor has a B role without kitchen permission', async () => {
        authority([grant(siteA, 'chef', { 'orders:TransitionKitchen': true }), grant(siteB, 'cashier', { 'orders:TransitionBilling': true })]);
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } }, { data: { id: siteB, org_id: org } });
        expect((await invoke(kitchen, 'put', '/:id/status', { status: 'ready' })).statusCode).toBe(403); expect(writes()).toEqual([]);
    });
    it('permits own-location kitchen transition and binds the write to that location', async () => {
        authority([grant(siteA, 'chef', { 'orders:TransitionKitchen': true })]);
        state.replies.push({ data: { id, mess_id: siteA, messes: { org_id: org } } }, { data: { id: siteA, org_id: org } }, { data: { id, status: 'ready' } });
        expect((await invoke(kitchen, 'put', '/:id/status', { status: 'ready' })).body.status).toBe('ready');
        expect(writes()[0].calls).toContainEqual(['eq', 'mess_id', siteA]);
    });
});

describe('authorized aggregate reports', () => {
    it('scopes every source query including payment joins to authorized locations', async () => {
        authority(); state.replies.push({ data: [{ id: siteA }, { id: siteB }] }, { data: [{ id: siteA, name: 'A' }] });
        for (let i = 0; i < 4; i++) state.replies.push({ data: [] });
        const res = await invoke(global, 'get', '/stats'); expect(res.statusCode).toBe(200); expect(res.body.branchData).toHaveLength(1);
        for (const table of ['pos_orders', 'subscribers', 'subscriber_attendance']) {
            expect(state.queries.find(entry => entry.table === table).calls).toContainEqual(['in', 'mess_id', [siteA]]);
        }
        expect(state.queries.find(entry => entry.table === 'payments').calls).toContainEqual(['in', 'invoices.mess_id', [siteA]]);
    });
    it.each(['pos_orders', 'subscribers', 'subscriber_attendance', 'payments'])('a failed %s read does not manufacture zero totals', async table => {
        authority(); state.replies.push({ data: [{ id: siteA }] }, { data: [{ id: siteA }] });
        const order = ['pos_orders', 'subscribers', 'subscriber_attendance', 'payments'];
        for (let i = 0; i <= order.indexOf(table); i++) state.replies.push(i === order.indexOf(table) ? { error: { message: 'private failure' } } : { data: [] });
        const res = await invoke(global, 'get', '/stats'); expect(res.statusCode).toBe(500); expect(res.body).not.toHaveProperty('totalSubRevenue');
        expect(JSON.stringify(res.body)).not.toContain('private failure');
    });
    it('no operating grants denies the mounted report before reading source records', async () => {
        authority([]); expect((await invoke(global, 'get', '/stats')).statusCode).toBe(403);
        expect(state.queries.map(entry => entry.table)).toEqual(['organizations', 'user_mess_roles']);
    });
});

describe('dispatch location boundaries', () => {
    it('lists only dispatches to locations with current operating role authority', async () => {
        authority([grant(siteA, 'manager')]); state.replies.push({ data: [{ id: siteA }, { id: siteB }] }, { data: [] });
        expect((await invoke(transport, 'get', '/dispatches')).body).toEqual([]);
        const read = state.queries.find(entry => entry.table === 'dispatch_orders');
        expect(read.calls).toContainEqual(['eq', 'org_id', org]); expect(read.calls).toContainEqual(['in', 'to_mess_id', [siteA]]);
    });
    it('cannot create a dispatch for an unassigned destination', async () => {
        authority(); state.replies.push({ data: { id: siteB, org_id: org } });
        expect((await invoke(transport, 'post', '/dispatches', { to_mess_id: siteB, items: [] })).statusCode).toBe(403); expect(writes()).toEqual([]);
    });
    it('missing destination cannot create an unscoped dispatch', async () => {
        authority(); expect((await invoke(transport, 'post', '/dispatches', { items: [] })).statusCode).toBe(400); expect(writes()).toEqual([]);
    });
    it('cannot change B dispatch status by supplying A in the request', async () => {
        authority(); state.replies.push({ data: { id, to_mess_id: siteB, status: 'pending' } }, { data: { id: siteB, org_id: org } });
        const res = await invoke(transport, 'put', '/dispatches/:id/status', { status: 'in_transit', to_mess_id: siteA });
        expect(res.statusCode).toBe(403); expect(writes()).toEqual([]);
    });
    it('cannot assign a foreign/inactive worker to a dispatch', async () => {
        authority(); state.replies.push({ data: { id: siteA, org_id: org } }, { data: null });
        expect((await invoke(transport, 'post', '/dispatches', { to_mess_id: siteA, assigned_to: actor, items: [] })).statusCode).toBe(403);
        expect(writes()).toEqual([]);
    });
    it('permits an authorized dispatch status and retains business/location write predicates', async () => {
        authority(); state.replies.push({ data: { id, to_mess_id: siteA, status: 'pending' } }, { data: { id: siteA, org_id: org } }, { data: { id, status: 'in_transit' } });
        expect((await invoke(transport, 'put', '/dispatches/:id/status', { status: 'in_transit' })).body.status).toBe('in_transit');
        expect(writes()[0].calls).toContainEqual(['eq', 'org_id', org]); expect(writes()[0].calls).toContainEqual(['eq', 'to_mess_id', siteA]);
        expect(writes()[0].calls).toContainEqual(['eq', 'status', 'pending']);
    });
    it('a competing dispatch update returns conflict instead of success', async () => {
        authority(); state.replies.push({ data: { id, to_mess_id: siteA, status: 'pending' } }, { data: { id: siteA, org_id: org } }, { data: null });
        const res = await invoke(transport, 'put', '/dispatches/:id/status', { status: 'in_transit' });
        expect(res.statusCode).toBe(409); expect(res.body.code).toBe('DISPATCH_CHANGED');
    });
    it('repeated completion preserves the original timestamp without another write', async () => {
        authority(); state.replies.push({ data: { id, to_mess_id: siteA, status: 'completed', completed_at: '2026-10-01T10:00:00Z' } }, { data: { id: siteA, org_id: org } });
        const res = await invoke(transport, 'put', '/dispatches/:id/status', { status: 'completed' });
        expect(res.body.completed_at).toBe('2026-10-01T10:00:00Z'); expect(writes()).toEqual([]);
    });
    it('unscoped historical dispatch remains readable by its owner but cannot be mutated implicitly', async () => {
        state.replies.push({ data: { owner_id: actor } }, { data: [] }, { data: [{ id, to_mess_id: null }] });
        expect((await invoke(transport, 'get', '/dispatches')).body).toHaveLength(1);
        state.replies.push({ data: { owner_id: actor } }, { data: { id, to_mess_id: null } });
        const res = await invoke(transport, 'put', '/dispatches/:id/status', { status: 'completed' });
        expect(res.statusCode).toBe(409); expect(res.body.code).toBe('DISPATCH_LOCATION_REQUIRED'); expect(writes()).toEqual([]);
    });
    it.each([undefined, null, '', 'delivered', {}, 1])('invalid status %j is rejected before resource reads or writes', async status => {
        authority(); expect((await invoke(transport, 'put', '/dispatches/:id/status', { status })).statusCode).toBe(400);
        expect(state.queries.some(entry => entry.table === 'dispatch_orders')).toBe(false); expect(writes()).toEqual([]);
    });
    it('an unavailable foreign-business dispatch is scoped before lookup', async () => {
        authority(); state.replies.push({ data: null });
        expect((await invoke(transport, 'put', '/dispatches/:id/status', { status: 'in_transit' })).statusCode).toBe(404);
        expect(state.queries.at(-1).calls).toContainEqual(['eq', 'org_id', org]); expect(writes()).toEqual([]);
    });
    it('an authorized destination can create an unassigned dispatch', async () => {
        authority(); state.replies.push({ data: { id: siteA, org_id: org } }, { data: { id, to_mess_id: siteA, status: 'pending' } });
        expect((await invoke(transport, 'post', '/dispatches', { to_mess_id: siteA, items: [] })).statusCode).toBe(201);
        expect(writes()[0].calls.find(([method]) => method === 'insert')[1]).toMatchObject({ org_id: org, to_mess_id: siteA });
    });
});
