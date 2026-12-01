/** Bounded support access, privileged MFA and audit tests. Antigravity, 2026-11-23.
 * IMP-03 / ADM-04 / ADM-05 / ACC-29: Support access must be ticket-backed,
 * tenant-scoped, time-limited, and default-deny for exports and financial mutations.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
    rpc: vi.fn(),
    fromData: [],
    fromError: null,
}));

vi.mock('../platform/data/supabase.js', () => ({ default: {
    rpc: f.rpc,
    from(table) {
        const q = {
            select: () => q,
            eq: () => q,
            order: () => q,
            limit: () => Promise.resolve({ data: f.fromData, error: f.fromError }),
            then: resolve => Promise.resolve({ data: f.fromData, error: f.fromError }).then(resolve),
        };
        return q;
    },
} }));

vi.mock('../platform/observability/logger.js', () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
    getMetrics: vi.fn(() => ({ uptime: { ms: 1000 }, memory: { rss: '50MB' } })),
}));

import adminRouter from '../platform/admin/admin.routes.js';
import { requireSupportScope, verifySupportAccess, SUPPORT_ERRORS } from '../platform/security/supportAccess.js';

const operatorId = '10000000-0000-4000-8000-000000000001';
const orgId = '10000000-0000-4000-8000-000000000002';
const grantId = '10000000-0000-4000-8000-000000000003';

function response() {
    return {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        set: vi.fn(),
    };
}

async function invokeAdmin(path, method = 'post', body = {}, params = { id: grantId }) {
    const route = adminRouter.stack.find(
        l => l.route?.path === path && l.route.methods[method.toLowerCase()]
    )?.route;
    if (!route) throw new Error(`Route not found for ${method} ${path}`);
    const res = response();
    const req = {
        params,
        body,
        query: {},
        user: { id: operatorId, is_super_admin: true },
        headers: {},
        originalUrl: `/admin${path}`,
    };
    for (const layer of route.stack) {
        let proceed = false;
        await layer.handle(req, res, () => { proceed = true; });
        if (!proceed) break;
    }
    return res;
}

beforeEach(() => {
    vi.clearAllMocks();
    f.rpc.mockResolvedValue({ data: { ok: true }, error: null });
    f.fromData = [];
    f.fromError = null;
});

describe('Admin Support Grants API (IMP-03 / ADM-05)', () => {
    it('creates a bounded support grant with required ticket and purpose', async () => {
        const payload = {
            organizationId: orgId,
            ticketRef: 'SUP-12345',
            purpose: 'Troubleshooting order sync issue reported by customer',
            allowedActions: ['read:orders', 'read:diagnostics'],
            durationMinutes: 60,
            canExport: false,
            canMutateFinancial: false,
        };
        f.rpc.mockResolvedValue({
            data: { grantId, orgId, ticketRef: 'SUP-12345', expiresAt: '2026-11-23T23:30:00Z' },
            error: null,
        });

        const res = await invokeAdmin('/support-grants', 'post', payload);
        expect(res.statusCode).toBe(201);
        expect(f.rpc).toHaveBeenCalledWith('create_support_grant', {
            p_actor: operatorId,
            p_org: orgId,
            p_ticket: 'SUP-12345',
            p_purpose: 'Troubleshooting order sync issue reported by customer',
            p_actions: ['read:orders', 'read:diagnostics'],
            p_duration_minutes: 60,
            p_can_export: false,
            p_can_mutate_financial: false,
        });
    });

    it('rejects support grant creation with short ticket or purpose', async () => {
        const res1 = await invokeAdmin('/support-grants', 'post', {
            organizationId: orgId,
            ticketRef: 'NO', // too short (< 3)
            purpose: 'Valid purpose for support',
            allowedActions: ['read:orders'],
        });
        expect(res1.statusCode).toBe(400);

        const res2 = await invokeAdmin('/support-grants', 'post', {
            organizationId: orgId,
            ticketRef: 'SUP-12345',
            purpose: 'Short', // too short (< 10)
            allowedActions: ['read:orders'],
        });
        expect(res2.statusCode).toBe(400);
    });

    it('rejects duration outside 5-240 minutes', async () => {
        const res = await invokeAdmin('/support-grants', 'post', {
            organizationId: orgId,
            ticketRef: 'SUP-12345',
            purpose: 'Valid purpose for support',
            allowedActions: ['read:orders'],
            durationMinutes: 300, // exceeds 240
        });
        expect(res.statusCode).toBe(400);
    });

    it('maps PLATFORM_ADMIN_REQUIRED error to 403', async () => {
        f.rpc.mockResolvedValue({ data: null, error: { message: 'PLATFORM_ADMIN_REQUIRED' } });
        const res = await invokeAdmin('/support-grants', 'post', {
            organizationId: orgId,
            ticketRef: 'SUP-12345',
            purpose: 'Valid purpose for support',
            allowedActions: ['read:orders'],
        });
        expect(res.statusCode).toBe(403);
    });

    it('maps ORGANIZATION_NOT_FOUND error to 404', async () => {
        f.rpc.mockResolvedValue({ data: null, error: { message: 'ORGANIZATION_NOT_FOUND' } });
        const res = await invokeAdmin('/support-grants', 'post', {
            organizationId: orgId,
            ticketRef: 'SUP-12345',
            purpose: 'Valid purpose for support',
            allowedActions: ['read:orders'],
        });
        expect(res.statusCode).toBe(404);
    });

    it('lists support grants with audit metadata', async () => {
        f.fromData = [{ id: grantId, ticket_ref: 'SUP-12345', purpose: 'Diagnostics' }];
        const res = await invokeAdmin('/support-grants', 'get');
        expect(res.statusCode).toBe(200);
        expect(res.body.grants).toHaveLength(1);
    });

    it('revokes a support grant early', async () => {
        f.rpc.mockResolvedValue({ data: { revoked: true, grantId }, error: null });
        const res = await invokeAdmin('/support-grants/:id/revoke', 'post', {}, { id: grantId });
        expect(res.statusCode).toBe(200);
        expect(f.rpc).toHaveBeenCalledWith('revoke_support_grant', {
            p_actor: operatorId,
            p_grant: grantId,
        });
    });

    it('retrieves append-only audit trail for a support grant', async () => {
        f.fromData = [{ id: 'audit-1', grant_id: grantId, action: 'read:orders', outcome: 'granted' }];
        const res = await invokeAdmin('/support-grants/:id/audit', 'get', {}, { id: grantId });
        expect(res.statusCode).toBe(200);
        expect(res.body.audit).toHaveLength(1);
    });
});

describe('Support Access Middleware & Default Denials (IMP-03 / SEC-05)', () => {
    it('passes through when no support grant header is provided', async () => {
        const middleware = requireSupportScope({ action: 'read:orders' });
        const req = { headers: {}, user: { id: 'regular-user', org_id: orgId } };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).toHaveBeenCalledOnce();
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('validates support grant when x-support-grant-id is provided', async () => {
        const middleware = requireSupportScope({ action: 'read:orders' });
        f.rpc.mockResolvedValue({
            data: { authorized: true, grantId, orgId, actorId: operatorId },
            error: null,
        });

        const req = {
            headers: { 'x-support-grant-id': grantId },
            user: { id: operatorId, org_id: orgId },
            originalUrl: '/api/orders',
            method: 'GET',
        };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).toHaveBeenCalledOnce();
        expect(req.supportGrant.authorized).toBe(true);
        expect(f.rpc).toHaveBeenCalledWith('verify_support_access', {
            p_grant: grantId,
            p_actor: operatorId,
            p_target_org: orgId,
            p_action: 'read:orders',
            p_path: '/api/orders',
            p_is_export: false,
            p_is_financial: false,
        });
    });

    it('denies expired support grant immediately', async () => {
        const middleware = requireSupportScope({ action: 'read:orders' });
        f.rpc.mockResolvedValue({ data: null, error: { message: 'SUPPORT_GRANT_EXPIRED' } });

        const req = {
            headers: { 'x-support-grant-id': grantId },
            user: { id: operatorId, org_id: orgId },
            originalUrl: '/api/orders',
        };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('SUPPORT_GRANT_EXPIRED');
    });

    it('denies revoked support grant immediately', async () => {
        const middleware = requireSupportScope({ action: 'read:orders' });
        f.rpc.mockResolvedValue({ data: null, error: { message: 'SUPPORT_GRANT_REVOKED' } });

        const req = {
            headers: { 'x-support-grant-id': grantId },
            user: { id: operatorId, org_id: orgId },
            originalUrl: '/api/orders',
        };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('SUPPORT_GRANT_REVOKED');
    });

    it('denies tenant switching attempts', async () => {
        const middleware = requireSupportScope({ action: 'read:orders' });
        f.rpc.mockResolvedValue({ data: null, error: { message: 'SUPPORT_TENANT_MISMATCH' } });

        const req = {
            headers: { 'x-support-grant-id': grantId },
            user: { id: operatorId, org_id: 'foreign-org' },
            originalUrl: '/api/orders',
        };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('SUPPORT_TENANT_MISMATCH');
    });

    it('enforces default-deny on data exports under support access', async () => {
        const middleware = requireSupportScope({ action: 'export:members', isExport: true });
        f.rpc.mockResolvedValue({ data: null, error: { message: 'SUPPORT_EXPORT_DENIED' } });

        const req = {
            headers: { 'x-support-grant-id': grantId },
            user: { id: operatorId, org_id: orgId },
            originalUrl: '/api/members/export',
        };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('SUPPORT_EXPORT_DENIED');
    });

    it('enforces default-deny on financial mutations under support access', async () => {
        const middleware = requireSupportScope({ action: 'mutate:refund', isFinancial: true });
        f.rpc.mockResolvedValue({ data: null, error: { message: 'SUPPORT_FINANCIAL_DENIED' } });

        const req = {
            headers: { 'x-support-grant-id': grantId },
            user: { id: operatorId, org_id: orgId },
            originalUrl: '/api/mess/refunds',
            method: 'POST',
        };
        const res = response();
        const next = vi.fn();

        await middleware(req, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
        expect(res.body.code).toBe('SUPPORT_FINANCIAL_DENIED');
    });
});
