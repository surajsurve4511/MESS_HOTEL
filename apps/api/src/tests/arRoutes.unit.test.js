/** Router-level AR tests with Supabase mocked; no network/DB. Author: Codex, 2026-10-01. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { database, queryLog, responses } = vi.hoisted(() => ({
    database: { from: vi.fn() }, queryLog: [], responses: [],
}));
vi.mock('../platform/data/supabase.js', () => ({ default: database }));
vi.mock('../platform/observability/logger.js', () => ({
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
    events: {}, trackEvent: vi.fn(), trackRPC: vi.fn(), maskPhone: vi.fn(),
}));
vi.mock('../lib/session.js', () => ({
    signSessionToken: () => 'test-session-token', verifySessionToken: vi.fn(),
    SESSION_DURATION_HOURS: 2, MAX_ORDERS_PER_SESSION: 20,
}));

import dishesRouter from '../operations/menu/dishes.routes.js';
import publicRouter from '../operations/ordering/public.routes.js';

const ORG_ID = '10000000-0000-4000-8000-000000000001';
const DISH_ID = '20000000-0000-4000-8000-000000000002';
const TABLE_ID = '30000000-0000-4000-8000-000000000003';
const MESS_ID = '40000000-0000-4000-8000-000000000004';
const assetMetadata = { ar_model_url: '/models/paneer.glb', ar_ios_model_url: '/models/paneer.usdz' };
const dish = { id: DISH_ID, name: 'Paneer tikka', category: 'Starter', est_cost_per_portion: 250, ...assetMetadata };
const publicAccess = () => [{data:{org_id:ORG_ID,organizations:{approval_status:'active'}}},{data:{status:'active',current_period_end:'2099-01-01'}}];
let qrRouter;
let intervalSpy;

/** Record fluent queries and resolve only explicitly queued, local mock responses. */
function mockQuery(table) {
    const entry = { table, filters: [], payload: undefined, operations: [] };
    queryLog.push(entry);
    const builder = {};
    for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'in', 'order', 'lt', 'gt', 'limit']) {
        builder[method] = (...args) => {
            entry.operations.push([method, ...args]);
            if (method === 'select') entry.columns = args[0];
            if (method === 'insert' || method === 'update') entry.payload = args[0];
            if (method === 'eq') entry.filters.push(args);
            return builder;
        };
    }
    const resolve = () => {
        if (!responses.length) throw new Error(`Unexpected query to ${table}`);
        return responses.shift();
    };
    builder.single = builder.maybeSingle = () => Promise.resolve(resolve());
    builder.then = (onFulfilled, onRejected) => Promise.resolve(resolve()).then(onFulfilled, onRejected);
    return builder;
}

/** Invoke the real route middleware without opening a listening socket. */
async function invoke(router, method, path, body = {}, params = {}) {
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
    const req = { body, params, user: { org_id: ORG_ID }, ip: `test-${Math.random()}`, headers: {} };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; },
        set() { return this; }, json(value) { this.body = value; return this; } };
    for (const layer of route.stack) {
        let proceed = false;
        await layer.handle(req, res, error => { if (error) throw error; proceed = true; });
        if (!proceed) break;
    }
    return res;
}

beforeAll(async () => {
    // QR rate limiters schedule cleanup timers; this isolated harness must not leave them running.
    intervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(() => ({ unref() {} }));
    qrRouter = (await import('../products/restaurant/guest.routes.js')).default;
    intervalSpy.mockRestore();
});
afterAll(() => intervalSpy?.mockRestore());
beforeEach(() => {
    queryLog.length = 0;
    responses.length = 0;
    database.from.mockReset().mockImplementation(mockQuery);
});

