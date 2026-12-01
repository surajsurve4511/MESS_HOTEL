/** Existing restaurant action policies and bounded transition input. Codex, 2026-10-08. */
import { z } from 'zod';

export const ORDER_MANAGE_POLICY = 'orders:manage';
export const ORDER_KITCHEN_POLICY = 'orders:TransitionKitchen';
export const ORDER_BILLING_POLICY = 'orders:TransitionBilling';
export const ORDER_VOID_POLICY = 'orders:TransitionVoid';
const policies = Object.freeze({
    pending: ORDER_MANAGE_POLICY, confirmed: ORDER_MANAGE_POLICY, completed: ORDER_MANAGE_POLICY,
    preparing: ORDER_KITCHEN_POLICY, partially_ready: ORDER_KITCHEN_POLICY, ready: ORDER_KITCHEN_POLICY,
    served: 'orders:TransitionFloor', bill_requested: 'orders:TransitionFloor',
    billed: ORDER_BILLING_POLICY, paid: ORDER_BILLING_POLICY,
    cancelled: ORDER_VOID_POLICY, rejected: ORDER_VOID_POLICY, voided: ORDER_VOID_POLICY,
});

/** Return the existing target-status policy, or null for unknown/untrusted statuses. */
export function orderStatusPolicy(status) {
    return typeof status === 'string' && Object.hasOwn(policies, status) ? policies[status] : null;
}
/** Check explicit true permissions only; inherited properties and missing policies never authorize. */
export function hasOrderPermission(permissions, policy) {
    return !!policy && !!permissions && typeof permissions === 'object' && !Array.isArray(permissions) &&
        [policy, 'orders:*', '*', 'all'].some(key => Object.hasOwn(permissions, key) && permissions[key] === true);
}
export const orderTransitionInput = z.object({
    status: z.enum(Object.keys(policies)), reason: z.string().trim().max(500).nullable().optional(),
});
export const restaurantCapabilitiesSchema = z.object({ locationId: z.uuid(), canCreateOrder: z.boolean() }).strict();
export const restaurantLocationQuery = z.object({ messId: z.uuid() }).strict();

/** A staff acceptance receipt is bound to the persisted request identity, including replays. */
export const restaurantStaffOrderResultSchema = z.object({
    requestId: z.uuid(),
    deduplicated: z.boolean(),
    order: z.object({ id: z.uuid(), orderNumber: z.string().min(1).max(100) }),
    kotNumber: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    message: z.string().optional(),
});
/** Cancel only an unaccepted request; a raced acceptance returns its original receipt. */
export const restaurantStaffOrderCancellationSchema = z.discriminatedUnion('canceled', [
    z.object({ requestId: z.uuid(), canceled: z.literal(true) }),
    z.object({ requestId: z.uuid(), canceled: z.literal(false), receipt: restaurantStaffOrderResultSchema }),
]).refine(value => value.canceled || (value.receipt.requestId === value.requestId && value.receipt.deduplicated),
    'Cancellation result must identify the original accepted request');

/** Active is a view over lifecycle states, never a persisted order status. */
export const ACTIVE_ORDER_STATUSES = Object.freeze(['active','pending','confirmed','preparing','partially_ready','ready','served','bill_requested','billed']);
export const ADD_ITEMS_STATUSES = Object.freeze(['confirmed','preparing','partially_ready','ready','served']);
export const KITCHEN_ORDER_STATUSES = Object.freeze(['confirmed','preparing','partially_ready','ready']);
export const KOT_TRANSITIONS = Object.freeze({new:['acknowledged','preparing'],acknowledged:['preparing'],preparing:['ready'],ready:[],served:[],cancelled:[]});
const money = z.number().finite().nonnegative().max(10000000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001);
export const restaurantPaymentInput = z.object({
    method: z.enum(['cash','card','upi']),
    tipAmount: money.default(0),
    expectedTotal: money,
    splits: z.array(z.object({method:z.enum(['cash','card','upi']),amount:money})).max(10).default([]),
}).superRefine((payment, context) => {
    if (!payment.splits.length) return;
    const tender = payment.splits.reduce((sum, split) => sum + Math.round(split.amount * 100), 0);
    const payable = Math.round(payment.expectedTotal * 100) + Math.round(payment.tipAmount * 100);
    if (tender !== payable) context.addIssue({ code: 'custom', path: ['splits'], message: 'Split payments must equal the bill total plus tip' });
    if (payment.splits.length === 1 && payment.splits[0].method !== payment.method) {
        context.addIssue({ code: 'custom', path: ['method'], message: 'Payment method must match the single tender' });
    }
});
