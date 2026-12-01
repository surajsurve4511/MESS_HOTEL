/** Staff API location boundaries, synthetic mocked persistence only. Codex, 2026-10-08. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn() } }));
import tasks from '../operations/staff/tasks.routes.js';
import workers from '../operations/staff/workers.routes.js';
import { permitsLocation } from '../platform/security/locationAuthority.js';
const org = '10000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000002';
const siteA = '20000000-0000-4000-8000-000000000001';
const siteB = '20000000-0000-4000-8000-000000000002';
const id = '30000000-0000-4000-8000-000000000001';
const grant = mess_id => ({ mess_id, roles: { org_id: org, name: 'manager', permissions: {} } });

/** Record scoped reads/writes without connecting to a database. */
function query(table) {
    const entry = { table, calls: [] }; state.queries.push(entry);
    const builder = {};
    for (const method of ['select', 'eq', 'in', 'is', 'order', 'limit', 'insert', 'upsert', 'update', 'delete', 'or', 'gte', 'lt']) {
        builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
    }
    const result = () => { if (!state.replies.length) throw Error('Unexpected query'); return state.replies.shift(); };
    builder.single = builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (a, b) => Promise.resolve(result()).then(a, b);
    return builder;
}
/** Exercise the real route stack with a server-authenticated synthetic actor. */
async function invoke(router, method, path, body = {}, query = {}) {
    const req = { body, query, params: { id }, user: { id: actor, org_id: org } };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
    for (const layer of route.stack) { let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break; }
    return res;
}
function authority(site = siteA) {
    state.replies.push({ data: { id: siteB, org_id: org } }, { data: { owner_id: 'owner' } }, { data: [grant(site)] });
}
const writes = () => state.queries.filter(entry => entry.calls.some(([method]) => ['insert', 'upsert', 'update', 'delete'].includes(method)));
beforeEach(() => { state.replies.length = 0; state.queries.length = 0; state.db.from.mockReset().mockImplementation(query); });

describe('staff resource mutations', () => {
    const paths = [[tasks, 'delete', '/:id'], [tasks, 'put', '/:id/status'], [tasks, 'put', '/:id/assign'],
        [tasks, 'put', '/:id'], [workers, 'put', '/:id'], [workers, 'post', '/:id/punch-in'],
        [workers, 'post', '/:id/punch-out'], [workers, 'delete', '/:id']];
    it.each(paths)('denies unassigned B for route %#', async (router, method, path) => {
        state.replies.push({ data: { id, mess_id: siteB, profile_id: actor, messes: { org_id: org } } }); authority();
        const res = await invoke(router, method, path, { status: 'done', assignedTo: actor, name: 'Staff' });
        expect(res.statusCode).toBe(403); expect(writes()).toEqual([]);
    });
    it.each(paths)('denies a foreign business resource for route %#', async (router, method, path) => {
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: 'foreign' } } });
        expect((await invoke(router, method, path, { status: 'done', name: 'Staff' })).statusCode).toBe(403);
        expect(writes()).toEqual([]);
    });
    it.each(paths)('fails closed on grant lookup outage for route %#', async (router, method, path) => {
        state.replies.push({ data: { id, mess_id: siteB, profile_id: actor, messes: { org_id: org } } },
            { data: { id: siteB, org_id: org } }, { error: { message: 'private failure' } });
        const res = await invoke(router, method, path, { status: 'done', name: 'Staff' });
        expect(res.statusCode).toBeGreaterThanOrEqual(500); expect(JSON.stringify(res.body)).not.toContain('private failure');
        expect(writes()).toEqual([]);
    });
    it('permits an assigned manager to edit their location task', async () => {
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } }); authority(siteB);
        state.replies.push({ data: { id, title: 'Prepare lunch' } });
        const res = await invoke(tasks, 'put', '/:id', { title: 'Prepare lunch' });
        expect(res.statusCode).toBe(200); expect(res.body.title).toBe('Prepare lunch');
        expect(writes()).toHaveLength(1); expect(writes()[0].table).toBe('tasks');
    });
    it('permits an assigned manager to edit their location worker', async () => {
        state.replies.push({ data: { id, mess_id: siteB, profile_id: actor, messes: { org_id: org } } }); authority(siteB);
        state.replies.push({ data: { id, shift_start: '08:00' } });
        const res = await invoke(workers, 'put', '/:id', { shiftStart: '08:00' });
        expect(res.statusCode).toBe(200); expect(res.body.data.shift_start).toBe('08:00');
        expect(writes()).toHaveLength(1);
    });
    it('rechecks removal on the next request instead of trusting an old assignment', async () => {
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } }); authority(siteB);
        state.replies.push({ data: { id } });
        expect((await invoke(tasks, 'put', '/:id', { title: 'First' })).statusCode).toBe(200);
        state.queries.length = 0;
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } });
        state.replies.push({ data: { id: siteB, org_id: org } }, { data: { owner_id: 'owner' } }, { data: [] });
        expect((await invoke(tasks, 'put', '/:id', { title: 'After removal' })).statusCode).toBe(403);
        expect(writes()).toEqual([]);
    });
    it('worker cleanup only unassigns tasks at the verified location', async () => {
        state.replies.push({ data: { id, mess_id: siteB, profile_id: actor, messes: { org_id: org } } }); authority(siteB);
        for (let i = 0; i < 5; i++) state.replies.push({ data: null });
        state.replies.push({ data: [{ id }] });
        expect((await invoke(workers, 'delete', '/:id')).statusCode).toBe(200);
        const cleanup = writes().find(entry => entry.table === 'tasks');
        expect(cleanup.calls).toContainEqual(['eq', 'mess_id', siteB]);
        expect(cleanup.calls).toContainEqual(['eq', 'assigned_to', actor]);
    });
});

