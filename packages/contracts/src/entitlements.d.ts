import { z } from 'zod';

export declare const productIdSchema: z.ZodEnum<['mess', 'restaurant', 'room_service']>;

export declare const entitlementStateSchema: z.ZodEnum<[
  'suspended',
  'rejected',
  'pending_approval',
  'unactivated',
  'trial_active',
  'trial_expired',
  'active',
  'renewal_failed',
  'period_expired',
  'cancelled_pending_end',
  'cancelled_effective',
  'completed',
  'paused'
]>;

export type EntitlementState = z.infer<typeof entitlementStateSchema>;

export declare const productEntitlementSchema: z.ZodObject<{
  productId: typeof productIdSchema;
  planId: z.ZodNullable<z.ZodEnum<['starter', 'pro']>>;
  state: typeof entitlementStateSchema;
  isActive: z.ZodBoolean;
  isExpired: z.ZodBoolean;
  canReadHistory: z.ZodBoolean;
  canCloseoutObligations: z.ZodBoolean;
  canCreateCommitments: z.ZodBoolean;
  currentPeriodEnd: z.ZodNullable<z.ZodString>;
  trialStartedAt: z.ZodNullable<z.ZodString>;
  cancelAtPeriodEnd: z.ZodBoolean;
  graceDeadline: z.ZodNullable<z.ZodString>;
  nextAction: z.ZodString;
  denialCode: z.ZodNullable<z.ZodString>;
  denialReason: z.ZodNullable<z.ZodString>;
}>;

export type ProductEntitlement = z.infer<typeof productEntitlementSchema>;

export interface EvaluateProductEntitlementParams {
  productId: 'mess' | 'restaurant' | 'room_service';
  orgApprovalStatus?: 'pending' | 'pending_approval' | 'active' | 'suspended' | 'rejected' | string | null;
  subscription?: {
    id?: string;
    org_id?: string;
    product_id?: string;
    plan_id?: 'starter' | 'pro' | string;
    status?: string;
    trial_started_at?: string | null;
    current_period_end?: string | null;
    provider_subscription_id?: string | null;
    cancel_at_period_end?: boolean;
    last_event_at?: string | null;
  } | null;
  now?: number;
}

export declare function evaluateProductEntitlement(
  params: EvaluateProductEntitlementParams
): ProductEntitlement;
