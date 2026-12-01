/** Authenticated printer-job route behavior with no printer or provider I/O. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, access: vi.fn(), bill: vi.fn(), calls: [], order: null }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../lib/authz.js', () => ({ requireOrderAccess: state.access }));
vi.mock('../lib/billGenerator.js', () => ({ fetchBillData: state.bill }));
import router from '../operations/printing/restaurantPrint.routes.js';
const id = '10000000-0000-4000-8000-000000000001';
async function invoke(kind = 'kot') {
    const req = { params: { id, kind }, user: { id: 'actor', org_id: 'org' } };
    const res = { statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; },
        set(key, value) { this.headers[key] = value; return this; }, send(bytes) { this.body = bytes; return this; } };
    for (const layer of router.stack.find(layer => layer.route).route.stack) { let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break; }
    return res;
}
beforeEach(() => {
    state.calls.length = 0; state.order = { id, status: 'confirmed', order_number: 'ORD-1', mess: { name: 'Kitchen' }, items: [{ quantity: 1, dish: { name: 'Rice' } }] };
    state.access.mockReset().mockResolvedValue({ mess_id: 'location' }); state.bill.mockReset();
    state.db.from.mockReset().mockImplementation(() => {
        const builder = {}; for (const method of ['select','eq']) builder[method] = (...args) => { state.calls.push([method, ...args]); return builder; };
        builder.maybeSingle = async () => ({ data: state.order }); return builder;
    });
});
it('cannot download another location order when resource access is denied', async () => {
    state.access.mockImplementation(async (_req, res) => { res.status(403).json({ error: 'Denied' }); return null; });
    expect((await invoke()).statusCode).toBe(403); expect(state.db.from).not.toHaveBeenCalled();
});
it('scopes ticket reads to the authorized order and location and prevents caching', async () => {
    const res = await invoke(); expect(Buffer.isBuffer(res.body)).toBe(true); expect(res.headers['Cache-Control']).toBe('no-store');
    expect(state.calls).toContainEqual(['eq', 'id', id]); expect(state.calls).toContainEqual(['eq', 'mess_id', 'location']);
});
it('does not produce a kitchen ticket for an unaccepted order', async () => { state.order.status = 'pending'; expect((await invoke()).statusCode).toBe(409); });
it('does not produce a bill when scoped financial data cannot be verified', async () => {
    state.bill.mockResolvedValue({ error: 'Unavailable', status: 503 }); expect((await invoke('receipt')).statusCode).toBe(503);
    expect(state.bill).toHaveBeenCalledWith(id, 'location');
});
it('unsupported text fails visibly rather than being stripped or sent as printer commands', async () => {
    state.order.items[0].dish.name = 'भोजन'; expect((await invoke()).statusCode).toBe(422);
});
