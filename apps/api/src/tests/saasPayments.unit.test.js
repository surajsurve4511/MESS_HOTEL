/**
 * SaaS payment lifecycle, reconciliation, and mode isolation unit tests.
 * Requirements: SUB-03, SUB-04, SUB-06, SUB-10, INT-04.
 * Acceptance: ACC-09, ACC-10, ACC-11, ACC-26.
 * Author: Codex, 2026-11-24.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';

const mockSubscriptions = { fetch: vi.fn() };
const mockPayments = { fetch: vi.fn() };
const mockInvoices = { fetch: vi.fn() };

vi.mock('razorpay', () => {
  return {
    default: vi.fn().mockImplementation(function () {
      return {
        subscriptions: mockSubscriptions,
        payments: mockPayments,
        invoices: mockInvoices
      };
    })
  };
});

vi.mock('../platform/data/supabase.js', () => ({
  default: {
    from: vi.fn(),
    rpc: vi.fn()
  }
}));

import {
  validSignature,
  validProviderPlan,
  validCapturedPayment,
  detectProviderMode,
  validProviderInvoice
} from '../platform/subscriptions/paymentSecurity.js';
import { verifyInboxEvent } from '../platform/subscriptions/billing.routes.js';
import supabaseAdmin from '../platform/data/supabase.js';

describe('SaaS Payment Security & Validation (SUB-03 / SUB-10)', () => {
  it('detectProviderMode strictly distinguishes test and live keys', () => {
    expect(detectProviderMode('rzp_test_abc123456789')).toBe('test');
    expect(detectProviderMode('rzp_live_xyz987654321')).toBe('live');
    expect(detectProviderMode('rzp_sandbox_123')).toBe(null);
    expect(detectProviderMode('invalid_key')).toBe(null);
    expect(detectProviderMode('')).toBe(null);
    expect(detectProviderMode(null)).toBe(null);
    expect(detectProviderMode(undefined)).toBe(null);
  });

  it('validCapturedPayment requires captured status, INR, exact amount, and zero refunds (SUB-03)', () => {
    const valid = {
      status: 'captured',
      currency: 'INR',
      amount: 499900,
      amount_refunded: 0
    };
    expect(validCapturedPayment(valid, 499900)).toBe(true);

    // Authorization success alone does not grant paid access (SUB-03 / ACC-09)
    expect(validCapturedPayment({ ...valid, status: 'authorized' }, 499900)).toBe(false);
    expect(validCapturedPayment({ ...valid, status: 'pending' }, 499900)).toBe(false);
    expect(validCapturedPayment({ ...valid, status: 'failed' }, 499900)).toBe(false);

    // Wrong currency or amount rejected
    expect(validCapturedPayment({ ...valid, currency: 'USD' }, 499900)).toBe(false);
    expect(validCapturedPayment(valid, 999900)).toBe(false);

    // Refunded captures do not grant paid entitlement
    expect(validCapturedPayment({ ...valid, amount_refunded: 1000 }, 499900)).toBe(false);
  });

  it('validProviderPlan requires monthly INR interval 1 matching catalogue tier (SUB-03)', () => {
    const validPlan = {
      period: 'monthly',
      interval: 1,
      item: { currency: 'INR', amount: 499900 }
    };
    expect(validProviderPlan(validPlan, 499900)).toBe(true);
    expect(validProviderPlan({ ...validPlan, period: 'yearly' }, 499900)).toBe(false);
    expect(validProviderPlan({ ...validPlan, interval: 3 }, 499900)).toBe(false);
    expect(validProviderPlan({ ...validPlan, item: { currency: 'USD', amount: 499900 } }, 499900)).toBe(false);
    expect(validProviderPlan(validPlan, 799900)).toBe(false);
  });

  it('validProviderInvoice validates subscription, payment, currency, amount and paid status (SUB-10)', () => {
    const validInv = {
      subscription_id: 'sub_123',
      payment_id: 'pay_456',
      currency: 'INR',
      amount: 499900,
      status: 'paid'
    };
    expect(validProviderInvoice(validInv, 'sub_123', 'pay_456', 499900)).toBe(true);
    expect(validProviderInvoice(validInv, 'sub_other', 'pay_456', 499900)).toBe(false);
    expect(validProviderInvoice(validInv, 'sub_123', 'pay_other', 499900)).toBe(false);
    expect(validProviderInvoice({ ...validInv, status: 'issued' }, 'sub_123', 'pay_456', 499900)).toBe(false);
    expect(validProviderInvoice(validInv, 'sub_123', 'pay_456', 999900)).toBe(false);
  });

  it('validSignature verifies HMAC-SHA256 timing-safely and rejects tamper', () => {
    const secret = 'test-secret-key-12345';
    const payload = 'pay_123|sub_456';
    const validSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    expect(validSignature(payload, validSig, secret)).toBe(true);
    expect(validSignature(payload, 'a'.repeat(64), secret)).toBe(false);
    expect(validSignature('tampered|payload', validSig, secret)).toBe(false);
    expect(validSignature(payload, validSig, 'wrong-secret')).toBe(false);
    expect(validSignature(payload, 'short-sig', secret)).toBe(false);
    expect(validSignature(payload, null, secret)).toBe(false);
  });
});

describe('SaaS Webhook Processing & Mode Isolation (SUB-04 / SUB-10 / ACC-09 / ACC-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_unit123';
    process.env.RAZORPAY_KEY_SECRET = 'secret_test_456';
    process.env.RAZORPAY_PLAN_MESS_STARTER = 'plan_test_mess_starter';
  });

  it('rejects unmapped webhook events cleanly', async () => {
    const result = await verifyInboxEvent({ event: 'unrelated.event' });
    expect(result).toBe(null);
  });

  it('rejects webhooks with missing subscription ID or non-integer created_at', async () => {
    await expect(verifyInboxEvent({
      event: 'subscription.charged',
      payload: { subscription: { entity: {} } }
    })).rejects.toThrow('INVALID_EVENT');

    await expect(verifyInboxEvent({
      event: 'subscription.charged',
      created_at: 'not-a-number',
      payload: { subscription: { entity: { id: 'sub_123' } } }
    })).rejects.toThrow('INVALID_EVENT');
  });

  it('enforces mode isolation: test server rejects event for live subscription (SUB-10 / ACC-09)', async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_unit123'; // server is test mode

    supabaseAdmin.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'sub-uuid-1',
          product_id: 'mess',
          plan_id: 'starter',
          provider_subscription_id: 'sub_live_target',
          mode: 'live' // stored subscription is live
        },
        error: null
      })
    });

    await expect(verifyInboxEvent({
      event: 'subscription.charged',
      created_at: Math.floor(Date.now() / 1000),
      payload: { subscription: { entity: { id: 'sub_live_target' } } }
    })).rejects.toThrow('MODE_MISMATCH');
  });

  it('processes verified subscription.charged event with periodEnd, invoiceId, and mode (SUB-03 / SUB-04)', async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_unit123'; // test mode

    supabaseAdmin.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'sub-uuid-1',
          product_id: 'mess',
          plan_id: 'starter',
          provider_subscription_id: 'sub_test_valid',
          mode: 'test'
        },
        error: null
      })
    });

    mockSubscriptions.fetch.mockResolvedValue({
      id: 'sub_test_valid',
      plan_id: 'plan_test_mess_starter',
      current_start: 1700000000,
      current_end: 1702592000
    });

    mockPayments.fetch.mockResolvedValue({
      id: 'pay_test_001',
      status: 'captured',
      currency: 'INR',
      amount: 99900,
      amount_refunded: 0,
      invoice_id: 'inv_test_001'
    });

    mockInvoices.fetch.mockResolvedValue({
      id: 'inv_test_001',
      subscription_id: 'sub_test_valid',
      payment_id: 'pay_test_001',
      currency: 'INR',
      amount: 99900,
      status: 'paid'
    });

    const result = await verifyInboxEvent({
      event: 'subscription.charged',
      created_at: 1700000000,
      payload: {
        subscription: {
          entity: {
            id: 'sub_test_valid',
            current_start: 1700000000,
            current_end: 1702592000
          }
        },
        payment: {
          entity: {
            id: 'pay_test_001',
            invoice_id: 'inv_test_001'
          }
        }
      }
    });

    expect(result).toMatchObject({
      paymentId: 'pay_test_001',
      status: 'active',
      amount: 99900,
      mode: 'test',
      invoiceId: 'inv_test_001'
    });
    expect(result.periodEnd).toBe(new Date(1702592000 * 1000).toISOString());
    expect(result.periodStart).toBe(new Date(1700000000 * 1000).toISOString());
  });

  it('rejects subscription.charged when provider invoice is not linked (SUB-03 / INT-04)', async () => {
    supabaseAdmin.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'sub-uuid-1',
          product_id: 'mess',
          plan_id: 'starter',
          provider_subscription_id: 'sub_test_unlinked',
          mode: 'test'
        },
        error: null
      })
    });

    mockSubscriptions.fetch.mockResolvedValue({
      id: 'sub_test_unlinked',
      plan_id: 'plan_test_mess_starter',
      current_end: 1702592000
    });

    mockPayments.fetch.mockResolvedValue({
      id: 'pay_test_002',
      status: 'captured',
      currency: 'INR',
      amount: 99900,
      amount_refunded: 0,
      invoice_id: 'inv_other'
    });

    mockInvoices.fetch.mockResolvedValue({
      id: 'inv_other',
      subscription_id: 'sub_foreign_victim', // invoice belongs to different subscription!
      payment_id: 'pay_test_002',
      currency: 'INR',
      amount: 99900,
      status: 'paid'
    });

    await expect(verifyInboxEvent({
      event: 'subscription.charged',
      created_at: 1700000000,
      payload: {
        subscription: { entity: { id: 'sub_test_unlinked', current_end: 1702592000 } },
        payment: { entity: { id: 'pay_test_002' } }
      }
    })).rejects.toThrow('CHARGE_NOT_LINKED');
  });
});
