/** Ownership transfer, role revocation and sole-owner protection tests. Antigravity, 2026-11-23.
 * IMP-02 / ACC-05: exercises the new team routes with synthetic persistence. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
    owner: null, getClaims: vi.fn(), rpc: vi.fn(), reads: [], deleteResult: { error: null },
}));

vi.mock('../platform/data/supabase.js', () => ({ default: {
    auth: { getClaims: f.getClaims }, rpc: f.rpc,
    from(table) {
        f.reads.push(table);
        const q = {
            select: () => q, eq: () => q, is: () => q, order: () => q, limit: () => q,
            single: async () => ({ data: { owner_id: f.owner } }),
            then(resolve) { return Promise.resolve({ data: [] }).then(resolve); },
            delete: () => ({ eq: () => ({ error: f.deleteResult.error }) }),
        };
        return q;
    },
} }));

vi.mock('../platform/observability/logger.js', () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
}));

import team from '../platform/team/team.routes.js';

const actor = '10000000-0000-4000-8000-000000000001';
const org = '10000000-0000-4000-8000-000000000002';
const staffMember = '10000000-0000-4000-8000-000000000003';
const locationA = '10000000-0000-4000-8000-000000000004';

const claims = () => ({
    sub: actor, aal: 'aal2',
    amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - 10 }],
});

async function invoke(path, method = 'post', bodyOverride = {}, userOverride = {}) {
    const bodies = {
        '/roles/revoke': { memberId: staffMember, messId: locationA },
        '/transfer-ownership': { newOwnerId: staffMember },
    };
    const req = {
        headers: { authorization: 'Bearer synthetic-session' },
        user: { id: actor, org_id: org, ...userOverride },
        identity: { id: actor, factors: [{ status: 'verified' }] },
        body: { ...(bodies[path] || {}), ...bodyOverride },
        params: { id: staffMember },
        method: method.toUpperCase(),
    };
    const res = {
        statusCode: 200,
        status(value) { this.statusCode = value; return this; },
        set: vi.fn(),
        json(value) { this.body = value; return this; },
    };
    const route = team.stack.find(
        layer => layer.route?.path === path && layer.route.methods[method]
    );
    if (!route) throw new Error(`No route found for ${method.toUpperCase()} ${path}`);
    const stack = [
        ...team.stack.filter(layer => !layer.route),
        ...route.route.stack,
    ];
    for (const layer of stack) {
        let proceed = false;
        await layer.handle(req, res, () => { proceed = true; });
        if (!proceed) break;
    }
    return res;
}

beforeEach(() => {
    vi.clearAllMocks();
    f.owner = actor;
    f.reads.length = 0;
    f.getClaims.mockResolvedValue({ data: { claims: claims() } });
    f.rpc.mockResolvedValue({ data: { ok: true } });
});

describe('POST /roles/revoke — role revocation', () => {
    it('calls revoke_team_role RPC with correct parameters', async () => {
        f.rpc.mockResolvedValue({ data: { revoked: true, previousRoles: ['role-1'] } });
        const res = await invoke('/roles/revoke');
        expect(res.statusCode).toBe(200);
        expect(f.rpc).toHaveBeenCalledWith('revoke_team_role', {
            p_org: org, p_actor: actor, p_subject: staffMember, p_mess: locationA,
        });
        expect(res.body.revoked).toBe(true);
    });

    it('denies non-owner staff', async () => {
        f.owner = 'someone-else';
        const res = await invoke('/roles/revoke');
        expect(res.statusCode).toBe(403);
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('denies password-only requests', async () => {
        f.getClaims.mockResolvedValue({ data: { claims: { ...claims(), aal: 'aal1' } } });
        const res = await invoke('/roles/revoke');
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('RECENT_MFA_REQUIRED');
    });

    it('handles OWNER_ROLE_PROTECTED from RPC', async () => {
        f.rpc.mockResolvedValue({ error: { message: 'OWNER_ROLE_PROTECTED' } });
        const res = await invoke('/roles/revoke');
        expect(res.statusCode).toBe(403);
    });

    it('handles MEMBER_NOT_FOUND from RPC', async () => {
        f.rpc.mockResolvedValue({ error: { message: 'MEMBER_NOT_FOUND' } });
        const res = await invoke('/roles/revoke');
        expect(res.statusCode).toBe(403);
    });

    it('rejects missing memberId', async () => {
        const res = await invoke('/roles/revoke', 'post', { memberId: undefined, messId: locationA });
        expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });

    it('rejects extra fields', async () => {
        const res = await invoke('/roles/revoke', 'post', { memberId: staffMember, messId: locationA, extra: true });
        expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });
});

describe('POST /transfer-ownership — ownership transfer', () => {
    it('calls transfer_business_ownership RPC with correct parameters', async () => {
        f.rpc.mockResolvedValue({
            data: { transferred: true, previousOwner: actor, newOwner: staffMember, organizationId: org },
        });
        const res = await invoke('/transfer-ownership');
        expect(res.statusCode).toBe(200);
        expect(f.rpc).toHaveBeenCalledWith('transfer_business_ownership', {
            p_org: org, p_actor: actor, p_new_owner: staffMember,
        });
        expect(res.body.transferred).toBe(true);
    });

    it('denies non-owner', async () => {
        f.owner = 'someone-else';
        const res = await invoke('/transfer-ownership');
        expect(res.statusCode).toBe(403);
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('denies password-only MFA', async () => {
        f.getClaims.mockResolvedValue({ data: { claims: { ...claims(), aal: 'aal1' } } });
        const res = await invoke('/transfer-ownership');
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('RECENT_MFA_REQUIRED');
    });

    it('denies platform-admin ownership substitution', async () => {
        f.owner = 'someone-else';
        const res = await invoke('/transfer-ownership', 'post', {}, { is_platform_admin: true });
        expect(res.statusCode).toBe(403);
    });

    it('handles TRANSFER_TO_SELF from RPC', async () => {
        f.rpc.mockResolvedValue({ error: { message: 'TRANSFER_TO_SELF' } });
        const res = await invoke('/transfer-ownership');
        // Should map to a friendly error via the conflict handler
        expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });

    it('handles TRANSFER_REQUIRES_ACTIVE_ROLE from RPC', async () => {
        f.rpc.mockResolvedValue({ error: { message: 'TRANSFER_REQUIRES_ACTIVE_ROLE' } });
        const res = await invoke('/transfer-ownership');
        expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });

    it('handles MEMBER_NOT_FOUND from RPC', async () => {
        f.rpc.mockResolvedValue({ error: { message: 'MEMBER_NOT_FOUND' } });
        const res = await invoke('/transfer-ownership');
        expect(res.statusCode).toBe(403);
    });

    it('rejects invalid UUID', async () => {
        const res = await invoke('/transfer-ownership', 'post', { newOwnerId: 'not-a-uuid' });
        expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });

    it('rejects extra fields', async () => {
        const res = await invoke('/transfer-ownership', 'post', { newOwnerId: staffMember, extra: true });
        expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });
});

describe('sole-owner protection across team routes', () => {
    it('existing routes still deny owner role changes', async () => {
        f.rpc.mockResolvedValue({ error: { message: 'OWNER_ROLE_PROTECTED' } });
        const route = team.stack.find(l => l.route?.path === '/roles' && l.route.methods.post);
        expect(route).toBeTruthy();
        const req = {
            headers: { authorization: 'Bearer synthetic-session' },
            user: { id: actor, org_id: org },
            identity: { id: actor, factors: [{ status: 'verified' }] },
            body: { memberId: actor, messId: locationA, roleId: locationA },
            params: {},
            method: 'POST',
        };
        const res = {
            statusCode: 200,
            status(v) { this.statusCode = v; return this; },
            set: vi.fn(),
            json(v) { this.body = v; return this; },
        };
        f.getClaims.mockResolvedValue({ data: { claims: claims() } });
        const stack = [...team.stack.filter(l => !l.route), ...route.route.stack];
        for (const layer of stack) {
            let proceed = false;
            await layer.handle(req, res, () => { proceed = true; });
            if (!proceed) break;
        }
        expect(res.statusCode).toBe(403);
    });
});
