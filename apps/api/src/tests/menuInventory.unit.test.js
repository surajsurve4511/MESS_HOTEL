/** Actual menu/inventory route checks with synthetic persistence; no database traffic. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, queries: [], replies: [], access: vi.fn() }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn() } }));
vi.mock('../lib/authz.js', () => ({ requireMessAccess: state.access }));
import menu from '../products/mess/menu.routes.js';
import inventory from '../operations/inventory/inventory.routes.js';
const org = '10000000-0000-4000-8000-000000000001';
const site = '20000000-0000-4000-8000-000000000001';
const dish = '30000000-0000-4000-8000-000000000001';
const other = '30000000-0000-4000-8000-000000000002';
const ingredient = '40000000-0000-4000-8000-000000000001';
const week = { id: 'week', status: 'draft' };
const body = { messId: site, weekStartDate: '2026-10-12', dayOfWeek: 1, mealType: 'lunch', dishes: [dish], portions: 0 };
const stockQuery = { messId: site, weekStart: '2026-10-12' };
function query(table) {
    const entry = { table, calls: [] }; state.queries.push(entry); const builder = {};
    for (const method of ['select', 'eq', 'in', 'order', 'insert', 'update', 'delete']) {
        builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
    }
    const reply = () => { if (!state.replies.length) throw Error('Unexpected query'); return state.replies.shift(); };
    builder.single = builder.maybeSingle = () => Promise.resolve(reply());
    builder.then = (a, b) => Promise.resolve(reply()).then(a, b);
    return builder;
}
async function invoke(router, method, path, body = {}, query = {}) {
    const req = { user: { id: 'actor', org_id: org }, body, query, params: {} };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
    for (const layer of route.stack) {
        let next = false; await layer.handle(req, res, error => { if (error) throw error; next = true; }); if (!next) break;
    }
    return res;
}
const writes = () => state.queries.filter(entry => entry.calls.some(([method]) => ['insert', 'update', 'delete'].includes(method)));
beforeEach(() => {
    state.replies.length = 0; state.queries.length = 0;
    state.db.from.mockReset().mockImplementation(query);
    state.access.mockReset().mockResolvedValue({ id: site, org_id: org });
});
describe('menu dish ownership before writes', () => {
    it.each([{ dishes: ['invalid'] }, { dishes: [dish, dish] }])('rejects malformed/duplicate dish IDs %j without querying', async ({ dishes }) => {
        expect((await invoke(menu, 'post', '/slots', { ...body, dishes })).statusCode).toBe(400);
        expect(state.queries).toEqual([]);
    });
    it.each([-1, 1.5])('rejects invalid portion count %s before persistence', async portions => {
        expect((await invoke(menu, 'post', '/slots', { ...body, portions })).statusCode).toBe(400);
        expect(state.queries).toEqual([]);
    });
    it('denies location access before looking up dish IDs', async () => {
        state.access.mockImplementation(async (_req, res) => { res.status(403).json({ error: 'Denied' }); return null; });
        expect((await invoke(menu, 'post', '/slots', body)).statusCode).toBe(403);
        expect(state.queries).toEqual([]);
    });
    it.each([{ data: [] }, { data: [{ id: dish }] }])('rejects missing or mixed-business dish IDs before creating a week', async ({ data }) => {
        state.replies.push({ data });
        const res = await invoke(menu, 'post', '/slots', { ...body, dishes: [dish, other] });
        expect(res.statusCode).toBe(400); expect(writes()).toEqual([]);
        expect(state.queries[0].calls).toContainEqual(['eq', 'org_id', org]);
        expect(state.queries[0].calls).toContainEqual(['in', 'id', [dish, other]]);
    });
    it('fails closed when dish ownership lookup fails', async () => {
        state.replies.push({ error: { message: 'private database detail' } });
        const res = await invoke(menu, 'post', '/slots', body);
        expect(res.statusCode).toBe(503); expect(writes()).toEqual([]);
        expect(JSON.stringify(res.body)).not.toContain('private database detail');
    });
    it.each(['week', 'slot'])('does not treat a failed %s lookup as absence', async failed => {
        state.replies.push({ data: [{ id: dish }] });
        if (failed === 'slot') state.replies.push({ data: week });
        state.replies.push({ error: { message: 'private database detail' } });
        const res = await invoke(menu, 'post', '/slots', body);
        expect(res.statusCode).toBe(500); expect(writes()).toEqual([]);
        expect(JSON.stringify(res.body)).not.toContain('private database detail');
    });
    it('preserves zero portions when inserting a slot', async () => {
        state.replies.push({ data: [{ id: dish }] }, { data: week }, { data: null }, { data: { id: 'slot', portions: 0 } });
        expect((await invoke(menu, 'post', '/slots', body)).statusCode).toBe(200);
        expect(writes()[0].calls.find(([method]) => method === 'insert')[1]).toMatchObject({ portions: 0, dishes: [dish] });
    });
    it('binds a replacement to its verified parent week and preserves zero', async () => {
        state.replies.push({ data: [{ id: dish }] }, { data: week }, { data: { id: 'slot' } }, { data: { id: 'slot' } });
        expect((await invoke(menu, 'post', '/slots', body)).statusCode).toBe(200);
        expect(writes()[0].calls).toContainEqual(['eq', 'menu_week_id', week.id]);
        expect(writes()[0].calls.find(([method]) => method === 'update')[1].portions).toBe(0);
    });
    it('allows an empty slot without a dish lookup', async () => {
        state.replies.push({ data: week }, { data: null }, { data: { id: 'slot' } });
        expect((await invoke(menu, 'post', '/slots', { ...body, dishes: [] })).statusCode).toBe(200);
        expect(state.queries.some(entry => entry.table === 'dishes')).toBe(false);
    });
    it.each(['week', 'slots'])('returns an error when menu %s cannot be read', async failed => {
        if (failed === 'slots') state.replies.push({ data: week });
        state.replies.push({ error: { message: 'private detail' } });
        const res = await invoke(menu, 'get', '/', {}, { messId: site, startDate: '2026-10-12' });
        expect(res.statusCode).toBe(500); expect(JSON.stringify(res.body)).not.toContain('private detail');
    });
});
describe('inventory read isolation and uncertainty', () => {
    const recipe = { dish_id: dish, ingredient_id: ingredient, qty_per_portion: 2, ingredients: { name: 'Rice', unit: 'kg' } };
    const slots = [{ dishes: [dish], portions: 3 }];
    it('filters both recipe dishes and ingredients by authenticated business', async () => {
        state.replies.push({ data: week }, { data: slots }, { data: [recipe] }, { data: [{ ingredient_id: ingredient, current_stock: 1 }] });
        const res = await invoke(inventory, 'get', '/shopping-list', {}, stockQuery);
        expect(res.statusCode).toBe(200);
        expect(res.body.data.items[0]).toMatchObject({ total_needed: 6, in_stock: 1, to_buy: 5 });
        const read = state.queries.find(entry => entry.table === 'dish_ingredients');
        expect(read.calls).toContainEqual(['eq', 'dishes.org_id', org]);
        expect(read.calls).toContainEqual(['eq', 'ingredients.org_id', org]);
        expect(read.calls.find(([method]) => method === 'select')[1]).toContain('dishes!inner');
        expect(read.calls.find(([method]) => method === 'select')[1]).toContain('ingredients!inner');
    });
    it('preserves a zero-portion plan instead of generating fifty portions', async () => {
        state.replies.push({ data: week }, { data: [{ dishes: [dish], portions: 0 }] }, { data: [recipe] }, { data: [] });
        const res = await invoke(inventory, 'get', '/shopping-list', {}, stockQuery);
        expect(res.statusCode).toBe(200); expect(res.body.data.items).toEqual([]);
    });
    it('returns no foreign recipe details when tenant-filtered joins return no rows', async () => {
        state.replies.push({ data: week }, { data: slots }, { data: [] });
        const res = await invoke(inventory, 'get', '/shopping-list', {}, stockQuery);
        expect(res.body.data.items).toEqual([]); expect(state.queries).toHaveLength(3);
    });
    it.each([0, 1, 2, 3])('does not invent empty/zero stock when shopping read %s fails', async failed => {
        const good = [{ data: week }, { data: slots }, { data: [recipe] }, { data: [] }];
        state.replies.push(...good.slice(0, failed), { error: { message: 'private detail' } });
        const res = await invoke(inventory, 'get', '/shopping-list', {}, stockQuery);
        expect(res.statusCode).toBe(500); expect(res.body.data).toBeNull();
        expect(JSON.stringify(res.body)).not.toContain('private detail');
    });
    it.each([0, 1])('does not invent empty dashboard stock when read %s fails', async failed => {
        if (failed === 1) state.replies.push({ data: [{ id: ingredient, unit: 'kg' }] });
        state.replies.push({ error: { message: 'private detail' } });
        expect((await invoke(inventory, 'get', '/', {}, { messId: site })).statusCode).toBe(500);
    });
    it('retains an explicit zero reorder threshold', async () => {
        state.replies.push({ data: [{ id: ingredient, name: 'Rice', unit: 'kg' }] }, { data: [{ ingredient_id: ingredient, current_stock: 1, reorder_threshold: 0 }] });
        const res = await invoke(inventory, 'get', '/', {}, { messId: site });
        expect(res.body.data[0]).toMatchObject({ reorder_threshold: 0, status: 'ok' });
    });
});

it('menu deletion cannot erase task-credit or menu history', async () => {
    const res = await invoke(menu, 'delete', '/week', {}, { messId: site, weekStartDate: '2026-10-12' });
    expect(res.statusCode).toBe(409); expect(res.body.code).toBe('MENU_DELETION_DISABLED'); expect(state.queries).toEqual([]);
});
it.each([0, 8])('rejects invalid menu day %s before querying', async dayOfWeek => {
    expect((await invoke(menu, 'post', '/slots', { ...body, dayOfWeek })).statusCode).toBe(400);
    expect(state.queries).toEqual([]);
});
it('accepts Sunday as day seven', async () => {
    state.replies.push({ data: week }, { data: null }, { data: { id: 'sunday' } });
    expect((await invoke(menu, 'post', '/slots', { ...body, dishes: [], dayOfWeek: 7 })).statusCode).toBe(200);
});
