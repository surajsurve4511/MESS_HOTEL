/** Guest capability matrix through real middleware/routes, synthetic persistence. Codex, 2026-10-08. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, verify: vi.fn(), product: vi.fn(), queries: [], tables: {}, failTable: null, throwTable: null }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../lib/session.js', () => ({ verifySessionToken: state.verify }));
vi.mock('../platform/subscriptions/products.js', () => ({ verifyPublicLocationProduct: state.product }));
import router from '../products/restaurant/guestOrders.routes.js';
import { requireGuestSession } from '../products/restaurant/guestSession.js';
const sid = '10000000-0000-4000-8000-000000000001';
const table = '20000000-0000-4000-8000-000000000001';
const site = '30000000-0000-4000-8000-000000000001';
const oid = '40000000-0000-4000-8000-000000000001';
const other = '50000000-0000-4000-8000-000000000001';
const writes = () => state.queries.filter(q => q.payload);
function query(name) {
    const entry = { name, filters: [] }; state.queries.push(entry); const builder = {};
    builder.select = columns => { entry.columns = columns; return builder; };
    builder.eq = (column, value) => { entry.filters.push([column, value]); return builder; };
    builder.insert = payload => { entry.payload = payload; return builder; };
    const reply = () => {
        if (state.throwTable === name) throw Error('private persistence diagnostics');
        if (state.failTable === name) return { error: { message: 'private persistence diagnostics' } };
        if (entry.payload) return { data: null, error: null };
        const row = (state.tables[name] || []).find(value => entry.filters.every(([column, match]) => value[column] === match));
        return { data: row ? Object.fromEntries(entry.columns.split(',').map(c => [c.trim(), row[c.trim()]])) : null, error: null };
    };
    builder.maybeSingle = () => Promise.resolve(reply());
    builder.then = (a, b) => Promise.resolve().then(reply).then(a, b);
    return builder;
}
function response() { return { statusCode: 200, status(n) { this.statusCode = n; return this; }, json(value) { this.body = value; return this; }, set: vi.fn() }; }
async function invoke(method = 'get', body = {}, orderId = oid, authorization = 'Bearer capability') {
    const req = { headers: { authorization }, params: { orderId }, body }; const res = response();
    // Execute the real router-level no-store middleware and endpoint stack without a socket.
    router.stack[0].handle(req, res, () => {});
    const path = method === 'get' ? '/order/:orderId/status' : '/feedback';
    const route = router.stack.find(l => l.route?.path === path).route;
    for (const layer of route.stack) { let proceed = false; await layer.handle(req, res, () => { proceed = true; }); if (!proceed) break; }
    return res;
}
beforeEach(() => {
    vi.clearAllMocks(); state.queries.length = 0; state.failTable = state.throwTable = null;
    state.db.from.mockImplementation(query);
    state.verify.mockReturnValue({ sessionId: sid, tableId: table, messId: site }); state.product.mockResolvedValue(true);
    state.tables = { table_sessions: [{ id: sid, table_id: table, mess_id: site, is_active: true, expires_at: new Date(Date.now() + 3600000).toISOString(), order_count: 20, max_orders: 20 }],
        restaurant_orders: [{ id: oid, session_id: sid, table_id: table, mess_id: site, status: 'preparing', eta_mins: 12, customer_phone: 'private' }] };
});

describe('current persisted guest capability', () => {
    it.each([undefined, null, '', 'Bearer ', 'Basic token', ['Bearer capability']])('rejects missing/malformed authorization %j before persistence', async header => {
        const res = await invoke('get', {}, oid, header === undefined ? null : header);
        expect(res.statusCode).toBe(401); expect(state.queries).toHaveLength(0);
    });
    it.each(['SESSION_EXPIRED', 'signature rejected'])('denies failed JWT verification %s', async message => {
        state.verify.mockImplementation(() => { throw Error(message); });
        expect((await invoke()).statusCode).toBe(401); expect(state.queries).toHaveLength(0);
    });
    it.each(['sessionId', 'tableId', 'messId'])('rejects malformed signed %s before DB', async field => {
        state.verify.mockReturnValue({ sessionId: sid, tableId: table, messId: site, [field]: 'bad' });
        expect((await invoke()).statusCode).toBe(401); expect(state.queries).toHaveLength(0);
    });
    it.each(['id', 'table_id', 'mess_id'])('rejects persisted session binding mismatch %s', async field => {
        state.tables.table_sessions[0][field] = other;
        expect((await invoke()).statusCode).toBe(401); expect(state.product).not.toHaveBeenCalled();
    });
    it.each([false, null, 'true'])('requires strict active session %j', async active => {
        state.tables.table_sessions[0].is_active = active;
        expect((await invoke()).body.error).toBe('SESSION_CLOSED');
    });
    it.each([null, '', 'invalid', new Date(0).toISOString()])('fails closed on bad/expired stored expiry %j', async expiry => {
        state.tables.table_sessions[0].expires_at = expiry;
        expect((await invoke()).body.error).toBe('SESSION_EXPIRED'); expect(writes()).toHaveLength(0);
    });
    it('rejects expiry at the exact boundary', async () => {
        const now = Date.now(); vi.spyOn(Date, 'now').mockReturnValue(now);
        try { state.tables.table_sessions[0].expires_at = new Date(now).toISOString(); expect((await invoke()).statusCode).toBe(401); }
        finally { vi.restoreAllMocks(); }
    });
    it.each(['error', 'throw'])('reports a session persistence %s as unavailable, with no private details', async kind => {
        state[kind === 'error' ? 'failTable' : 'throwTable'] = 'table_sessions'; const res = await invoke();
        expect(res.statusCode).toBe(503); expect(JSON.stringify(res.body)).not.toContain('private'); expect(writes()).toHaveLength(0);
    });
    it('rechecks closure on the next request and reads remain allowed at order quota', async () => {
        expect((await invoke()).statusCode).toBe(200); state.tables.table_sessions[0].is_active = false;
        expect((await invoke()).statusCode).toBe(401);
    });
    it('ordering retains the maximum-order gate while reads are independent', async () => {
        const req = { headers: { authorization: 'Bearer capability' } }; const res = response(); const next = vi.fn();
        await requireGuestSession(state.db, { ordering: true })(req, res, next);
        expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
        state.tables.table_sessions[0].order_count = 19;
        await requireGuestSession(state.db, { ordering: true })(req, response(), next); expect(next).toHaveBeenCalledOnce();
    });
    it.each([{ order_count: -1 }, { order_count: '1' }, { max_orders: 0 }, { max_orders: null }])('bad ordering quota fails closed %j', async patch => {
        Object.assign(state.tables.table_sessions[0], patch); const res = response();
        await requireGuestSession(state.db, { ordering: true })({ headers: { authorization: 'Bearer capability' } }, res, vi.fn());
        expect(res.statusCode).toBe(503);
    });
});

describe('minimal status and bound feedback', () => {
    it('projects only matching status/ETA and sets no-store', async () => {
        const res = await invoke(); expect(res.body).toEqual({ orderId: oid, status: 'preparing', etaMins: 12 });
        expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(state.queries[1].filters).toEqual([['id', oid], ['session_id', sid], ['table_id', table], ['mess_id', site]]);
        expect(state.product).toHaveBeenCalledWith(site, 'restaurant');
    });
    it.each(['session_id', 'table_id', 'mess_id'])('both endpoints deny an order from another %s without feedback writes', async field => {
        state.tables.restaurant_orders[0][field] = other;
        expect((await invoke()).statusCode).toBe(404);
        expect((await invoke('post', { orderId: oid, rating: 5 })).statusCode).toBe(404); expect(writes()).toHaveLength(0);
    });
    it('legacy orders without a session do not acquire guest access', async () => {
        state.tables.restaurant_orders[0].session_id = null; expect((await invoke()).statusCode).toBe(404);
    });
    it('unknown and mismatched order IDs have the same non-disclosing response', async () => {
        state.tables.restaurant_orders[0].session_id = other;
        expect((await invoke()).body).toEqual((await invoke('get', {}, other)).body);
    });
    it('rejects non-UUID IDs before order lookup', async () => {
        expect((await invoke('get', {}, 'bad')).statusCode).toBe(400);
        expect(state.queries.every(q => q.name === 'table_sessions')).toBe(true);
    });
    it.each(['error', 'throw'])('order lookup %s is unavailable rather than missing', async kind => {
        state[kind === 'error' ? 'failTable' : 'throwTable'] = 'restaurant_orders';
        expect((await invoke()).statusCode).toBe(503); expect((await invoke('post', { orderId: oid, rating: 5 })).statusCode).toBe(503);
        expect(writes()).toHaveLength(0);
    });
    it('suspension/product removal denies both endpoints on the next request', async () => {
        state.product.mockResolvedValue(false);
        expect((await invoke()).statusCode).toBe(402); expect((await invoke('post', { orderId: oid, rating: 5 })).statusCode).toBe(402);
        expect(state.queries.some(q => q.name === 'restaurant_orders')).toBe(false);
    });
    it('product outage is explicitly unavailable', async () => {
        state.product.mockRejectedValue(Error('private details')); expect((await invoke()).body).toEqual({ error: 'PRODUCT_UNAVAILABLE' });
    });
    it.each([{ rating: 1.5 }, { rating: '5' }, { rating: 0 }, { rating: 6 }, { comments: {} }, { comments: 'x'.repeat(2001) }, { orderId: 'bad' }])('feedback validates bounded input %j', async patch => {
        const res = await invoke('post', { orderId: oid, rating: 5, ...patch });
        expect(res.statusCode).toBe(400); expect(writes()).toHaveLength(0);
    });
    it('uses persisted order identity and strips untrusted scope fields', async () => {
        const res = await invoke('post', { orderId: oid, rating: 5, comments: 'TEST ONLY', sessionId: other, messId: other, tableId: other });
        expect(res.body).toEqual({ success: true }); expect(writes()[0].payload).toEqual({ order_id: oid, rating: 5, comments: 'TEST ONLY' });
    });
    it.each(['error', 'throw'])('feedback persistence %s does not report success', async kind => {
        state[kind === 'error' ? 'failTable' : 'throwTable'] = 'customer_feedback';
        const res = await invoke('post', { orderId: oid, rating: 5 }); expect(res.statusCode).toBe(503); expect(res.body.success).toBeUndefined();
    });
});
