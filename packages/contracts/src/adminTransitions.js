/** Actor-bound approval transitions, never payment evidence. Codex, 2026-10-08. */
import { z } from 'zod';
export const businessAccessStatus = z.enum(['pending', 'pending_approval', 'active', 'suspended', 'rejected']);
/** Rejection reviews applications, never cancels an operating customer's obligations. */
export function businessAccessActions(status) {
    if (status === 'pending' || status === 'pending_approval') return ['approve', 'reject', 'suspend'];
    if (status === 'active') return ['suspend'];
    if (status === 'suspended' || status === 'rejected') return ['restore'];
    return [];
}
export function businessAccessTarget(action) {
    return action === 'reject' ? 'rejected' : action === 'suspend' ? 'suspended' : 'active';
}
export const adminTransitionSchema = z.object({
    key: z.string().uuid(), expectedStatus: businessAccessStatus,
    reason: z.string().trim().min(10).max(500),
}).strict();
export const adminTransitionResultSchema = z.object({
    organizationId: z.string().uuid(), actorId: z.string().uuid(), key: z.string().uuid(),
    action: z.enum(['approve', 'restore', 'suspend', 'reject']), previousStatus: businessAccessStatus,
    status: businessAccessStatus, occurredAt: z.string().datetime({ offset: true }), replayed: z.boolean(),
}).strict();

export const adminDirectoryQuerySchema = z.object({
    search: z.string().trim().max(100).default(''), status: z.enum(['all', ...businessAccessStatus.options]).default('all'),
    page: z.coerce.number().int().min(1).max(1000000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const adminDirectoryResultSchema = z.object({
    page: z.number().int().min(1), limit: z.number().int().min(1).max(100), total: count,
    counts: z.object({ all: count, pending: count, pending_approval: count, active: count, suspended: count, rejected: count }).strict(),
    clients: z.array(z.object({
        id: z.string().uuid(), name: z.string(), type: z.string().nullable(), approval_status: z.string(),
        business_tag: z.string().nullable(), created_at: z.string().datetime({ offset: true }),
        is_test: z.boolean().default(false),
        owner: z.object({ name: z.string(), email: z.string().nullable(), phone: z.string().nullable() }).nullable(),
        products: z.array(z.object({ product_id: z.string(), plan_id: z.string().nullable(), status: z.string(),
            current_period_end: z.string().datetime({ offset: true }).nullable(), cancel_at_period_end: z.boolean().nullable() })),
    }).strict()),
}).strict();

export const adminPlatformReportingSchema = z.object({
    time: z.string().datetime({ offset: true }),
    tenants: z.object({
        total: z.number().int().min(0),
        approvedActive: z.number().int().min(0),
        pendingReview: z.number().int().min(0),
        suspended: z.number().int().min(0),
        rejected: z.number().int().min(0),
        testOrDemo: z.number().int().min(0),
    }).strict(),
    activation: z.object({
        numerator: z.number().int().min(0),
        denominator: z.number().int().min(0),
        ratePercentage: z.number().min(0).max(100),
        description: z.string(),
    }).strict(),
    paidConversion: z.object({
        numerator: z.number().int().min(0),
        denominator: z.number().int().min(0),
        ratePercentage: z.number().min(0).max(100),
        description: z.string(),
    }).strict(),
    mrr: z.object({
        paidMrrPaise: z.number().int().min(0),
        paidMrrRupees: z.number().min(0),
        activePaidSubscriptionsCount: z.number().int().min(0),
        courtesyGrantsCount: z.number().int().min(0),
        excludedTestOrDemoCount: z.number().int().min(0),
        description: z.string(),
    }).strict(),
    overdueCollections: z.object({
        count: z.number().int().min(0),
        overduePaise: z.number().int().min(0),
        description: z.string(),
    }).strict(),
    cancellations: z.object({
        activeCancellationsCount: z.number().int().min(0),
        description: z.string(),
    }).strict(),
    supportEffort: z.object({
        activeGrantsCount: z.number().int().min(0),
        totalDurationHours: z.number().min(0),
        description: z.string(),
    }).strict(),
}).strict();

export const courtesyGrantInputSchema = z.object({
    key: z.string().uuid(),
    productId: z.enum(['mess', 'restaurant', 'room_service']),
    planId: z.enum(['starter', 'pro']).default('starter'),
    purpose: z.string().trim().min(10).max(500),
    durationDays: z.number().int().min(1).max(30).default(14),
}).strict();

