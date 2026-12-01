/** Persisted role/policy/merchant-owner authority, no remote services. Codex, 2026-10-08. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
import { requireRole, requirePolicy } from '../platform/security/security.js';
import { requireProductOwner } from '../platform/subscriptions/products.js';
import { requireMessAccess } from '../lib/authz.js';
const org = '10000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000002';
const siteA = '20000000-0000-4000-8000-000000000001';
const siteB = '20000000-0000-4000-8000-000000000002';
const grant = (site, name = 'manager', permissions = {}, roleOrg = org) =>
    ({ mess_id: site, roles: { org_id: roleOrg, name, permissions } });

/** Trace persisted authority filters while returning synthetic fixtures. */
function query(table) {
    const entry = { table, calls: [] }; state.queries.push(entry); const builder = {};
    for (const method of ['select', 'eq']) builder[method] = (...args) => { entry.calls.push([method, ...args]); return builder; };
    const reply = () => { if (!state.replies.length) throw Error('Unexpected query'); return state.replies.shift(); };
    builder.single = builder.maybeSingle = () => Promise.resolve(reply());
    builder.then = (a, b) => Promise.resolve(reply()).then(a, b); return builder;
}
function context() {
    const req = { body: {}, query: {}, user: { id: actor, org_id: org } };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    return { req, res, next: vi.fn() };
}
function authority(grants) { state.replies.push({ data: { owner_id: 'owner' } }, { data: grants }); }
beforeEach(() => { state.replies.length = 0; state.queries.length = 0; state.db.from.mockReset().mockImplementation(query); });