describe('staff lists and linked menu', () => {
    it('lists tasks only in currently assigned locations without creator/assignee bypass', async () => {
        state.replies.push({ data: { owner_id: 'owner' } }, { data: [grant(siteA)] }, { data: [{ id: siteA }, { id: siteB }] }, { data: [] });
        expect((await invoke(tasks, 'get', '/board')).body).toEqual({ open: [], assigned: [], in_progress: [], done: [] });
        const read = state.queries.find(entry => entry.table === 'tasks');
        expect(read.calls).toContainEqual(['in', 'mess_id', [siteA]]);
        expect(read.calls.some(([method]) => method === 'or')).toBe(false);
    });
    it.each([[tasks, '/board'], [workers, '/my-tasks']])('revoked actor receives no stale assigned tasks for route %#', async (router, path) => {
        state.replies.push({ data: { owner_id: 'owner' } }, { data: [] }, { data: [{ id: siteA }] });
        const res = await invoke(router, 'get', path); expect(res.statusCode).toBe(200);
        expect(state.queries.some(entry => entry.table === 'tasks')).toBe(false);
    });
    it('my-tasks combines actor and current location authority', async () => {
        state.replies.push({ data: { owner_id: 'owner' } }, { data: [grant(siteA)] }, { data: [{ id: siteA }, { id: siteB }] }, { data: [] });
        expect((await invoke(workers, 'get', '/my-tasks')).body).toEqual({ data: [], error: null });
        expect(state.queries.at(-1).calls).toContainEqual(['eq', 'assigned_to', actor]);
        expect(state.queries.at(-1).calls).toContainEqual(['in', 'mess_id', [siteA]]);
    });
    it('rejects a menu week from another location before reading its slots', async () => {
        authority(siteB); state.replies.push({ data: null });
        expect((await invoke(tasks, 'post', '/generate-from-menu', { messId: siteB, menuWeekId: id })).statusCode).toBe(403);
        const read = state.queries.find(entry => entry.table === 'menu_weeks');
        expect(read.calls).toContainEqual(['eq', 'mess_id', siteB]);
        expect(state.queries.some(entry => entry.table === 'menu_slots')).toBe(false); expect(writes()).toEqual([]);
    });
    it('generates tasks only after verifying the menu week at the target location', async () => {
        authority(siteB);
        state.replies.push({ data: { week_start_date: '2026-10-05', status: 'published' } },
            { data: [{ id, day_of_week: 1, meal_type: 'lunch', portions: 20, dishes: [id] }] }, { data: [{ id, name: 'Thali' }] }, { data: [] }, { data: [{ id: 'prep' }, { id: 'serve' }] });
        expect((await invoke(tasks, 'post', '/generate-from-menu', { messId: siteB, menuWeekId: id })).body.generated).toBe(2);
        expect(writes()[0].calls.find(([method]) => method === 'upsert')[1].every(task => task.mess_id === siteB)).toBe(true);
    });
    it('menu persistence failure never reports generated success', async () => {
        authority(siteB);
        state.replies.push({ data: { week_start_date: '2026-10-05', status: 'published' } },
            { data: [{ id, day_of_week: 1, meal_type: 'lunch', dishes: [id] }] }, { error: { message: 'private failure' } });
        const res = await invoke(tasks, 'post', '/generate-from-menu', { messId: siteB, menuWeekId: id });
        expect(res.statusCode).toBe(500); expect(res.body).not.toHaveProperty('generated');
    });
});

