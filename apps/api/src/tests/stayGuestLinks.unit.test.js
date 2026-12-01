/** Capability rotation behavior with controlled persistence. Codex, 2026-10-16. */
import { beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { info: vi.fn() } }));
import { rotateStayGuestLink } from '../products/room-service/guestLinks.js';
const req = { user: { id: 'actor', org_id: 'org' }, params: { id: 'stay' } };
const current = { id: 'stay', guest_token_hash: 'old-hash' };
function response() { return { statusCode: 200, headers: {}, set(name, value) { this.headers[name] = value; return this; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }
beforeEach(() => {
    state.replies.length = 0; state.queries.length = 0;
    state.db.from.mockReset().mockImplementation(table => {
        const entry = { table, calls: [] }; state.queries.push(entry); const builder = {};
        for (const method of ['select', 'eq', 'gt', 'update']) builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
        builder.maybeSingle = () => { if (!state.replies.length) throw Error('Unexpected query'); return Promise.resolve(state.replies.shift()); };
        return builder;
    });
});
it('returns a new secret once while persisting only its hash and revoking the previous capability', async () => {
    state.replies.push({ data: current }, { data: { id: 'stay' } });
    const res = response(); await rotateStayGuestLink(req, res);
    expect(res.body.guestPath).toMatch(/^\/stay#[a-f0-9]{64}$/); expect(res.headers['Cache-Control']).toBe('no-store');
    const token = res.body.guestPath.split('#')[1];
    const update = state.queries[1].calls.find(([method]) => method === 'update')[1];
    expect(update.guest_token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(JSON.stringify(update)).not.toContain(token);
    expect(state.queries[1].calls).toContainEqual(['eq', 'guest_token_hash', 'old-hash']);
    for (const query of state.queries) {
        expect(query.calls).toContainEqual(['eq', 'org_id', 'org']);
        expect(query.calls).toContainEqual(['eq', 'status', 'active']);
        expect(query.calls.some(([method, field]) => method === 'gt' && field === 'expires_at')).toBe(true);
    }
});
it('foreign, expired and ended stays produce no write or private link', async () => {
    state.replies.push({ data: null }); const res = response(); await rotateStayGuestLink(req, res);
    expect(res.statusCode).toBe(404); expect(res.body).not.toHaveProperty('guestPath'); expect(state.queries).toHaveLength(1);
});
it('a concurrent rotation or checkout conflicts instead of returning an invalid link', async () => {
    state.replies.push({ data: current }, { data: null }); const res = response(); await rotateStayGuestLink(req, res);
    expect(res.statusCode).toBe(409); expect(res.body).not.toHaveProperty('guestPath');
});
it.each([0, 1])('does not return a capability when persistence step %s fails', async failed => {
    if (failed) state.replies.push({ data: current }); state.replies.push({ error: new Error('offline') });
    await expect(rotateStayGuestLink(req, response())).rejects.toThrow('offline');
});