describe('dish AR writes and tenant boundaries', () => {
    it('creates and returns both assets for the authenticated organization', async () => {
        responses.push({ data: dish }, { data: dish });
        const response = await invoke(dishesRouter, 'post', '/', dish);
        expect(response.statusCode).toBe(201);
        expect(response.body.data).toMatchObject(assetMetadata);
        expect(queryLog[0].payload).toMatchObject({ org_id: ORG_ID, ...assetMetadata });
        expect(queryLog[1].filters).toContainEqual(['org_id', ORG_ID]);
    });

    it('rejects unsafe URLs with 400 before querying the database', async () => {
        const response = await invoke(dishesRouter, 'post', '/', { ...dish, ar_model_url: 'javascript:evil()' });
        expect(response.statusCode).toBe(400);
        expect(response.body.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: 'ar_model_url' })]));
        expect(database.from).not.toHaveBeenCalled();
    });

    it('preserves omitted assets and image when editing an unrelated field', async () => {
        responses.push({ data: { id: DISH_ID } }, { error: null }, { data: dish });
        const response = await invoke(dishesRouter, 'put', '/:id', { notes: 'Served hot' }, { id: DISH_ID });
        expect(response.statusCode).toBe(200);
        expect(queryLog[1].payload).toEqual({ notes: 'Served hot' });
        expect(queryLog[1].filters).toContainEqual(['org_id', ORG_ID]);
        expect(queryLog[2].filters).toContainEqual(['org_id', ORG_ID]);
        expect(response.body.data).toMatchObject(assetMetadata);
    });

    it('saves replacement URLs', async () => {
        const replacement = { ar_model_url: 'https://cdn.example.com/food.glb', ar_ios_model_url: '/models/food.usdz' };
        responses.push({ data: { id: DISH_ID } }, { error: null }, { data: { ...dish, ...replacement } });
        const response = await invoke(dishesRouter, 'put', '/:id', replacement, { id: DISH_ID });
        expect(queryLog[1].payload).toEqual(replacement);
        expect(response.body.data).toMatchObject(replacement);
    });

    it('clears assets with empty strings and null', async () => {
        const cleared = { ar_model_url: null, ar_ios_model_url: null };
        responses.push({ data: { id: DISH_ID } }, { error: null }, { data: { ...dish, ...cleared } });
        const response = await invoke(dishesRouter, 'put', '/:id', { ar_model_url: '', ar_ios_model_url: null }, { id: DISH_ID });
        expect(queryLog[1].payload).toEqual(cleared);
        expect(response.body.data).toMatchObject(cleared);
    });

    it('rejects writes to a dish outside the authenticated organization', async () => {
        responses.push({ data: null });
        const response = await invoke(dishesRouter, 'put', '/:id', assetMetadata, { id: DISH_ID });
        expect(response.statusCode).toBe(403);
        expect(queryLog).toHaveLength(1);
        expect(queryLog[0].filters).toContainEqual(['org_id', ORG_ID]);
    });

    it('reports a failed asset save instead of returning success', async () => {
        responses.push({ data: { id: DISH_ID } }, { error: new Error('test database failure') });
        const response = await invoke(dishesRouter, 'put', '/:id', assetMetadata, { id: DISH_ID });
        expect(response.statusCode).toBe(500);
        expect(response.body.error).toBe('Server error');
        expect(queryLog).toHaveLength(2);
    });
});

