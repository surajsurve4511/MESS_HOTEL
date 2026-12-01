/** Monthly billing period, full scan and transaction-boundary regressions. Codex, 2026-10-12. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
import router from '../products/mess/billing.routes.js';
import { billingMonthSchema, legacySubscriberIds } from '../products/mess/legacyBilling.js';
const org = '10000000-0000-4000-8000-000000000001', actor = '20000000-0000-4000-8000-000000000001';
const site = '30000000-0000-4000-8000-000000000001', invoice = '40000000-0000-4000-8000-000000000001';
const member = n => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
beforeEach(() => {
    state.replies.length = state.queries.length = 0; state.db.rpc.mockReset();
    state.db.from.mockReset().mockImplementation(table => {
        const entry = { table, calls: [] }; state.queries.push(entry); const query = {};
        for (const method of ['select', 'eq', 'in', 'gt', 'order', 'limit', 'range'])
            query[method] = (...args) => { entry.calls.push([method, ...args]); return query; };
        const reply = () => { if (!state.replies.length) throw Error('Unexpected database access'); return state.replies.shift(); };
        query.single = query.maybeSingle = () => Promise.resolve(reply());
        query.then = (a, b) => Promise.resolve(reply()).then(a, b); return query;
    });
});
const authority = () => state.replies.push({ data: { id: site, org_id: org } }, { data: { owner_id: actor } });
async function invoke(path = '/generate', method = 'post', patch = {}) {
    const req = { user: { id: actor, org_id: org }, body: { messId: site, month: '2026-10', ...patch },
        query: { messId: site, month: '2026-10', ...patch } };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    for (const layer of router.stack.find(l => l.route?.path === path && l.route.methods[method]).route.stack) {
        let next = false; await layer.handle(req, res, () => { next = true; }); if (!next) break;
    }
    return res;
}
it.each(['2026-02', '2026-02-01', '2000-02', '9999-12-01'])('canonicalizes accepted month %s', value => {
    expect(billingMonthSchema.parse(value)).toBe(`${value.slice(0, 7)}-01`);
});
it.each(['2026-10-02', '2026-02-30', '2026-13', '2026-00', '0000-01', '26-10', '2026-1', '2026-10 ', '2026-10-01T00:00:00Z'])('rejects ambiguous or invalid period %s before database access', async month => {
    expect((await invoke('/generate', 'post', { month })).statusCode).toBe(400);
    expect(state.db.from).not.toHaveBeenCalled(); expect(state.db.rpc).not.toHaveBeenCalled();
});
it('scans beyond a server row cap, including short pages, until an empty page', async () => {
    const ids = Array.from({ length: 1003 }, (_, n) => member(n + 1));
    for (let n = 0; n < ids.length; n += 100) state.replies.push({ data: ids.slice(n, n + 100).map(id => ({ id })) });
    state.replies.push({ data: [] });
    expect(await legacySubscriberIds(state.db, site)).toEqual(ids);
    expect(state.queries).toHaveLength(12);
    for (const query of state.queries) {
        expect(query.table).toBe('subscribers');
        for (const filter of [['eq', 'mess_id', site], ['eq', 'billing_mode', 'legacy'], ['eq', 'status', 'active'], ['order', 'id', { ascending: true }]])
            expect(query.calls).toContainEqual(filter);
    }
    expect(state.queries.at(-1).calls).toContainEqual(['gt', 'id', member(1003)]);
});
it.each([{ data: null }, { error: { message: 'private diagnostic' } }, { data: [{}] }, { data: [{ id: member(2) }, { id: member(1) }] }, { data: [{ id: member(1) }, { id: member(1) }] }])('fails closed on an unverifiable page %j', async reply => {
    state.replies.push(reply); await expect(legacySubscriberIds(state.db, site)).rejects.toThrow('LEGACY_SUBSCRIBERS_UNAVAILABLE');
});
it('an unavailable later member page prevents any invoice writes', async () => {
    authority(); state.replies.push({ data: [{ id: member(1) }] }, { error: { message: 'private' } });
    const res = await invoke(); expect(res.statusCode).toBe(503); expect(state.db.rpc).not.toHaveBeenCalled();
    expect(JSON.stringify(res.body)).not.toContain('private');
});
it('generates each member through the scoped transaction and counts immutable retries separately', async () => {
    authority(); state.replies.push({ data: [{ id: member(1) }, { id: member(2) }] }, { data: [] });
    state.db.rpc.mockResolvedValueOnce({ data: { invoiceId: invoice, created: true } }).mockResolvedValueOnce({ data: { invoiceId: invoice, created: false } });
    const res = await invoke(); expect(res.statusCode).toBe(200); expect(res.body.data).toMatchObject({ generated: 1, skipped: 1 });
    expect(state.db.rpc).toHaveBeenNthCalledWith(1, 'generate_legacy_member_invoice', { p_org: org, p_actor: actor, p_mess: site, p_subscriber: member(1), p_month: '2026-10-01' });
    expect(state.db.rpc).toHaveBeenCalledTimes(2); expect(state.queries.every(q => !q.calls.some(([op]) => ['insert', 'update'].includes(op)))).toBe(true);
});
it.each([undefined, null, {}, { created: true }, { created: 'true', invoiceId: invoice }, { created: true, invoiceId: 'bad-id' }])('an unverified RPC result %j is unavailable, with no direct-write fallback', async data => {
    authority(); state.replies.push({ data: [{ id: member(1) }] }, { data: [] }); state.db.rpc.mockResolvedValue({ data });
    const res = await invoke(); expect(res.statusCode).toBe(503); expect(res.body.data).toEqual({ generated: 0, skipped: 0 });
    expect(state.queries.map(q => q.table)).toEqual(['messes', 'organizations', 'subscribers', 'subscribers']);
});
it.each(['LEGACY_INVOICE_REVIEW_REQUIRED', 'LEGACY_PLAN_REVIEW_REQUIRED', 'LEGACY_ATTENDANCE_REVIEW_REQUIRED', 'LEGACY_AMOUNT_REVIEW_REQUIRED'])('returns a review conflict for %s without disclosing database details', async message => {
    authority(); state.replies.push({ data: [{ id: member(1) }] }, { data: [] }); state.db.rpc.mockResolvedValue({ error: { message: `${message}: private` } });
    const res = await invoke(); expect(res.statusCode).toBe(409); expect(res.body.code).toBe('BILLING_REVIEW_REQUIRED'); expect(JSON.stringify(res.body)).not.toContain('private');
});
it('a later transaction failure reports confirmed partial counts and safely supports same-period retries', async () => {
    authority(); state.replies.push({ data: [{ id: member(1) }, { id: member(2) }, { id: member(3) }] }, { data: [] });
    state.db.rpc.mockResolvedValueOnce({ data: { invoiceId: invoice, created: true } }).mockResolvedValueOnce({ error: { message: 'private connection failure' } });
    const res = await invoke(); expect(res.statusCode).toBe(503); expect(res.body.data).toEqual({ generated: 1, skipped: 0 }); expect(state.db.rpc).toHaveBeenCalledTimes(2);
    expect(res.body.error).toContain('Retry the same month'); expect(JSON.stringify(res.body)).not.toContain('private');
});
it('a missing transaction never falls back to non-atomic legacy billing', async () => {
    authority(); state.replies.push({ data: [{ id: member(1) }] }, { data: [] });
    state.db.rpc.mockResolvedValue({ error: { code: 'PGRST202', message: 'Missing function' } });
    expect((await invoke()).statusCode).toBe(503); expect(state.queries.some(q => ['invoices', 'subscriber_attendance'].includes(q.table))).toBe(false);
});
it('invoice listing uses the same canonical month identity', async () => {
    authority(); state.replies.push({ data: [], count: 0 }); expect((await invoke('/invoices', 'get')).statusCode).toBe(200);
    expect(state.queries.at(-1).calls).toContainEqual(['eq', 'month', '2026-10-01']);
});
