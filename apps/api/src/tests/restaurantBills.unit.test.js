/** Scoped restaurant receipt and collected-tender regressions. Codex, 2026-10-10. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [], text: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('pdfkit', () => ({ default: class {
    constructor() { this.y = 50; this.page = { width: 600, height: 1000, margins: { left: 60, right: 60, top: 50 } }; }
    text(value) { state.text.push(value); this.y += 10; return this; }
    fontSize() { return this; } font() { return this; } fillColor() { return this; }
    strokeColor() { return this; } lineWidth() { return this; } moveTo() { return this; }
    lineTo() { return this; } stroke() { return this; } addPage() { return this; }
    pipe() {} end() {}
} }));
import { fetchBillData, generateBillPDF } from '../lib/billGenerator.js';
const site = '30000000-0000-4000-8000-000000000001';
const orderId = '40000000-0000-4000-8000-000000000001';
const fixture = () => ({ id: orderId, mess_id: site, status: 'paid', order_number: 'TEST-1', subtotal: 100, tax_amount: 5,
    total_amount: 105, tip_amount: 10, payment_status: 'paid', payment_method: 'cash', mess: { id: site, name: 'Shared name', org: { name: 'Correct organization' } } });
beforeEach(() => {
    state.replies.length = state.queries.length = state.text.length = 0;
    state.db.from.mockReset().mockImplementation(table => {
        const entry = { table, calls: [] }; state.queries.push(entry); const query = {};
        for (const method of ['select', 'eq', 'order']) query[method] = (...args) => { entry.calls.push([method, ...args]); return query; };
        const reply = () => { if (!state.replies.length) throw Error('Unexpected bill query'); return state.replies.shift(); };
        query.single = () => Promise.resolve(reply()); query.then = (a, b) => Promise.resolve(reply()).then(a, b); return query;
    });
});
it('receipt organization comes from the authorized location even when names are shared', async () => {
    state.replies.push({ data: fixture() }, { data: [] });
    const result = await fetchBillData(orderId, site);
    expect(result.orgName).toBe('Correct organization');
    expect(state.queries[0].calls).toContainEqual(['eq', 'mess_id', site]);
    expect(state.queries.map(q => q.table)).toEqual(['restaurant_orders', 'restaurant_order_items']);
});
it('missing authorized location fails before any data access', async () => {
    expect((await fetchBillData(orderId)).status).toBe(400); expect(state.db.from).not.toHaveBeenCalled();
});
it.each([null, { ...fixture(), mess_id: 'other-location' }])('a missing or moved order never produces a receipt', async order => {
    state.replies.push({ data: order }); expect((await fetchBillData(orderId, site)).status).toBe(404); expect(state.queries).toHaveLength(1);
});
it.each([null, { id: 'other-location', org: { name: 'Foreign' } }, { id: site, name: 'Shared name' }])('unverified location %j never triggers a name-based lookup', async mess => {
    state.replies.push({ data: { ...fixture(), mess } }); expect((await fetchBillData(orderId, site)).status).toBe(503); expect(state.queries).toHaveLength(1);
});
it.each(['order', 'items'])('%s read failures cannot generate a partial receipt or disclose diagnostics', async failure => {
    if (failure === 'items') state.replies.push({ data: fixture() });
    state.replies.push({ error: { message: 'private SQL diagnostic' } });
    const result = await fetchBillData(orderId, site); expect(result.status).toBe(503); expect(JSON.stringify(result)).not.toContain('private');
});
it.each([null, undefined, {}])('unverified item data %j cannot produce an empty receipt', async items => {
    state.replies.push({ data: fixture() }, { data: items });
    expect(await fetchBillData(orderId, site)).toEqual({ error: 'Bill items are unavailable', status: 503 });
});
it.each([[105, 10, '115.00'], [0.1, 0.2, '0.30'], [105, 0, '105.00']])('receipt total and paid tender include bill %s plus tip %s', (total, tip, paid) => {
    generateBillPDF({ order: { ...fixture(), total_amount: total, tip_amount: tip }, items: [], orgName: 'Fixture' }, { setHeader: vi.fn() });
    expect(state.text).toContain(`Rs. ${paid}`); expect(state.text).toContain(`Paid: Rs. ${paid} (Cash)`);
});
it('split receipt displays its component tenders and identifies mixed settlement', () => {
    generateBillPDF({ order: { ...fixture(), payment_splits: [{ method: 'cash', amount: 100 }, { method: 'upi', amount: 15 }] }, items: [], orgName: 'Fixture' }, { setHeader: vi.fn() });
    expect(state.text).toContain('Paid: Rs. 115.00 (Split)'); expect(state.text).toContain('  Cash: Rs. 100.00'); expect(state.text).toContain('  UPI: Rs. 15.00');
});
