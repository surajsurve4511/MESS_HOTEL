/** Real QR order route replay boundary with synthetic persistence, no sockets. Codex, 2026-10-08. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn() }, verify: vi.fn(), product: vi.fn(), replies: [], queries: [], logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/subscriptions/products.js', () => ({ verifyPublicLocationProduct: state.product }));
vi.mock('../platform/observability/logger.js', () => ({ logger: state.logger, events: {}, trackEvent: vi.fn(), trackRPC: vi.fn(), maskPhone: vi.fn() }));
vi.mock('../lib/session.js', () => ({ verifySessionToken: state.verify, signSessionToken: vi.fn(), SESSION_DURATION_HOURS: 4, MAX_ORDERS_PER_SESSION: 20 }));
import { validGuestRetryKey } from '../products/restaurant/guestReplay.js';
const sid = '10000000-0000-4000-8000-000000000001', table = '20000000-0000-4000-8000-000000000001';
const site = '30000000-0000-4000-8000-000000000001', oid = '40000000-0000-4000-8000-000000000001', dish = '50000000-0000-4000-8000-000000000001';
const receipt = { id: oid, order_number: 'TEST ONLY own order', status: 'preparing', total_amount: 105, guest_request: {items:[{dishId:dish,quantity:1,variantName:null,modifiers:[],notes:null}],customerName:'QR Customer',customerPhone:null} };
let router;
function query(name) {
    const entry = { name, calls: [] }; state.queries.push(entry); const builder = {};
    for (const method of ['select', 'eq', 'update']) builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
    const reply = () => { if (!state.replies.length) throw Error('Unexpected synthetic query'); const value = state.replies.shift(); if (value instanceof Error) throw value;
        if (value.rows) return { data: value.rows.find(row => entry.calls.filter(c => c[0] === 'eq').every(([,field,match]) => row[field] === match)) || null };
        return value; };
    builder.maybeSingle = builder.single = () => Promise.resolve().then(reply);
    builder.then = (a, b) => Promise.resolve().then(reply).then(a, b); return builder;
}
async function invoke(patch = {}) {
    const req = { headers: { authorization: 'Bearer capability' }, body: { items: [{ dishId: dish, quantity: 1 }], idempotencyKey: 'TEST ONLY retry', ...patch } };
    const res = { statusCode: 200, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; }, set() { return this; } };
    const route = router.stack.find(l => l.route?.path === '/order').route;
    for (const layer of route.stack) { let proceed = false; await layer.handle(req, res, () => { proceed = true; }); if (!proceed) break; }
    return res;
}
const writeQueries = () => state.queries.filter(q => q.calls.some(c => c[0] === 'update'));
const replayQuery = () => state.queries.find(q => q.name === 'restaurant_orders');
beforeAll(async () => { vi.useFakeTimers(); router = (await import('../products/restaurant/guest.routes.js')).default; });
afterAll(() => { vi.clearAllTimers(); vi.useRealTimers(); });
beforeEach(() => {
    vi.setSystemTime(Date.now() + 61000); vi.clearAllMocks(); state.queries.length = 0; state.replies.length = 0;
    state.db.from.mockImplementation(query); state.product.mockResolvedValue(true);
    state.verify.mockReturnValue({ sessionId: sid, tableId: table, messId: site });
    state.replies.push({ data: { id: sid, table_id: table, mess_id: site, is_active: true, expires_at: new Date(Date.now() + 3600000).toISOString(), order_count: 1, max_orders: 20 } });
    state.db.rpc.mockReset().mockResolvedValue({ data: { order_id: oid, order_number: 'UNTRUSTED RPC number', status: 'pending', total_amount: 999, deduplicated: true } });
});
it('a replay returns the stored scoped receipt rather than the global RPC payload', async () => {
    state.replies.push({ data: receipt }); const res = await invoke({ messId: 'foreign', tableId: 'foreign', sessionId: 'foreign' });
    expect(res.body).toEqual({ orderId: oid, orderNumber: receipt.order_number, status: 'preparing', totalAmount: 105, deduplicated: true });
    expect(replayQuery().calls).toContainEqual(['eq', 'session_id', sid]); expect(replayQuery().calls).toContainEqual(['eq', 'table_id', table]);
    expect(replayQuery().calls).toContainEqual(['eq', 'mess_id', site]); expect(replayQuery().calls).toContainEqual(['eq', 'id', oid]);
    expect(writeQueries()).toHaveLength(0);
});
it.each([{ mess_id: 'foreign-business-site' }, { mess_id: 'another-site' }, { session_id: 'old-session' }, { session_id: null }, { id: 'unknown-order' }])('global success replay for %j discloses no private receipt', async patch => {
    state.replies.push({ rows: [{ ...receipt, mess_id: site, session_id: sid, table_id: table, ...patch }] }); const res = await invoke();
    expect(res.statusCode).toBe(409); expect(res.body).toEqual({ error: 'ORDER_REPLAY_SCOPE_CONFLICT' }); expect(writeQueries()).toHaveLength(0);
    expect(JSON.stringify(res.body)).not.toContain(oid); expect(JSON.stringify(res.body)).not.toContain('UNTRUSTED');
});
it('unique-key collision recovery uses the same session/table/location boundary', async () => {
    state.db.rpc.mockResolvedValue({ error: { code: '23505', message: 'idempotency_key constraint' } }); state.replies.push({ data: receipt });
    const res = await invoke(); expect(res.statusCode).toBe(200); expect(res.body.orderNumber).toBe(receipt.order_number);
    for (const [field, value] of [['session_id', sid], ['table_id', table], ['mess_id', site], ['idempotency_key', 'TEST ONLY retry']]) expect(replayQuery().calls).toContainEqual(['eq', field, value]);
    expect(writeQueries()).toHaveLength(0);
});
it('foreign unique-key collision never reads or returns an unscoped receipt', async () => {
    state.db.rpc.mockResolvedValue({ error: { code: '23505', message: 'idempotency_key constraint' } }); state.replies.push({ data: null });
    expect((await invoke()).statusCode).toBe(409); expect(writeQueries()).toHaveLength(0);
});
it.each(['success', 'collision'])('a %s replay lookup failure is unavailable rather than false success', async mode => {
    if (mode === 'collision') state.db.rpc.mockResolvedValue({ error: { code: '23505', message: 'idempotency_key constraint private details' } });
    state.replies.push({ error: { message: 'private database diagnostics' } }); const res = await invoke();
    expect(res.statusCode).toBe(503); expect(res.body).toEqual({ error: 'ORDER_REPLAY_UNAVAILABLE' }); expect(writeQueries()).toHaveLength(0);
});
it('a thrown replay query fails closed', async () => {
    state.replies.push(Error('private detail')); expect((await invoke()).body).toEqual({ error: 'ORDER_REPLAY_UNAVAILABLE' });
});
it.each([null, {}, { order_id: 'bad', deduplicated: true }, { order_id: oid, deduplicated: 'true' }, { order_id: oid }])('malformed RPC reply %j never exposes identifiers or writes', async data => {
    state.db.rpc.mockResolvedValue({ data }); expect((await invoke()).body).toEqual({ error: 'ORDER_RESULT_UNAVAILABLE' }); expect(writeQueries()).toHaveLength(0);
});
it.each(['', [], {}, 7, true, 'x'.repeat(201)])('invalid retry key %j is rejected before RPC invocation', async idempotencyKey => {
    expect((await invoke({ idempotencyKey })).statusCode).toBe(400); expect(state.db.rpc).not.toHaveBeenCalled();
});
it.each([undefined, null, 'x', 'x'.repeat(200)])('legacy valid optional key %j stays accepted', key => { expect(validGuestRetryKey(key)).toBe(true); });
it('an impossible null-key unique collision has no unscoped fallback', async () => {
    state.db.rpc.mockResolvedValue({ error: { code: '23505', message: 'idempotency_key constraint' } });
    expect((await invoke({ idempotencyKey: null })).statusCode).toBe(409); expect(replayQuery()).toBeUndefined();
});
it('a thrown service RPC returns a handled error without logging private input', async () => {
    state.db.rpc.mockRejectedValue(Error('private diagnostics')); const res = await invoke(); expect(res.statusCode).toBe(500);
    expect(state.logger.error).toHaveBeenCalledWith({ event: undefined }, expect.any(String));
});
it('fresh successful creation retains the existing envelope and does not log customer name', async () => {
    state.db.rpc.mockResolvedValue({ data: { order_id: oid, order_number: 'TEST ONLY new', status: 'pending', total_amount: 105, deduplicated: false } });
    const res = await invoke({ customerName: 'private customer name' });
    expect(res.statusCode).toBe(201); expect(res.body).toMatchObject({ orderId: oid, totalAmount: 105, deduplicated: false });
    expect(JSON.stringify(state.logger.info.mock.calls)).not.toContain('private customer name');
});

it('fresh creation uses one session-bound transaction without follow-up linkage writes',async()=>{
 state.db.rpc.mockResolvedValue({data:{order_id:oid,order_number:'TEST ONLY',status:'pending',total_amount:105,deduplicated:false}});
 expect((await invoke()).statusCode).toBe(201);
 expect(state.db.rpc).toHaveBeenCalledWith('create_session_qr_order',expect.objectContaining({p_session:sid,p_key:'TEST ONLY retry'}));
 expect(writeQueries()).toHaveLength(0);
});
it('same-session retry with a changed payload is a conflict',async()=>{
 state.replies.push({data:{...receipt,guest_request:{...receipt.guest_request,customerName:'different'}}});
 expect((await invoke()).body).toEqual({error:'ORDER_REPLAY_CONFLICT'});expect(writeQueries()).toHaveLength(0);
});
it('an accepted retry at the session quota can return its original receipt',async()=>{
 state.replies[0].data.order_count=20;state.replies.push({data:receipt});
 expect((await invoke()).statusCode).toBe(200);
});
it.each([['SESSION_ORDER_LIMIT',403],['ORDER_REPLAY_CONFLICT',409],['TABLE_COOLDOWN',429],['SESSION_CLOSED',401]])('transaction denial %s has a truthful response',async(message,status)=>{
 state.db.rpc.mockResolvedValue({error:{message}});expect((await invoke()).statusCode).toBe(status);expect(writeQueries()).toHaveLength(0);
});
