/** Real restaurant mutation guards with synthetic persistence/state-machine boundaries. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn() }, replies: [], queries: [], transition: vi.fn(), sync: vi.fn() }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() }, events: {}, trackEvent: vi.fn() }));
vi.mock('../lib/orderStateMachine.js', async original => ({ ...await original(), updateOrderStatus: state.transition, syncOrderFromKOTs: state.sync }));
import router from '../products/restaurant/staff.routes.js';
const org = '10000000-0000-4000-8000-000000000001', actor = '20000000-0000-4000-8000-000000000001';
const siteA = '30000000-0000-4000-8000-000000000001', siteB = '30000000-0000-4000-8000-000000000002';
const orderId = '40000000-0000-4000-8000-000000000001', ticketId = '50000000-0000-4000-8000-000000000001';
const kitchen = 'orders:TransitionKitchen', billing = 'orders:TransitionBilling', floor = 'orders:TransitionFloor', manage = 'orders:manage', voidPolicy = 'orders:TransitionVoid';
const grant = (site = siteA, permissions = { [kitchen]: true }, name = 'chef', roleOrg = org) => ({ mess_id: site, roles: { org_id: roleOrg, name, permissions } });
const item = { dishId: ticketId, quantity: 1 };
const requestId = '60000000-0000-4000-8000-000000000001';
function query(table) {
    const entry = { table, calls: [], executed: false }; state.queries.push(entry); const builder = {};
    for (const method of ['select', 'eq', 'in', 'order', 'limit', 'gte', 'lte', 'insert', 'update']) builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
    const reply = () => { entry.executed = true; if (!state.replies.length) throw Error('Unexpected fixture read'); return state.replies.shift(); };
    builder.single = builder.maybeSingle = () => Promise.resolve(reply()); builder.then = (a, b) => Promise.resolve(reply()).then(a, b); return builder;
}
async function invoke(path, method = 'put', body = { status: 'ready' }, id = orderId, user = {}) {
    const req = { user: { id: actor, org_id: org, ...user }, params: { id }, query: { messId: siteA }, body,
        userPermissions: { '*': true }, userRole: 'owner' };
    if (path === '/orders' || path === '/capabilities') req.params = {};
    const res = { statusCode: 200, set: vi.fn(), status(n) { this.statusCode = n; return this; }, json(data) { this.body = data; return this; } };
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
    for (const layer of route.stack) { let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break; }
    return res;
}
function authority(grants = [grant()]) { state.replies.push({ data: { owner_id: 'different-owner' } }, { data: grants }); }
function resource(site = siteA, kot = false) {
    state.replies.push({ data: kot ? { id: ticketId, mess_id: site, order_id: orderId, status: 'preparing' } : { id: orderId, mess_id: site, subtotal: 10, status: 'confirmed', payment_status: 'unpaid' } }, { data: { id: site, org_id: org } });
}
function expectNoWrites() {
    expect(state.queries.some(query => query.calls.some(([method]) => ['insert', 'update'].includes(method)))).toBe(false);
    expect(state.db.rpc).not.toHaveBeenCalled(); expect(state.transition).not.toHaveBeenCalled(); expect(state.sync).not.toHaveBeenCalled();
}
beforeEach(() => {
    state.replies.length = state.queries.length = 0;
    state.db.from.mockReset().mockImplementation(query); state.db.rpc.mockReset().mockImplementation(name => query(`rpc:${name}`));
    state.transition.mockReset().mockResolvedValue({ success: true, order: { id: orderId } }); state.sync.mockReset().mockResolvedValue(undefined);
});
const mutations = [
    ['/orders', 'post', { messId: siteA, requestId, orderType: 'takeaway', items: [item] }],
    ['/orders/:id/confirm', 'put', {}], ['/orders/:id/reject', 'put', { reason: 'fixture reason' }],
    ['/orders/:id/add-items', 'put', { items: [item] }], ['/orders/:id/status', 'put', { status: 'billed' }],
    ['/orders/:id/payment', 'put', { method: 'cash', tipAmount: 10, expectedTotal: 105 }], ['/kot/:id/status', 'put', { status: 'ready' }],
];
it.each(mutations)('%s requires its actual action permission before writes', async (path, method, body) => {
    authority([grant(siteA, {}, 'manager')]); expect((await invoke(path, method, body)).statusCode).toBe(403); expectNoWrites();
});
it.each(mutations)('%s cannot borrow a wildcard from another location', async (path, method, body) => {
    authority([grant(siteA, {}, 'staff'), grant(siteB, { 'orders:*': true }, 'manager')]);
    if (path === '/orders') state.replies.push({ data: { id: siteA, org_id: org } }); else resource();
    const res = await invoke(path, method, { ...body, messId: path === '/orders' ? siteA : siteB, permissions: { '*': true }, actor: 'attacker' });
    expect(res.statusCode).toBe(403); expectNoWrites();
});
it.each([['preparing', kitchen], ['ready', kitchen], ['served', floor], ['bill_requested', floor], ['billed', billing], ['cancelled', voidPolicy], ['voided', voidPolicy], ['completed', manage]])('target %s attaches only its matching location permission', async (status, policy) => {
    authority([grant(siteA, { [policy]: true }), grant(siteB, { '*': true })]); resource();
    const res = await invoke('/orders/:id/status', 'put', { status, reason: '  fixture reason  ', permissions: { '*': true } });
    expect(res.statusCode).toBe(200); expect(state.transition).toHaveBeenCalledWith(orderId, status,
        expect.objectContaining({ changedBy: actor, permissions: { [policy]: true }, expectedMessId: siteA, reason: 'fixture reason' }));
});
it.each([undefined, '', 'constructor', '__proto__', 'unknown', 1])('invalid transition %j is rejected before persistence', async status => {
    expect((await invoke('/orders/:id/status', 'put', { status })).statusCode).toBe(400); expect(state.db.from).not.toHaveBeenCalled();
});
it.each([1, {}, 'x'.repeat(501)])('invalid reason %j is rejected before persistence', async reason => {
    expect((await invoke('/orders/:id/status', 'put', { status: 'paid', reason })).statusCode).toBe(400); expect(state.db.from).not.toHaveBeenCalled();
});
it('malformed resource UUID fails before authority/source reads', async () => {
    expect((await invoke('/orders/:id/payment', 'put', {}, 'not-a-uuid')).statusCode).toBe(400); expect(state.db.from).not.toHaveBeenCalled();
});
it.each(['member', '', undefined])('consumer/blank role %j cannot use a permission wildcard', async name => {
    authority([{ ...grant(), roles: { org_id: org, permissions: { '*': true }, name } }]); expect((await invoke('/orders/:id/payment')).statusCode).toBe(403); expectNoWrites();
});
it('foreign role and platform-admin flag cannot grant merchant actions', async () => {
    authority([grant(siteA, { '*': true }, 'owner', 'foreign-org')]); expect((await invoke('/orders/:id/payment', 'put', {}, orderId, { is_super_admin: true })).statusCode).toBe(403); expectNoWrites();
});
it('permission removal denies the next request with the same actor and resource', async () => {
    authority([grant(siteA, { [voidPolicy]: true })]); resource(); expect((await invoke('/orders/:id/reject')).statusCode).toBe(200);
    state.transition.mockClear(); authority([grant(siteA, {})]); expect((await invoke('/orders/:id/reject')).statusCode).toBe(403); expect(state.transition).not.toHaveBeenCalled();
});
it.each([{ error: { message: 'private' } }, { data: null }])('authority failure is a safe retry response %j', async reply => {
    state.replies.push(reply); const res = await invoke('/orders/:id/payment'); expect(res.statusCode).toBe(503); expect(JSON.stringify(res.body)).not.toContain('private'); expectNoWrites();
});
it('genuine persisted owner receives explicit wildcard evidence', async () => {
    state.replies.push({ data: { owner_id: actor } }); resource(); const res = await invoke('/orders/:id/status', 'put', { status: 'billed' });
    expect(res.statusCode).toBe(200); expect(state.transition.mock.calls[0][2]).toMatchObject({ permissions: { '*': true }, expectedMessId: siteA });
});
it.each(['/orders/:id/confirm', '/orders/:id/reject'])('%s retry still requires current permission', async path => {
    const status = path.endsWith('confirm') ? 'confirmed' : 'rejected'; authority([grant(siteA, { [path.endsWith('confirm') ? manage : voidPolicy]: true })]); resource();
    if (path.endsWith('confirm')) state.replies.push({data:{order_id:orderId,order_number:'FIXTURE',kot_number:1,deduplicated:true}});
    state.transition.mockResolvedValue({ success: false, error: 'INVALID_TRANSITION', currentStatus: status }); expect((await invoke(path)).statusCode).toBe(200);
    state.transition.mockClear(); authority([]); expect((await invoke(path)).statusCode).toBe(403); expect(state.transition).not.toHaveBeenCalled();
});
it('cashier records payment only with location-bound details and state-machine evidence', async () => {
    authority([grant(siteA, { [billing]: true }, 'cashier')]); resource(); state.replies.push({ data: null });
    expect((await invoke('/orders/:id/payment', 'put', { method: 'cash', expectedTotal: 105 })).statusCode).toBe(200);
    expect(state.queries.some(query => query.calls.some(([method]) => method === 'update'))).toBe(false);
    expect(state.transition.mock.calls[0][2].payment).toEqual({ method:'cash', tipAmount:0, expectedTotal:105, splits:[] });
    expect(state.transition.mock.calls[0][2]).toMatchObject({ permissions: { [billing]: true }, expectedMessId: siteA });
});
it('failed payment transition cannot write payment details separately or report success', async () => {
    authority([grant(siteA, { [billing]: true })]); resource();
    state.transition.mockResolvedValue({success:false,error:'DB_ERROR'});
    const res=await invoke('/orders/:id/payment','put',{method:'cash',expectedTotal:105});expect(res.statusCode).toBe(422);
    expect(state.queries.some(q=>q.calls.some(([m])=>m==='update'))).toBe(false);
});
it.each([null, { id: orderId, mess_id: siteB, status: 'preparing' }])('unverified KOT parent %j is denied before writes', async parent => {
    authority(); resource(siteA, true); state.replies.push({ data: parent }); const res = await invoke('/kot/:id/status', 'put', { status: 'ready' }, ticketId);
    expect(res.statusCode).toBe(409); expect(res.body.code).toBe('KOT_PARENT_UNAVAILABLE'); expectNoWrites();
});
it('parent verification failure cannot fall through to kitchen writes', async () => {
    authority(); resource(siteA, true); state.replies.push({ error: { message: 'private' } }); expect((await invoke('/kot/:id/status', 'put', { status: 'ready' }, ticketId)).statusCode).toBe(500); expectNoWrites();
});
it('cancelled parent blocks kitchen writes', async () => {
    authority(); resource(siteA, true); state.replies.push({ data: { id: orderId, mess_id: siteA, status: 'cancelled' } }); expect((await invoke('/kot/:id/status', 'put', { status: 'ready' }, ticketId)).statusCode).toBe(409); expectNoWrites();
});
it('allowed kitchen update resolves location, pins ticket identity and carries actor into sync', async () => {
    authority(); resource(siteA, true); state.replies.push({ data: { id: orderId, mess_id: siteA, status: 'preparing' } }, { data: { id: ticketId, mess_id: siteA, order_id: orderId } }, { data: null });
    const res = await invoke('/kot/:id/status', 'put', { status: 'ready' }, ticketId); expect(res.statusCode).toBe(200);
    expect(state.db.rpc).toHaveBeenCalledWith('restaurant_update_kot', {p_ticket:ticketId,p_mess:siteA,p_actor:actor,p_expected:'preparing',p_status:'ready'});
    expect(state.sync).toHaveBeenCalledWith(orderId, { changedBy: actor, expectedMessId: siteA, permissions: { [kitchen]: true } });
});
it('a competing ticket change stops item writes and synchronization', async () => {
    authority(); resource(siteA, true); state.replies.push({ data: { id: orderId, mess_id: siteA, status: 'preparing' } }, { data: null });
    const res = await invoke('/kot/:id/status', 'put', { status: 'ready' }, ticketId); expect(res.statusCode).toBe(409); expect(res.body.code).toBe('KOT_CHANGED'); expect(state.sync).not.toHaveBeenCalled();
});
it.each(['create', 'add'])('%s succeeds for a current manage permission without backfilling roles', async action => {
    authority([grant(siteA, { [manage]: true }, 'manager')]);
    if (action === 'create') state.replies.push({ data: { id: siteA, org_id: org } }); else resource();
    if (action === 'create') state.replies.push({data:{order_id:orderId,order_number:'FIXTURE',kot_number:1,deduplicated:false,request_id:requestId}});
    else state.replies.push({data:{kot_number:1}});
    const res = await invoke(action === 'create' ? '/orders' : '/orders/:id/add-items', action === 'create' ? 'post' : 'put', { messId: siteA, requestId, orderType: 'takeaway', items: [item] });
    expect(res.statusCode).toBe(action === 'create' ? 201 : 200); if(action==='create') expect(state.db.rpc).toHaveBeenCalledWith('restaurant_create_staff_order',expect.objectContaining({p_mess:siteA,p_actor:actor}));
    else expect(state.db.rpc).toHaveBeenCalledWith('restaurant_add_items',expect.objectContaining({p_order:orderId,p_mess:siteA,p_actor:actor}));
});
it.each([true, false])('capability read returns verified create hint %j without writes', async allowed => {
    state.replies.push({ data: { id: siteA, org_id: org } }); authority([grant(siteA, allowed ? { [manage]: true } : {})]);
    const res = await invoke('/capabilities', 'get'); expect(res.body).toEqual({ locationId: siteA, canCreateOrder: allowed }); expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store'); expectNoWrites();
});

it.each([undefined,'bad',{}])('creation location %j fails before authority or sequence access',async messId=>{
    const res=await invoke('/orders','post',{messId,orderType:'takeaway',items:[item]});
    expect(res.statusCode).toBe(400);expect(state.db.from).not.toHaveBeenCalled();expectNoWrites();
});
it('records expenses on the authorized location date after India midnight, not the database date', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-27T18:35:00Z'));
    try {
        state.replies.push({ data: { id: siteA, org_id: org, timezone: 'Asia/Kolkata' } },
            { data: { owner_id: actor } }, { data: { id: orderId, date: '2026-10-28' } });
        const res = await invoke('/expenses', 'post', { messId: siteA, category: 'Miscellaneous', amount: 12.5 });
        expect(res.statusCode).toBe(201);
        expect(state.queries.find(query => query.table === 'daily_expenses').calls).toContainEqual(['insert', expect.objectContaining({ date: '2026-10-28', amount: 12.5, recorded_by: actor })]);
    } finally { vi.useRealTimers(); }
});
