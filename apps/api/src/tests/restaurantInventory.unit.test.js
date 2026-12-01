/** Restaurant stock API boundary and failure propagation tests. Codex, 2026-10-14. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn() }, allowed: true, replies: [], calls: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../lib/authz.js', () => ({ requireMessAccess: async (_req, res) => {
    if (state.allowed) return { id: site }; res.status(403).json({ error: 'Denied' }); return null;
} }));
vi.mock('../platform/security/security.js', () => ({ requireRole: () => (_req, _res, next) => next() }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn() } }));
import router from '../operations/inventory/restaurantInventory.routes.js';
const site = '10000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000002';
const ingredient = '10000000-0000-4000-8000-000000000003';
const body = { messId: site, requestId: actor, ingredientId: ingredient, qty: 1, type: 'in' };
/** Execute route validation and handlers without listening on a socket. */
async function invoke(method, path, value = body) {
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
    const req = { body: value, query: { messId: site }, user: { id: actor, org_id: actor } };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
    for (const layer of route.stack) { let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break; }
    return res;
}
beforeEach(() => {
    state.allowed = true; state.replies = []; state.calls = []; state.db.rpc.mockReset();
    state.db.from.mockReset().mockImplementation(table => {
        const entry = { table, args: [] }; state.calls.push(entry); const q = {};
        for (const method of ['select','eq','order','insert']) q[method] = (...args) => { entry.args.push([method,...args]); return q; };
        q.single = q.maybeSingle = () => Promise.resolve(state.replies.shift());
        q.then = (yes,no) => Promise.resolve(state.replies.shift()).then(yes,no); return q;
    });
});
it('location denial prevents all stock RPC and ingredient queries', async () => {
    state.allowed = false;
    expect((await invoke('post','/movements')).statusCode).toBe(403);
    expect(state.db.rpc).not.toHaveBeenCalled(); expect(state.db.from).not.toHaveBeenCalled();
});
it.each([0,-1,NaN,Infinity,0.0001,1000001])('invalid quantity %s stops before the RPC', async qty => {
    expect((await invoke('post','/movements',{...body,qty})).statusCode).toBe(400);
    expect(state.db.rpc).not.toHaveBeenCalled();
});
it('successful writes pass authenticated actor and the durable request identity', async () => {
    state.db.rpc.mockResolvedValue({ data: { current_stock: 1 }, error: null });
    expect((await invoke('post','/movements')).statusCode).toBe(200);
    expect(state.db.rpc).toHaveBeenCalledWith('restaurant_inventory_apply', { p_mess: site,p_actor:actor,p_ingredient:ingredient,p_request:actor,p_qty:1,p_type:'in' });
});
it.each([['INVENTORY_INSUFFICIENT',409],['INVENTORY_REQUEST_CONFLICT',409],['INVENTORY_DENIED',403],['INVENTORY_INGREDIENT_MISMATCH',404]])('%s is a visible failure', async (message,status) => {
    state.db.rpc.mockResolvedValue({ error: { message } }); expect((await invoke('post','/movements')).statusCode).toBe(status);
});
it('missing database function never reports a stock change as successful', async () => {
    state.db.rpc.mockResolvedValue({ error: { code: 'PGRST202' } });
    expect((await invoke('post','/movements')).statusCode).toBe(503);
});
it('read failure is not misrepresented as empty ingredients or zero stock', async () => {
    state.replies = [{ error: { message: 'private database detail' } }, { data: [] }];
    const res = await invoke('get','/'); expect(res.statusCode).toBe(503); expect(JSON.stringify(res.body)).not.toContain('private database detail');
});
it('an identical ingredient retry returns the prior ingredient without another ID', async () => {
    state.replies = [{ error: { code: '23505' } }, { data: { id: ingredient,name:'Rice',unit:'kg',category:'Grain' } }];
    expect((await invoke('post','/ingredients',{messId:site,id:ingredient,name:'Rice',unit:'kg',category:'Grain'})).statusCode).toBe(200);
    expect(state.calls[1].args).toContainEqual(['eq','org_id',actor]);
});
it('only a known rolled-back shortage permits replacing a saved movement', async () => {
    state.db.rpc.mockResolvedValue({ error: { message: 'INVENTORY_INSUFFICIENT' } });
    expect((await invoke('post','/movements')).body).toMatchObject({ code: 'INVENTORY_INSUFFICIENT', outcome: 'not_recorded' });
    for (const message of ['INVENTORY_REQUEST_CONFLICT', 'INVENTORY_WRITE_UNVERIFIED']) {
        state.db.rpc.mockResolvedValue({ error: { message } });
        expect((await invoke('post','/movements')).body.outcome).toBeUndefined();
    }
});
