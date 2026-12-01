/**
 * Entitlement, trial lifecycle, and capability evaluation contracts.
 * Authoritative server derivation: no browser dates, prices, or payment fiction.
 * Codex, 2026-11-24.
 */
import { z } from 'zod';

export const productIdSchema = z.enum(['mess', 'restaurant', 'room_service']);

export const entitlementStateSchema = z.enum([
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
  'paused',
]);

export const productEntitlementSchema = z.object({
  productId: productIdSchema,
  planId: z.enum(['starter', 'pro']).nullable(),
  state: entitlementStateSchema,
  isActive: z.boolean(),
  isExpired: z.boolean(),
  canReadHistory: z.boolean(),
  canCloseoutObligations: z.boolean(),
  canCreateCommitments: z.boolean(),
  currentPeriodEnd: z.string().nullable(),
  trialStartedAt: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  graceDeadline: z.string().nullable(),
  nextAction: z.string(),
  denialCode: z.string().nullable(),
  denialReason: z.string().nullable(),
});

/**
 * Pure evaluation of product capabilities from authoritative business approval status,
 * subscription record, and server timestamp.
 *
 * @param {object} params
 * @param {string} params.productId
 * @param {string | null | undefined} params.orgApprovalStatus - 'pending'|'pending_approval'|'active'|'suspended'|'rejected'
 * @param {object | null | undefined} params.subscription - Stored product_subscriptions record
 * @param {number} [params.now=Date.now()] - Authoritative server timestamp (ms)
 * @returns {z.infer<typeof productEntitlementSchema>}
 */