describe('recipe ingredient tenant isolation', () => {
    const INGREDIENT = '50000000-0000-4000-8000-000000000005';
    const OTHER = '50000000-0000-4000-8000-000000000006';
    const recipe = [{ ingredient_id: INGREDIENT, qty_per_portion: 0.2, unit: 'kg' }];
    const writes = () => queryLog.filter(query => query.operations.some(([method]) => ['insert', 'update', 'delete'].includes(method)));
    const save = (method, items = recipe) => invoke(dishesRouter, method, method === 'post' ? '/' : '/:id',
        method === 'post' ? { ...dish, recipe: items } : { notes: 'New recipe', recipe: items }, { id: DISH_ID });

    it.each(['post', 'put'])('%s rejects foreign or missing ingredients before any mutation', async method => {
        if (method === 'put') responses.push({ data: { id: DISH_ID } });
        responses.push({ data: [] });
        const response = await save(method);
        expect(response.statusCode).toBe(400);
        expect(writes()).toEqual([]);
        const lookup = queryLog.find(query => query.table === 'ingredients');
        expect(lookup.filters).toContainEqual(['org_id', ORG_ID]);
        expect(lookup.operations).toContainEqual(['in', 'id', [INGREDIENT]]);
        expect(JSON.stringify(response.body)).not.toContain(INGREDIENT);
    });
    it.each(['post', 'put'])('%s requires every ingredient, not just one owned ingredient', async method => {
        if (method === 'put') responses.push({ data: { id: DISH_ID } });
        responses.push({ data: [{ id: INGREDIENT }] });
        expect((await save(method, [...recipe, { ...recipe[0], ingredient_id: OTHER }])).statusCode).toBe(400);
        expect(writes()).toEqual([]);
    });
    it.each(['post', 'put'])('%s fails closed when ingredient ownership cannot be read', async method => {
        if (method === 'put') responses.push({ data: { id: DISH_ID } });
        responses.push({ data: null, error: { message: 'private database details' } });
        const response = await save(method);
        expect(response.statusCode).toBe(503);
        expect(JSON.stringify(response.body)).not.toContain('private database details');
        expect(writes()).toEqual([]);
    });
    it.each(['post', 'put'])('%s rejects duplicate ingredient IDs before querying', async method => {
        expect((await save(method, [...recipe, ...recipe])).statusCode).toBe(400);
        expect(queryLog).toEqual([]);
    });
    it('creates a recipe with verified business-owned ingredients', async () => {
        responses.push({ data: [{ id: INGREDIENT }] }, { data: dish }, { error: null }, { data: dish });
        expect((await save('post')).statusCode).toBe(201);
        expect(writes().map(query => query.table)).toEqual(['dishes', 'dish_ingredients']);
    });
    it('updates a recipe only after verifying its ingredients', async () => {
        responses.push({ data: { id: DISH_ID } }, { data: [{ id: INGREDIENT }] },
            { error: null }, { error: null }, { error: null }, { data: dish });
        expect((await save('put')).statusCode).toBe(200);
        expect(queryLog[1].table).toBe('ingredients');
        expect(writes().map(query => query.table)).toEqual(['dishes', 'dish_ingredients', 'dish_ingredients']);
    });
    it('does not report success if recipe insertion fails', async () => {
        responses.push({ data: [{ id: INGREDIENT }] }, { data: dish }, { error: { message: 'private insert failure' } });
        const response = await save('post');
        expect(response.statusCode).toBe(500);
        expect(queryLog).toHaveLength(3);
        expect(JSON.stringify(response.body)).not.toContain('private insert failure');
    });
    it('stops when clearing the previous recipe fails', async () => {
        responses.push({ data: { id: DISH_ID } }, { data: [{ id: INGREDIENT }] },
            { error: null }, { error: { message: 'delete failed' } });
        expect((await save('put')).statusCode).toBe(500);
        expect(queryLog).toHaveLength(4);
        expect(writes().filter(query => query.operations.some(([method]) => method === 'insert'))).toEqual([]);
    });
    it('clears an owned recipe without an unnecessary ingredient lookup', async () => {
        responses.push({ data: { id: DISH_ID } }, { error: null }, { error: null }, { data: dish });
        expect((await save('put', [])).statusCode).toBe(200);
        expect(queryLog.some(query => query.table === 'ingredients')).toBe(false);
    });
    it('does not erase a recipe separately when dish deletion is blocked', async () => {
        responses.push({ data: { id: DISH_ID } }, { error: { code: '23503', message: 'dependency exists' } });
        expect((await invoke(dishesRouter, 'delete', '/:id', {}, { id: DISH_ID })).statusCode).toBe(500);
        expect(queryLog.map(query => query.table)).toEqual(['dishes', 'dishes']);
    });
    it('does not claim creation succeeded when the final dish read fails', async () => {
        responses.push({ data: dish }, { error: { message: 'private read failure' } });
        const response = await invoke(dishesRouter, 'post', '/', dish);
        expect(response.statusCode).toBe(500);
        expect(JSON.stringify(response.body)).not.toContain('private read failure');
    });
    it('binds the final dish deletion to the verified business', async () => {
        responses.push({ data: { id: DISH_ID } }, { data: dish });
        expect((await invoke(dishesRouter, 'delete', '/:id', {}, { id: DISH_ID })).statusCode).toBe(200);
        expect(queryLog.at(-1).filters).toContainEqual(['org_id', ORG_ID]);
    });
});