describe('task assignment scope', () => {
    it.each([[tasks, 'post', '/'], [tasks, 'put', '/:id/assign']])('rejects foreign/inactive assignee before writing for route %#', async (router, method, path) => {
        if (method === 'put') state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } });
        authority(siteB); state.replies.push({ data: null });
        const res = await invoke(router, method, path, { messId: siteB, title: 'Prepare lunch', assignedTo: actor });
        expect(res.statusCode).toBe(403); expect(res.body.code).toBe('ASSIGNEE_ACCESS_DENIED'); expect(writes()).toEqual([]);
        const read = state.queries.at(-1);
        expect(read.calls).toContainEqual(['eq', 'mess_id', siteB]);
        expect(read.calls).toContainEqual(['eq', 'profiles.org_id', org]);
        expect(read.calls).toContainEqual(['eq', 'status', 'active']);
    });
    it('assigns an active worker at the authorized location', async () => {
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } }); authority(siteB);
        state.replies.push({ data: { id } }, { data: { id, assigned_to: actor, status: 'assigned' } });
        expect((await invoke(tasks, 'put', '/:id/assign', { assignedTo: actor })).body.assigned_to).toBe(actor);
        expect(writes()).toHaveLength(1);
    });
    it.each(['', 'not-a-uuid', {}, 123])('rejects malformed assignee %j without writing', async assignedTo => {
        authority(siteB);
        const res = await invoke(tasks, 'post', '/', { messId: siteB, title: 'Task', assignedTo });
        expect(res.statusCode).toBe(400); expect(writes()).toEqual([]);
    });
    it('clears assignment without attempting a directory lookup', async () => {
        state.replies.push({ data: { id, mess_id: siteB, messes: { org_id: org } } }); authority(siteB);
        state.replies.push({ data: { id, assigned_to: null, status: 'open' } });
        expect((await invoke(tasks, 'put', '/:id/assign', { assignedTo: null })).body.status).toBe('open');
        expect(state.queries.some(entry => entry.table === 'workers')).toBe(false);
    });
});

describe('malformed grants', () => {
    it.each([null, undefined, '', '   ', 123])('does not treat missing/invalid role %j as staff authority', name => {
        expect(permitsLocation({ owner: false, grants: [{ mess_id: siteA, roles: { name } }] }, siteA)).toBe(false);
    });
    it('cannot inherit permission or borrow it from another location', () => {
        const inherited = Object.create({ 'tasks:*': true });
        const grants = [{ ...grant(siteA), roles: { name: 'manager', permissions: inherited } },
            { ...grant(siteB), roles: { name: 'manager', permissions: { 'tasks:*': true } } }];
        expect(permitsLocation({ owner: false, grants }, siteA, ['manager'], 'tasks:Write')).toBe(false);
        expect(permitsLocation({ owner: false, grants }, siteB, ['manager'], 'tasks:Write')).toBe(true);
    });
    it.each(['subscriber', 'member', 'customer'])('does not admit %s to staff APIs', name => {
        expect(permitsLocation({ owner: false, grants: [{ mess_id: siteA, roles: { name, permissions: { '*': true } } }] }, siteA)).toBe(false);
    });
    it('retains persisted business owner authority without requiring a worker grant', () => {
        expect(permitsLocation({ owner: true, grants: [] }, siteA, ['manager'], 'tasks:Write')).toBe(true);
    });
});