export function evaluateProductEntitlement({
  productId,
  orgApprovalStatus = 'pending',
  subscription = null,
  now = Date.now(),
}) {
  // 1. Business Approval and Security Status (strictly separated from product subscriptions)
  if (orgApprovalStatus === 'suspended') {
    return {
      productId,
      planId: subscription?.plan_id ?? null,
      state: 'suspended',
      isActive: false,
      isExpired: true,
      canReadHistory: false,
      canCloseoutObligations: false,
      canCreateCommitments: false,
      currentPeriodEnd: subscription?.current_period_end ?? null,
      trialStartedAt: subscription?.trial_started_at ?? null,
      cancelAtPeriodEnd: Boolean(subscription?.cancel_at_period_end),
      graceDeadline: null,
      nextAction: 'Contact platform administrator to review account security suspension.',
      denialCode: 'BUSINESS_SUSPENDED',
      denialReason: 'Business access suspended. Operational access is denied.',
    };
  }

  if (orgApprovalStatus === 'rejected') {
    return {
      productId,
      planId: subscription?.plan_id ?? null,
      state: 'rejected',
      isActive: false,
      isExpired: true,
      canReadHistory: false,
      canCloseoutObligations: false,
      canCreateCommitments: false,
      currentPeriodEnd: subscription?.current_period_end ?? null,
      trialStartedAt: subscription?.trial_started_at ?? null,
      cancelAtPeriodEnd: Boolean(subscription?.cancel_at_period_end),
      graceDeadline: null,
      nextAction: 'Contact platform administrator regarding business application review.',
      denialCode: 'BUSINESS_REJECTED',
      denialReason: 'Business application not approved.',
    };
  }

  if (orgApprovalStatus !== 'active') {
    return {
      productId,
      planId: subscription?.plan_id ?? null,
      state: 'pending_approval',
      isActive: false,
      isExpired: false,
      canReadHistory: false,
      canCloseoutObligations: false,
      canCreateCommitments: false,
      currentPeriodEnd: subscription?.current_period_end ?? null,
      trialStartedAt: subscription?.trial_started_at ?? null,
      cancelAtPeriodEnd: Boolean(subscription?.cancel_at_period_end),
      graceDeadline: null,
      nextAction: 'Awaiting platform review before operational access is available.',
      denialCode: 'BUSINESS_PENDING_APPROVAL',
      denialReason: 'Business approval required.',
    };
  }

  // 2. Product Subscription Existence
  if (!subscription) {
    return {
      productId,
      planId: null,
      state: 'unactivated',
      isActive: false,
      isExpired: false,
      canReadHistory: false,
      canCloseoutObligations: false,
      canCreateCommitments: false,
      currentPeriodEnd: null,
      trialStartedAt: null,
      cancelAtPeriodEnd: false,
      graceDeadline: null,
      nextAction: 'Activate a 14-day trial or subscribe to a plan in /platform.',
      denialCode: 'PRODUCT_NOT_ACTIVATED',
      denialReason: 'Product is not activated.',
    };
  }

  const periodEndMs = subscription.current_period_end ? Date.parse(subscription.current_period_end) : NaN;
  const isPeriodDefined = Number.isFinite(periodEndMs);
  const isExpired = !isPeriodDefined || periodEndMs <= now;
  const planId = subscription.plan_id === 'pro' ? 'pro' : 'starter';
  const cancelAtPeriodEnd = Boolean(subscription.cancel_at_period_end);

  // 3. Status Evaluation
  // A. Trial Status
  if (subscription.status === 'trial') {
    if (!isExpired) {
      return {
        productId,
        planId,
        state: 'trial_active',
        isActive: true,
        isExpired: false,
        canReadHistory: true,
        canCloseoutObligations: true,
        canCreateCommitments: true,
        currentPeriodEnd: subscription.current_period_end,
        trialStartedAt: subscription.trial_started_at,
        cancelAtPeriodEnd,
        graceDeadline: null,
        nextAction: 'Operational (Trial).',
        denialCode: null,
        denialReason: null,
      };
    }
    return {
      productId,
      planId,
      state: 'trial_expired',
      isActive: false,
      isExpired: true,
      canReadHistory: true,
      canCloseoutObligations: true,
      canCreateCommitments: false,
      currentPeriodEnd: subscription.current_period_end,
      trialStartedAt: subscription.trial_started_at,
      cancelAtPeriodEnd,
      graceDeadline: null, // DEC-04: zero grace for trials
      nextAction: 'Your 14-day trial has ended. Subscribe to a plan to continue creating new commitments.',
      denialCode: 'TRIAL_EXPIRED',
      denialReason: '14-day product trial has expired.',
    };
  }

  // B. Active Paid Status
  if (subscription.status === 'active') {
    if (!isExpired) {
      return {
        productId,
        planId,
        state: cancelAtPeriodEnd ? 'cancelled_pending_end' : 'active',
        isActive: true,
        isExpired: false,
        canReadHistory: true,
        canCloseoutObligations: true,
        canCreateCommitments: true,
        currentPeriodEnd: subscription.current_period_end,
        trialStartedAt: subscription.trial_started_at,
        cancelAtPeriodEnd,
        graceDeadline: null,
        nextAction: cancelAtPeriodEnd
          ? 'Access active until billing period ends. Renewal cancelled.'
          : 'Operational.',
        denialCode: null,
        denialReason: null,
      };
    }
    // Period has expired
    return {
      productId,
      planId,
      state: cancelAtPeriodEnd ? 'cancelled_effective' : 'period_expired',
      isActive: false,
      isExpired: true,
      canReadHistory: true,
      canCloseoutObligations: true,
      canCreateCommitments: false,
      currentPeriodEnd: subscription.current_period_end,
      trialStartedAt: subscription.trial_started_at,
      cancelAtPeriodEnd,
      graceDeadline: null, // DEC-04: proposed 72-hour grace remains unapproved
      nextAction: cancelAtPeriodEnd
        ? 'Subscription renewal cancelled and access period has ended. Renew to continue.'
        : 'Subscription period has expired. Settle existing obligations or renew your subscription to create new commitments.',
      denialCode: 'PRODUCT_EXPIRED',
      denialReason: 'Subscription period has expired.',
    };
  }

  // C. Renewal Failed / Halted
  if (subscription.status === 'halted') {
    return {
      productId,
      planId,
      state: 'renewal_failed',
      isActive: false,
      isExpired: true,
      canReadHistory: true,
      canCloseoutObligations: true,
      canCreateCommitments: false,
      currentPeriodEnd: subscription.current_period_end,
      trialStartedAt: subscription.trial_started_at,
      cancelAtPeriodEnd,
      graceDeadline: null,
      nextAction: 'Renewal payment failed. Update your payment method in billing to reactivate.',
      denialCode: 'RENEWAL_FAILED',
      denialReason: 'Subscription renewal payment failed.',
    };
  }

  // D. Cancelled (already effective) or Completed or Other
  return {
    productId,
    planId,
    state: subscription.status === 'cancelled' ? 'cancelled_effective' : subscription.status,
    isActive: false,
    isExpired: true,
    canReadHistory: true,
    canCloseoutObligations: true,
    canCreateCommitments: false,
    currentPeriodEnd: subscription.current_period_end,
    trialStartedAt: subscription.trial_started_at,
    cancelAtPeriodEnd,
    graceDeadline: null,
    nextAction: `Subscription is ${subscription.status}. Reactivate in /platform.`,
    denialCode: 'PRODUCT_INACTIVE',
    denialReason: `Subscription is ${subscription.status}.`,
  };
}