describe('current persisted authority', () => {
    it.each([requireRole('manager'), requirePolicy('orders:TransitionKitchen')])('platform-admin flag cannot bypass operating authority for guard %#', async guard => {
        authority([]); const { req, res, next } = context(); req.user.is_super_admin = true;
        await guard(req, res, next); expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
    });
    it.each([requireRole('manager'), requirePolicy('orders:TransitionKitchen')])('foreign-business role cannot grant operating access for guard %#', async guard => {
        authority([grant(siteA, 'manager', { 'orders:*': true }, 'foreign')]); const { req, res, next } = context();
        await guard(req, res, next); expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
    });
    it.each([requireRole('manager'), requirePolicy('orders:TransitionKitchen')])('owner lookup failure cannot fall through to a powerful grant for guard %#', async guard => {
        state.replies.push({ error: { message: 'private failure' } }, { data: [grant(siteA, 'manager', { '*': true })] });
        const { req, res, next } = context(); await guard(req, res, next);
        expect(res.statusCode).toBe(503); expect(next).not.toHaveBeenCalled(); expect(state.queries).toHaveLength(1);
        expect(JSON.stringify(res.body)).not.toContain('private failure');
    });
    it.each([requireRole('manager'), requirePolicy('orders:TransitionKitchen')])('missing owner row is unavailable for guard %#', async guard => {
        state.replies.push({ data: null }); const { req, res, next } = context(); await guard(req, res, next);
        expect(res.statusCode).toBe(503); expect(next).not.toHaveBeenCalled();
    });
    it.each(['subscriber', 'member', 'customer', '', '  '])('wildcards do not turn role %j into staff policy access', async name => {
        authority([grant(siteA, name, { '*': true })]); const { req, res, next } = context();
        await requirePolicy('orders:TransitionKitchen')(req, res, next); expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
    });
    it('cannot inherit policy permissions', async () => {
        authority([grant(siteA, 'chef', Object.create({ 'orders:*': true }))]); const { req, res, next } = context();
        await requirePolicy('orders:TransitionKitchen')(req, res, next); expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
    });
    it('combines role and policy at one location instead of merging grants', async () => {
        authority([grant(siteA, 'manager', {}), grant(siteB, 'chef', { 'orders:TransitionKitchen': true })]);
        const { req, res, next } = context(); await requireRole('manager')(req, res, next); expect(next).toHaveBeenCalledOnce();
        next.mockClear(); await requirePolicy('orders:TransitionKitchen')(req, res, next);
        expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
    });
    it('a role preflight never authorizes another resource location', async () => {
        authority([grant(siteA)]); const { req, res, next } = context(); await requireRole('manager')(req, res, next);
        expect(next).toHaveBeenCalledOnce(); state.replies.push({ data: { id: siteB, org_id: org } });
        expect(await requireMessAccess(req, res, siteB)).toBeNull(); expect(res.statusCode).toBe(403);
    });
    it('resolves policy evidence only from the actual authorized resource location', async () => {
        authority([grant(siteA, 'chef', { 'orders:TransitionKitchen': true }), grant(siteB, 'manager', { 'orders:*': true, 'iam:*': true })]);
        const { req, res, next } = context(); await requirePolicy('orders:TransitionKitchen')(req, res, next);
        expect(next).toHaveBeenCalledOnce(); expect(req.userPermissions).toBeUndefined();
        state.replies.push({ data: { id: siteA, org_id: org } }); expect(await requireMessAccess(req, res, siteA)).toMatchObject({ id: siteA });
        expect(req.userRole).toBe('chef'); expect(req.userPermissions).toEqual({ 'orders:TransitionKitchen': true });
    });
    it('retains genuine owner access without treating a role label as ownership', async () => {
        state.replies.push({ data: { owner_id: actor } }); const { req, res, next } = context();
        await requireRole('manager')(req, res, next); await requirePolicy('orders:TransitionKitchen')(req, res, next);
        expect(next).toHaveBeenCalledTimes(2); expect(state.queries).toHaveLength(1);
    });
    it('loads current authority again on a new request after removal', async () => {
        authority([grant(siteA)]); const first = context(); await requireRole('manager')(first.req, first.res, first.next);
        expect(first.next).toHaveBeenCalledOnce(); authority([]); const second = context();
        await requireRole('manager')(second.req, second.res, second.next); expect(second.res.statusCode).toBe(403);
    });
    it('recognizes a declared system role but not a tenantless non-system role', async () => {
        const shared = grant(siteA, 'manager', {}, null); shared.roles.is_system = true;
        authority([shared]); const first = context(); await requireRole('manager')(first.req, first.res, first.next);
        expect(first.next).toHaveBeenCalledOnce(); shared.roles.is_system = false;
        authority([shared]); const second = context(); await requireRole('manager')(second.req, second.res, second.next);
        expect(second.res.statusCode).toBe(403);
    });
    it('grant-query failure is unavailable rather than a false authorization decision', async () => {
        state.replies.push({ data: { owner_id: 'owner' } }, { error: { message: 'private failure' } });
        const { req, res, next } = context(); await requirePolicy('orders:TransitionKitchen')(req, res, next);
        expect(res.statusCode).toBe(503); expect(next).not.toHaveBeenCalled(); expect(res.body.code).toBe('LOCATION_AUTHORITY_UNAVAILABLE');
    });
});

describe('merchant owner checks', () => {
    it.each([true, 'true', 1])('platform flag %j cannot buy/manage a merchant subscription', async flag => {
        state.replies.push({ data: { owner_id: 'owner' } }); const { req, res, next } = context(); req.user.is_super_admin = flag;
        await requireProductOwner(req, res, next); expect(res.statusCode).toBe(403); expect(next).not.toHaveBeenCalled();
    });
    it('missing organization never grants platform-admin owner access', async () => {
        state.replies.push({ data: null }); const { req, res, next } = context(); req.user.is_super_admin = true;
        await requireProductOwner(req, res, next); expect(res.statusCode).toBe(503); expect(next).not.toHaveBeenCalled();
    });
    it('rejected ownership lookup is a safe retry error', async () => {
        state.db.from.mockImplementation(() => { throw Error('private failure'); }); const { req, res, next } = context();
        await requireProductOwner(req, res, next); expect(res.statusCode).toBe(503); expect(next).not.toHaveBeenCalled();
        expect(JSON.stringify(res.body)).not.toContain('private failure');
    });
});