describe('public AR menu reads', () => {
    it('returns assets through the standard public menu with organization scoping', async () => {
        responses.push({ data: { org_id: ORG_ID } }, { data: [dish] });
        const response = await invoke(publicRouter, 'get', '/menu/:messId', {}, { messId: MESS_ID });
        expect(response.body.dishes[0]).toMatchObject(assetMetadata);
        expect(queryLog[1].columns).toContain('ar_model_url, ar_ios_model_url');
        expect(queryLog[1].filters).toContainEqual(['org_id', ORG_ID]);
    });

    it('returns assets through the restaurant QR menu', async () => {
        responses.push({ data: { org_id: ORG_ID } }, { data: [dish] },
            { data: [] }, { data: [] }, { data: [] }, { data: [] });
        const response = await invoke(qrRouter, 'get', '/menu/:messId', {}, { messId: MESS_ID });
        expect(response.body.dishes[0]).toMatchObject(assetMetadata);
        expect(queryLog[1].columns).toContain('ar_model_url, ar_ios_model_url');
        expect(queryLog[1].filters).toContainEqual(['org_id', ORG_ID]);
    });

    it('includes assets when a table session initially loads the menu', async () => {
        responses.push({ data: { id: TABLE_ID, table_number: 2, status: 'available',
            messes: { id: MESS_ID, org_id: ORG_ID, name: 'Test restaurant' } } },
        ...publicAccess(), { error: null }, { data: { id: 'session', expires_at: '2026-10-01T20:00:00Z' } }, { data: [dish] });
        const response = await invoke(qrRouter, 'post', '/session/start', { tableId: TABLE_ID });
        expect(response.statusCode).toBe(200);
        expect(response.body.menu.dishes[0]).toMatchObject(assetMetadata);
        expect(queryLog[5].columns).toContain('ar_model_url, ar_ios_model_url');
        expect(queryLog[5].filters).toContainEqual(['org_id', ORG_ID]);
    });
});

describe('public order integrity', () => {
    it('denies public POS orders without DineMaster before writing any order', async () => {
        responses.push({data:{org_id:ORG_ID}},publicAccess()[0],{data:null});
        const response=await invoke(publicRouter,'post','/order',{messId:MESS_ID,items:[{dishId:DISH_ID,qty:1}]});
        expect(response.statusCode).toBe(402);expect(queryLog.every(query=>query.payload===undefined)).toBe(true);
    });
    it('denies QR session creation without DineMaster before mutating sessions', async () => {
        responses.push({data:{id:TABLE_ID,status:'available',messes:{id:MESS_ID,org_id:ORG_ID}}},publicAccess()[0],{data:null});
        const response=await invoke(qrRouter,'post','/session/start',{tableId:TABLE_ID});
        expect(response.statusCode).toBe(402);expect(queryLog.every(query=>query.payload===undefined)).toBe(true);
    });
    it.each([0, -1, 1.5, 51, '2', null])('rejects invalid quantity %j', async qty => {
        responses.push({ data: { org_id: ORG_ID } },...publicAccess());
        const response = await invoke(publicRouter, 'post', '/order', { messId: MESS_ID, items: [{ dishId: DISH_ID, qty }] });
        expect(response.statusCode).toBe(400);
        expect(queryLog).toHaveLength(3);
    });

    it('rejects a dish outside the restaurant organization before writing an order', async () => {
        responses.push({ data: { org_id: ORG_ID } },...publicAccess(), { data: null });
        const response = await invoke(publicRouter, 'post', '/order', { messId: MESS_ID, items: [{ dishId: DISH_ID, qty: 1 }] });
        expect(response.statusCode).toBe(400);
        expect(queryLog[3].filters).toContainEqual(['org_id', ORG_ID]);
        expect(queryLog).toHaveLength(4);
    });

    it('computes the total from the stored price and ignores the supplied price', async () => {
        responses.push({ data: { org_id: ORG_ID } },...publicAccess(), { data: dish },
            { data: { id: 'order' } }, { error: null }, { data: [] });
        const response = await invoke(publicRouter, 'post', '/order', {
            messId: MESS_ID, items: [{ dishId: DISH_ID, qty: 2, price: 1 }],
        });
        expect(response.statusCode).toBe(201);
        expect(response.body.totalAmount).toBe(500);
        expect(queryLog[4].payload.total_amount).toBe(500);
    });
});
