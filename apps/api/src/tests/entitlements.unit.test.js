/**
 * Entitlement, trial lifecycle, expiry closeout, and security suspension unit tests.
 * Requirements: SUB-01, SUB-02, SUB-05, SUB-11, DEC-04, DEC-05, ACC-06, ACC-09, ACC-11.
 * Author: Codex, 2026-11-24.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  evaluateProductEntitlement,
  productEntitlementSchema,
} from '@hospitalityos/contracts/entitlements';
import {
  requireProduct,
  requireAnyProduct,
  verifyPublicLocationProduct,
  verifyPublicProduct,
} from '../platform/subscriptions/products.js';

const { db, replies, log } = vi.hoisted(() => ({
  db: { from: vi.fn(), rpc: vi.fn() },
  replies: [],
  log: [],
}));
vi.mock('../platform/data/supabase.js', () => ({ default: db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

const orgId = '10000000-0000-4000-8000-000000000001';
const ownerId = '20000000-0000-4000-8000-000000000001';

function mockQuery(table) {
  const entry = { table, filters: [] };
  log.push(entry);
  const builder = {};
  for (const method of ['select', 'eq', 'in']) {
    builder[method] = (...args) => {
      if (method !== 'select') entry.filters.push(args);
      return builder;
    };
  }
  const resolve = () => {
    if (!replies.length) throw new Error(`Unexpected database query on table: ${table}`);
    return replies.shift();
  };
  builder.single = builder.maybeSingle = () => Promise.resolve(resolve());
  builder.then = (onFulfilled, onRejected) => Promise.resolve(resolve()).then(onFulfilled, onRejected);
  return builder;
}

function createContext({
  method = 'POST',
  body = {},
  approvalStatus = 'active',
  org = orgId,
  user = ownerId,
} = {}) {
  const req = {
    method,
    body,
    user: { id: user, org_id: org, approval_status: approvalStatus },
  };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  const next = vi.fn();
  return { req, res, next };
}

beforeEach(() => {
  log.length = 0;
  replies.length = 0;
  db.from.mockReset().mockImplementation(mockQuery);
  db.rpc.mockReset();
});

describe('evaluateProductEntitlement (Pure Contract)', () => {
  const now = Date.parse('2026-11-24T12:00:00.000Z');

  it('SUB-01: calculates capabilities strictly from server status, ignoring client tampering', () => {
    const sub = {
      product_id: 'mess',
      plan_id: 'starter',
      status: 'active',
      current_period_end: '2026-11-30T00:00:00.000Z',
      trial_started_at: '2026-11-01T00:00:00.000Z',
      cancel_at_period_end: false,
    };
    const entitlement = evaluateProductEntitlement({
      productId: 'mess',
      orgApprovalStatus: 'active',
      subscription: sub,
      now,
    });
    expect(entitlement.state).toBe('active');
    expect(entitlement.isActive).toBe(true);
    expect(entitlement.isExpired).toBe(false);
    expect(entitlement.canReadHistory).toBe(true);
    expect(entitlement.canCloseoutObligations).toBe(true);
    expect(entitlement.canCreateCommitments).toBe(true);
    expect(entitlement.planId).toBe('starter');
    expect(productEntitlementSchema.safeParse(entitlement).success).toBe(true);
  });

  it('SUB-01 & SUB-05: security suspension denies all operational access, history, and closeout', () => {
    const sub = {
      product_id: 'mess',
      plan_id: 'pro',
      status: 'active',
      current_period_end: '2026-12-31T00:00:00.000Z',
      trial_started_at: null,
      cancel_at_period_end: false,
    };
    const entitlement = evaluateProductEntitlement({
      productId: 'mess',
      orgApprovalStatus: 'suspended',
      subscription: sub,
      now,
    });
    expect(entitlement.state).toBe('suspended');
    expect(entitlement.isActive).toBe(false);
    expect(entitlement.canReadHistory).toBe(false);
    expect(entitlement.canCloseoutObligations).toBe(false);
    expect(entitlement.canCreateCommitments).toBe(false);
    expect(entitlement.denialCode).toBe('BUSINESS_SUSPENDED');
  });

  it('SUB-02: trial expired state permits closeout and history but denies new commitments with zero grace', () => {
    const sub = {
      product_id: 'mess',
      plan_id: 'starter',
      status: 'trial',
      current_period_end: '2026-11-15T00:00:00.000Z', // in past
      trial_started_at: '2026-11-01T00:00:00.000Z',
      cancel_at_period_end: false,
    };
    const entitlement = evaluateProductEntitlement({
      productId: 'mess',
      orgApprovalStatus: 'active',
      subscription: sub,
      now,
    });
    expect(entitlement.state).toBe('trial_expired');
    expect(entitlement.isActive).toBe(false);
    expect(entitlement.isExpired).toBe(true);
    expect(entitlement.canReadHistory).toBe(true);
    expect(entitlement.canCloseoutObligations).toBe(true);
    expect(entitlement.canCreateCommitments).toBe(false);
    expect(entitlement.graceDeadline).toBeNull();
    expect(entitlement.denialCode).toBe('TRIAL_EXPIRED');
  });

  it('SUB-05: renewal failed (halted) exposes actual state, next action, and 0 grace deadline', () => {
    const sub = {
      product_id: 'restaurant',
      plan_id: 'starter',
      status: 'halted',
      current_period_end: '2026-11-20T00:00:00.000Z',
      trial_started_at: null,
      cancel_at_period_end: false,
    };
    const entitlement = evaluateProductEntitlement({
      productId: 'restaurant',
      orgApprovalStatus: 'active',
      subscription: sub,
      now,
    });
    expect(entitlement.state).toBe('renewal_failed');
    expect(entitlement.isActive).toBe(false);
    expect(entitlement.canReadHistory).toBe(true);
    expect(entitlement.canCloseoutObligations).toBe(true);
    expect(entitlement.canCreateCommitments).toBe(false);
    expect(entitlement.graceDeadline).toBeNull();
    expect(entitlement.nextAction).toContain('Renewal payment failed');
    expect(entitlement.denialCode).toBe('RENEWAL_FAILED');
  });

  it('SUB-05: exact boundary instant tests (now < end vs now == end vs now > end)', () => {
    const endStr = '2026-11-24T12:00:00.000Z';
    const endMs = Date.parse(endStr);
    const sub = {
      product_id: 'mess',
      plan_id: 'starter',
      status: 'active',
      current_period_end: endStr,
      trial_started_at: null,
      cancel_at_period_end: false,
    };

    // 1 ms before boundary -> active
    const activeResult = evaluateProductEntitlement({
      productId: 'mess',
      orgApprovalStatus: 'active',
      subscription: sub,
      now: endMs - 1,
    });
    expect(activeResult.state).toBe('active');
    expect(activeResult.canCreateCommitments).toBe(true);

    // Exact boundary millisecond -> expired (exclusive boundary)
    const exactResult = evaluateProductEntitlement({
      productId: 'mess',
      orgApprovalStatus: 'active',
      subscription: sub,
      now: endMs,
    });
    expect(exactResult.state).toBe('period_expired');
    expect(exactResult.canCreateCommitments).toBe(false);
    expect(exactResult.canCloseoutObligations).toBe(true);

    // 1 ms after boundary -> expired
    const afterResult = evaluateProductEntitlement({
      productId: 'mess',
      orgApprovalStatus: 'active',
      subscription: sub,
      now: endMs + 1,
    });
    expect(afterResult.state).toBe('period_expired');
    expect(afterResult.canCreateCommitments).toBe(false);
  });

  it('ACC-11: cancellation pending end vs cancellation effective', () => {
    const endStr = '2026-11-30T00:00:00.000Z';
    const sub = {
      product_id: 'room_service',
      plan_id: 'starter',
      status: 'active',
      current_period_end: endStr,
      trial_started_at: null,
      cancel_at_period_end: true,
    };
    // Before period end
    const pending = evaluateProductEntitlement({
      productId: 'room_service',
      orgApprovalStatus: 'active',
      subscription: sub,
      now,
    });
    expect(pending.state).toBe('cancelled_pending_end');
    expect(pending.isActive).toBe(true);
    expect(pending.canCreateCommitments).toBe(true);

    // After period end
    const effective = evaluateProductEntitlement({
      productId: 'room_service',
      orgApprovalStatus: 'active',
      subscription: sub,
      now: Date.parse('2026-12-01T00:00:00.000Z'),
    });
    expect(effective.state).toBe('cancelled_effective');
    expect(effective.isActive).toBe(false);
    expect(effective.canCreateCommitments).toBe(false);
    expect(effective.canCloseoutObligations).toBe(true);
  });
});

describe('requireProduct Middleware', () => {
  it('SUB-05 & ACC-11: allows existing-obligation closeout when subscription is expired', async () => {
    replies.push({
      data: {
        id: 'sub-1',
        org_id: orgId,
        product_id: 'mess',
        plan_id: 'starter',
        status: 'active',
        current_period_end: '2020-01-01T00:00:00.000Z', // long expired
        cancel_at_period_end: false,
      },
    });
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'active' });
    await requireProduct('mess', { isCloseout: true })(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
  });

  it('SUB-05: denies new commitments when subscription is expired with 402 PRODUCT_EXPIRED', async () => {
    replies.push({
      data: {
        id: 'sub-1',
        org_id: orgId,
        product_id: 'mess',
        plan_id: 'starter',
        status: 'active',
        current_period_end: '2020-01-01T00:00:00.000Z',
        cancel_at_period_end: false,
      },
    });
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'active' });
    await requireProduct('mess', { isCloseout: false })(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(402);
    expect(res.body.code).toBe('PRODUCT_EXPIRED');
    expect(res.body.nextAction).toBeDefined();
  });

  it('SUB-02: denies new commitments when trial is expired with 402 TRIAL_EXPIRED', async () => {
    replies.push({
      data: {
        id: 'sub-trial',
        org_id: orgId,
        product_id: 'restaurant',
        plan_id: 'starter',
        status: 'trial',
        current_period_end: '2020-01-01T00:00:00.000Z',
        trial_started_at: '2019-12-18T00:00:00.000Z',
        cancel_at_period_end: false,
      },
    });
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'active' });
    await requireProduct('restaurant', { isCloseout: false })(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(402);
    expect(res.body.code).toBe('TRIAL_EXPIRED');
  });

  it('SUB-05: denies new commitments when renewal failed with 402 RENEWAL_FAILED', async () => {
    replies.push({
      data: {
        id: 'sub-halted',
        org_id: orgId,
        product_id: 'room_service',
        plan_id: 'starter',
        status: 'halted',
        current_period_end: '2020-01-01T00:00:00.000Z',
        cancel_at_period_end: false,
      },
    });
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'active' });
    await requireProduct('room_service', { isCloseout: false })(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(402);
    expect(res.body.code).toBe('RENEWAL_FAILED');
  });

  it('SUB-01 & SUB-05: security suspension strictly denies even closeout actions with 403 BUSINESS_SUSPENDED', async () => {
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'suspended' });
    await requireProduct('mess', { isCloseout: true })(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('BUSINESS_SUSPENDED');
  });

  it('SUB-01: pending business approval denies operational requests with 403 BUSINESS_PENDING_APPROVAL', async () => {
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'pending' });
    await requireProduct('mess', { isCloseout: false })(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('BUSINESS_PENDING_APPROVAL');
  });
});

describe('requireAnyProduct Middleware', () => {
  it('allows closeout if any owning product subscription was activated', async () => {
    replies.push({
      data: [
        { product_id: 'mess', status: 'active', current_period_end: '2020-01-01T00:00:00.000Z' },
      ],
    });
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'active' });
    await requireAnyProduct(['mess', 'restaurant'], { isCloseout: true })(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
  });

  it('rejects mutations when all owning product subscriptions are expired', async () => {
    replies.push({
      data: [
        { product_id: 'mess', status: 'active', current_period_end: '2020-01-01T00:00:00.000Z' },
        { product_id: 'restaurant', status: 'active', current_period_end: '2020-01-01T00:00:00.000Z' },
      ],
    });
    const { req, res, next } = createContext({ method: 'POST', approvalStatus: 'active' });
    await requireAnyProduct(['mess', 'restaurant'], { isCloseout: false })(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(402);
    expect(res.body.code).toBe('PRODUCT_EXPIRED');
  });
});

describe('Public Ordering & Locations', () => {
  it('SUB-05: public ordering denies expired product subscriptions', async () => {
    replies.push(
      { data: { org_id: orgId, organizations: { approval_status: 'active' } } },
      { data: { status: 'active', current_period_end: '2020-01-01T00:00:00.000Z' } }
    );
    const allowed = await verifyPublicLocationProduct('location-1', 'restaurant');
    expect(allowed).toBe(false);
  });

  it('SUB-05: public ordering denies unactivated product', async () => {
    replies.push(
      { data: { org_id: orgId, organizations: { approval_status: 'active' } } },
      { data: null }
    );
    const allowed = await verifyPublicLocationProduct('location-1', 'restaurant');
    expect(allowed).toBe(false);
  });

  it('SUB-01 & SUB-05: public ordering denies suspended businesses even with active subscription period', async () => {
    replies.push({
      data: { org_id: orgId, organizations: { approval_status: 'suspended' } },
    });
    const allowed = await verifyPublicLocationProduct('location-1', 'restaurant');
    expect(allowed).toBe(false);
  });
});
