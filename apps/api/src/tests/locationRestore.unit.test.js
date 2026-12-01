/** Location restore lifecycle unit tests. Antigravity, 2026-11-23.
 * IMP-05 / PLT-07 / PLT-08 / PLT-09 / ACC-03 / ACC-07: tests location restore routing and error handling. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
    owner: null,
    rpc: vi.fn(),
    site: null,
    claims: vi.fn(),
}));

vi.mock('../platform/data/supabase.js', () => ({
    default: {
        rpc: f.rpc,
        auth: { getClaims: f.claims },
        from(table) {
            const q = {
                select: () => q,
                eq: (col, val) => {
                    if (col === 'id' && table === 'messes') {
                        return {
                            ...q,
                            single: async () => ({
                                data: f.site ? { ...f.site, id: val } : null,
                                error: f.site ? null : { message: 'Not found' },
                            }),
                        };
                    }
                    if (col === 'id' && table === 'organizations') {
                        return {
                            ...q,
                            single: async () => ({
                                data: { id: val, owner_id: f.owner },
                                error: null,
                            }),
                        };
                    }
                    return q;
                },
                is: () => q,
                order: () => q,
                limit: () => q,
                single: async () => ({
                    data: table === 'organizations' ? { owner_id: f.owner } : f.site,
                    error: null,
                }),
                then(resolve) {
                    return Promise.resolve({ data: [] }).then(resolve);
                },
            };
            return q;
        },
    },
}));

vi.mock('../platform/observability/logger.js', () => ({
    logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
    trackRequest: vi.fn(),
    getMetrics: vi.fn(() => ({})),
}));

import locations from '../platform/locations/locations.routes.js';

const actor = '20000000-0000-4000-8000-000000000001';
const org = '20000000-0000-4000-8000-000000000002';
const locId = '20000000-0000-4000-8000-000000000003';
const reqKey = '20000000-0000-4000-8000-000000000004';

const validMfaClaims = () => ({
    sub: actor,
    aal: 'aal2',
    amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - 10 }],
});

async function invoke(method, path, body = {}, userOverride = {}) {
    const req = {
        headers: { authorization: 'Bearer test-token' },
        user: { id: actor, org_id: org, is_super_admin: false, approval_status: 'active', ...userOverride },
        identity: { id: actor, factors: [{ status: 'verified' }] },
        body: { key: reqKey, reason: 'Restoring location availability after renovation', ...body },
        params: { id: locId },
        method: method.toUpperCase(),
        url: path,
        originalUrl: `/api/messes${path}`,
    };

    let responseData = null;
    let statusCode = 200;

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(data) {
            responseData = data;
            return this;
        },
        setHeader() {},
        set() {},
    };

    const guards = locations.stack.filter((layer) => !layer.route).map((layer) => layer.handle);
    const route = locations.stack.find((layer) => layer.route?.path === path && layer.route.methods[method.toLowerCase()])?.route;

    if (!route) throw new Error(`No route found for ${method.toUpperCase()} ${path}`);

    for (const handler of [...guards, ...route.stack.map((layer) => layer.handle)]) {
        let nextCalled = false;
        await handler(req, res, (err) => {
            nextCalled = true;
            if (err) throw err;
        });
        if (!nextCalled) break;
    }

    return { statusCode, body: responseData };
}

describe('Location restore and lifecycle endpoints (IMP-05)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        f.owner = actor;
        f.claims.mockResolvedValue({ data: { claims: validMfaClaims() }, error: null });
        f.site = { id: locId, org_id: org, lifecycle_state: 'archived', is_active: false };
    });

    it('requires owner authority for location restore', async () => {
        f.owner = 'different-owner';
        const res = await invoke('post', '/:id/restore');
        expect(res.statusCode).toBe(403);
        expect(res.body?.error).toContain('owner');
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('requires recent MFA assurance for location restore', async () => {
        f.claims.mockResolvedValue({
            data: {
                claims: {
                    sub: actor,
                    aal: 'aal1',
                    amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 10000 }],
                },
            },
            error: null,
        });
        const res = await invoke('post', '/:id/restore');
        expect(res.statusCode).toBe(403);
        expect(res.body?.code).toBe('RECENT_MFA_REQUIRED');
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('validates restore input parameters (key and reason)', async () => {
        const res = await invoke('post', '/:id/restore', { reason: 'tiny' });
        expect(res.statusCode).toBe(400);
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('calls restore_archived_location with correct parameters and returns result', async () => {
        f.rpc.mockResolvedValueOnce({
            data: { locationId: locId, state: 'active', replayed: false },
            error: null,
        });

        const res = await invoke('post', '/:id/restore');
        expect(res.statusCode).toBe(200);
        expect(res.body?.state).toBe('active');
        expect(res.body?.locationId).toBe(locId);
        expect(f.rpc).toHaveBeenCalledWith('restore_archived_location', {
            p_org: org,
            p_actor: actor,
            p_mess: locId,
            p_key: reqKey,
            p_reason: 'Restoring location availability after renovation',
        });
    });

    it('returns HTTP 409 when location is not in archived state', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'LOCATION_NOT_ARCHIVED' },
        });

        const res = await invoke('post', '/:id/restore');
        expect(res.statusCode).toBe(409);
        expect(res.body?.code).toBe('LOCATION_NOT_ARCHIVED');
        expect(res.body?.error).toContain('archived');
    });

    it('returns HTTP 409 on idempotency conflict', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'IDEMPOTENCY_CONFLICT' },
        });

        const res = await invoke('post', '/:id/restore');
        expect(res.statusCode).toBe(409);
        expect(res.body?.code).toBe('IDEMPOTENCY_CONFLICT');
    });

    it('returns HTTP 503 RESTORE_UNVERIFIED on unknown database failure', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'CONNECTION_LOST' },
        });

        const res = await invoke('post', '/:id/restore');
        expect(res.statusCode).toBe(503);
        expect(res.body?.code).toBe('RESTORE_UNVERIFIED');
    });
});
