import type { z } from 'zod';
export type BusinessAccessStatus = 'pending' | 'pending_approval' | 'active' | 'suspended' | 'rejected';
export type BusinessAccessAction = 'approve' | 'restore' | 'suspend' | 'reject';
export function businessAccessActions(status: string): BusinessAccessAction[];
export function businessAccessTarget(action: BusinessAccessAction): BusinessAccessStatus;
export interface AdminTransition { key: string; expectedStatus: BusinessAccessStatus; reason: string }
export interface AdminTransitionResult {
    organizationId: string; actorId: string; key: string; action: BusinessAccessAction;
    previousStatus: BusinessAccessStatus; status: BusinessAccessStatus; occurredAt: string; replayed: boolean;
}
export const businessAccessStatus: z.ZodType<BusinessAccessStatus>;
export const adminTransitionSchema: z.ZodType<AdminTransition>;
export const adminTransitionResultSchema: z.ZodType<AdminTransitionResult>;
export interface AdminDirectoryQuery { search: string; status: 'all' | BusinessAccessStatus; page: number; limit: number }
export const adminDirectoryQuerySchema: z.ZodType<AdminDirectoryQuery>;
export interface AdminDirectoryResult {
    page: number; limit: number; total: number;
    counts: { all: number; pending: number; pending_approval: number; active: number; suspended: number; rejected: number };
    clients: { id: string; name: string; type: string | null; approval_status: string; business_tag: string | null;
        created_at: string; is_test: boolean; owner: { name: string; email: string | null; phone: string | null } | null;
        products: { product_id: string; plan_id: string | null; status: string; current_period_end: string | null; cancel_at_period_end: boolean | null }[] }[];
}
export const adminDirectoryResultSchema: z.ZodType<AdminDirectoryResult>;

export interface AdminPlatformReporting {
    time: string;
    tenants: {
        total: number;
        approvedActive: number;
        pendingReview: number;
        suspended: number;
        rejected: number;
        testOrDemo: number;
    };
    activation: {
        numerator: number;
        denominator: number;
        ratePercentage: number;
        description: string;
    };
    paidConversion: {
        numerator: number;
        denominator: number;
        ratePercentage: number;
        description: string;
    };
    mrr: {
        paidMrrPaise: number;
        paidMrrRupees: number;
        activePaidSubscriptionsCount: number;
        courtesyGrantsCount: number;
        excludedTestOrDemoCount: number;
        description: string;
    };
    overdueCollections: {
        count: number;
        overduePaise: number;
        description: string;
    };
    cancellations: {
        activeCancellationsCount: number;
        description: string;
    };
    supportEffort: {
        activeGrantsCount: number;
        totalDurationHours: number;
        description: string;
    };
}
export const adminPlatformReportingSchema: z.ZodType<AdminPlatformReporting>;

export interface CourtesyGrantInput {
    key: string;
    productId: 'mess' | 'restaurant' | 'room_service';
    planId?: 'starter' | 'pro';
    purpose: string;
    durationDays?: number;
}
export const courtesyGrantInputSchema: z.ZodType<CourtesyGrantInput>;

