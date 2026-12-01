/** Policy mapping and state-machine defense in depth; synthetic DB only. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
import { orderStatusPolicy, hasOrderPermission, orderTransitionInput } from '@hospitalityos/contracts/restaurant-actions';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, events: {}, trackEvent: vi.fn() }));
import { updateOrderStatus, syncOrderFromKOTs } from '../lib/orderStateMachine.js';
const orderId = '40000000-0000-4000-8000-000000000001', siteA = '30000000-0000-4000-8000-000000000001', siteB = '30000000-0000-4000-8000-000000000002';
beforeEach(() => {
    state.replies.length = state.queries.length = 0;
    state.db.from.mockReset().mockImplementation(table => {
        const entry = { table, calls: [] }; state.queries.push(entry); const builder = {};
        for (const method of ['select', 'eq', 'neq', 'in', 'update', 'insert']) builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
        const reply = () => { if (!state.replies.length) throw Error('Unexpected fixture read'); return state.replies.shift(); };
        builder.single = () => Promise.resolve(reply()); builder.then = (a, b) => Promise.resolve(reply()).then(a, b); return builder;
    });
});
it.each([
    ['pending','orders:manage'], ['confirmed','orders:manage'], ['completed','orders:manage'],
    ['preparing','orders:TransitionKitchen'], ['partially_ready','orders:TransitionKitchen'], ['ready','orders:TransitionKitchen'],
    ['served','orders:TransitionFloor'], ['bill_requested','orders:TransitionFloor'],
    ['billed','orders:TransitionBilling'], ['paid','orders:TransitionBilling'],
    ['cancelled','orders:TransitionVoid'], ['rejected','orders:TransitionVoid'], ['voided','orders:TransitionVoid'],
])('existing target policy %s remains %s', (status, policy) => expect(orderStatusPolicy(status)).toBe(policy));
it.each([undefined, null, 1, '', 'constructor', '__proto__', 'unknown'])('untrusted status %j has no policy and cannot authorize', status => {
    expect(orderStatusPolicy(status)).toBeNull(); expect(hasOrderPermission({ '*': true }, orderStatusPolicy(status))).toBe(false);
});
it.each([{}, null, undefined, { 'orders:*': 'true' }, Object.create({ '*': true }), ['orders:*']])('untrusted permission evidence %# denies before even reading the order', async permissions => {
    const result = await updateOrderStatus(orderId, 'paid', { source: 'staff', permissions });
    expect(result.error).toBe('UNAUTHORIZED_TRANSITION'); expect(state.db.from).not.toHaveBeenCalled();
});
it.each(['staff','kitchen','untrusted-source'])('omitted %s evidence cannot skip the state-machine check', async source => {
    expect((await updateOrderStatus(orderId, 'paid', { source })).error).toBe('UNAUTHORIZED_TRANSITION'); expect(state.db.from).not.toHaveBeenCalled();
});
it('kitchen evidence cannot be used for a billing target', async () => {
    expect((await updateOrderStatus(orderId, 'paid', { source: 'kitchen', permissions: { 'orders:TransitionKitchen': true } })).error).toBe('UNAUTHORIZED_TRANSITION'); expect(state.db.from).not.toHaveBeenCalled();
});
it.each(['orders:TransitionBilling', 'orders:*', '*', 'all'])('explicit %s evidence preserves allowed staff transitions and pins location/status writes', async policy => {
    state.replies.push({ data: { id: orderId, mess_id: siteA, status: 'billed', total_amount: 105, table_id: null } }, { data: { id: orderId, status: 'paid' } }, { data: null });
    const result = await updateOrderStatus(orderId, 'paid', { source: 'staff', permissions: { [policy]: true }, expectedMessId: siteA, payment: {method:'cash',expectedTotal:105} });
    expect(result.success).toBe(true); expect(state.queries[0].calls).toContainEqual(['eq', 'mess_id', siteA]);
    expect(state.queries[1].calls).toContainEqual(['eq', 'mess_id', siteA]); expect(state.queries[1].calls).toContainEqual(['eq', 'status', 'billed']);
});
it('an order that changed location after the route check cannot be adopted or mutated', async () => {
    state.replies.push({ data: { id: orderId, mess_id: siteB, status: 'billed', total_amount: 105 } });
    expect((await updateOrderStatus(orderId, 'paid', { permissions: { 'orders:*': true }, expectedMessId: siteA, payment: {method:'cash',expectedTotal:105} })).error).toBe('ORDER_NOT_FOUND');
    expect(state.queries.some(query => query.calls.some(([method]) => method === 'update'))).toBe(false);
});
it('a competing location/status write cannot report a successful transition', async () => {
    state.replies.push({ data: { id: orderId, mess_id: siteA, status: 'billed', total_amount: 105 } }, { error: { code: 'PGRST116' } });
    expect((await updateOrderStatus(orderId, 'paid', { permissions: { 'orders:*': true }, expectedMessId: siteA, payment: {method:'cash',expectedTotal:105} })).error).toBe('RACE_CONDITION');
    expect(state.queries.some(query => query.table === 'order_status_log')).toBe(false);
});
it('KOT synchronization carries its location boundary through the dependent order read', async () => {
    state.replies.push({ data: [{ id: orderId, status: 'ready' }] }, { data: { status: 'preparing' } }, { data: null });
    await syncOrderFromKOTs(orderId, { expectedMessId: siteA, payment: {method:'cash',expectedTotal:105}, permissions: { 'orders:TransitionKitchen': true }, changedBy: orderId });
    expect(state.queries).toHaveLength(3); for (const query of state.queries) expect(query.calls).toContainEqual(['eq', 'mess_id', siteA]);
});
it('transition input strips client authority claims and bounds the reason', () => {
    expect(orderTransitionInput.parse({ status: 'paid', reason: '  reviewed  ', actor: 'attacker', permissions: { '*': true }, messId: siteB })).toEqual({ status: 'paid', reason: 'reviewed' });
    expect(orderTransitionInput.safeParse({ status: 'paid', reason: 'x'.repeat(501) }).success).toBe(false);
});

it('database transition diagnostics are not returned to the caller', async () => {
    state.replies.push({data:{id:orderId,mess_id:siteA,status:'billed',total_amount:105}},{error:{code:'XX000',message:'private diagnostic'}});
    const result=await updateOrderStatus(orderId,'paid',{permissions:{'orders:*':true},expectedMessId:siteA,payment:{method:'cash',expectedTotal:105}});
    expect(result.error).toBe('DB_ERROR');expect(JSON.stringify(result)).not.toContain('private');
});
it.each(['paid','ready'])('related records for %s are also pinned to the parent location',async status=>{
    state.replies.push({data:{id:orderId,mess_id:siteA,status:status==='paid'?'billed':'preparing',total_amount:105,table_id:siteB}},{data:{id:orderId,status}},{data:null},{data:null},{data:null});
    expect((await updateOrderStatus(orderId,status,{permissions:{'orders:*':true},expectedMessId:siteA,...(status==='paid'?{payment:{method:'cash',expectedTotal:105}}:{})})).success).toBe(true);
    const related=state.queries.filter(query=>['restaurant_tables','table_sessions','kitchen_order_tickets'].includes(query.table));
    expect(related.length).toBeGreaterThan(0);for(const query of related)expect(query.calls).toContainEqual(['eq','mess_id',siteA]);
});
