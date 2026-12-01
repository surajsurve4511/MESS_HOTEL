/** Shared restaurant policy/capability declaration types. Codex, 2026-10-08. */
import { z } from 'zod';
export const ORDER_MANAGE_POLICY: 'orders:manage';
export const ORDER_KITCHEN_POLICY: 'orders:TransitionKitchen';
export const ORDER_BILLING_POLICY: 'orders:TransitionBilling';
export const ORDER_VOID_POLICY: 'orders:TransitionVoid';
export function orderStatusPolicy(status: unknown): string | null;
export function hasOrderPermission(permissions: unknown, policy: string | null): boolean;
export const orderTransitionInput: z.ZodType<{ status: string; reason?: string | null }>;
export interface RestaurantCapabilities { locationId: string; canCreateOrder: boolean }
export const restaurantCapabilitiesSchema: z.ZodType<RestaurantCapabilities>;
export const restaurantLocationQuery: z.ZodType<{ messId: string }>;
/** Verified original staff acceptance; request identity is stable across retries. */
export interface StaffOrderReceipt {
    requestId: string;
    deduplicated: boolean;
    order: { id: string; orderNumber: string };
    kotNumber: number;
    message?: string;
}
export type StaffOrderCancellation = { requestId: string; canceled: true } |
    { requestId: string; canceled: false; receipt: StaffOrderReceipt };
export const restaurantStaffOrderResultSchema: z.ZodType<StaffOrderReceipt>;
export const restaurantStaffOrderCancellationSchema: z.ZodType<StaffOrderCancellation>;

export const ACTIVE_ORDER_STATUSES: readonly string[];
export const ADD_ITEMS_STATUSES: readonly string[];
export const KITCHEN_ORDER_STATUSES: readonly string[];
export const KOT_TRANSITIONS: Readonly<Record<string, readonly string[]>>;
export const restaurantPaymentInput: z.ZodType<{method:'cash'|'card'|'upi';tipAmount:number;expectedTotal:number;splits:{method:'cash'|'card'|'upi';amount:number}[]}>;
