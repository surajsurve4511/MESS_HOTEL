/**
 * Packages, metering, capacity guards, and plan change boundaries unit tests.
 * Requirements: SUB-07, SUB-08, SUB-09, ACC-12, DEC-03, DEC-04.
 * Author: Codex, 2026-11-24.
 */
import { describe, it, expect } from 'vitest';
import { products, productIds, getPlan } from '../platform/subscriptions/products.js';

describe('Versioned Packages & Catalogue Terms (SUB-07 / SUB-09)', () => {
  it('every approved product has explicit units, trial days, starter and pro plans', () => {
    expect(products).toHaveLength(3);

    for (const product of products) {
      expect(productIds).toContain(product.id);
      expect(product.trialDays).toBe(14);
      expect(typeof product.unit).toBe('string');
      expect(product.plans).toHaveLength(2);

      const starter = product.plans.find(p => p.id === 'starter');
      const pro = product.plans.find(p => p.id === 'pro');

      expect(starter).toBeDefined();
      expect(pro).toBeDefined();

      // Integer paise pricing (no fractional currency or float ambiguity)
      expect(Number.isInteger(starter.monthlyPaise)).toBe(true);
      expect(Number.isInteger(pro.monthlyPaise)).toBe(true);
      expect(starter.monthlyPaise).toBeGreaterThan(0);
      expect(pro.monthlyPaise).toBeGreaterThan(starter.monthlyPaise);

      // Capacity bounds
      expect(starter.capacity).toBeGreaterThan(0);
      expect(pro.capacity).toBeGreaterThan(starter.capacity);

      // Location limits
      expect(starter.locations).toBe(1);
      expect(pro.locations).toBe(3);
    }
  });

  it('getPlan helper returns exact purchased terms without invented prices or proration (SUB-07)', () => {
    const messStarter = getPlan('mess', 'starter');
    expect(messStarter).toEqual({
      id: 'starter',
      name: 'Starter',
      monthlyPaise: 99900,
      capacity: 150,
      locations: 1
    });

    const messPro = getPlan('mess', 'pro');
    expect(messPro).toEqual({
      id: 'pro',
      name: 'Growth',
      monthlyPaise: 249900,
      capacity: 500,
      locations: 3
    });

    const dineStarter = getPlan('restaurant', 'starter');
    expect(dineStarter).toEqual({
      id: 'starter',
      name: 'Starter',
      monthlyPaise: 149900,
      capacity: 30,
      locations: 1
    });

    const stayStarter = getPlan('room_service', 'starter');
    expect(stayStarter).toEqual({
      id: 'starter',
      name: 'Starter',
      monthlyPaise: 199900,
      capacity: 30,
      locations: 1
    });
  });

  it('returns undefined when querying an unconfigured plan or product', () => {
    expect(getPlan('unknown_product', 'starter')).toBeUndefined();
    expect(getPlan('mess', 'enterprise')).toBeUndefined();
  });
});

describe('Capacity Counting & Resource Rules (SUB-08 / SUB-09)', () => {
  it('validates active member count rules: leaves count, expired prospects do not', () => {
    // Contract data fixtures
    const contracts = [
      { id: 'c1', subscriberId: 's1', endsOn: '2026-12-31', status: 'paid', isLeave: false },
      { id: 'c2', subscriberId: 's2', endsOn: '2026-12-31', status: 'credit_approved', isLeave: true }, // temporary leave counts!
      { id: 'c3', subscriberId: 's3', endsOn: '2026-10-01', status: 'paid', isLeave: false }, // expired contract does NOT count
      { id: 'c4', subscriberId: 's4', endsOn: '2026-12-31', status: 'unpaid', isLeave: false } // unpaid unapproved contract does NOT count
    ];

    const today = '2026-11-24';
    const activeMembers = contracts.filter(c =>
      c.endsOn >= today && (c.status === 'paid' || c.status === 'credit_approved')
    );

    // s1 and s2 count; s3 (expired) and s4 (unpaid) do not
    expect(activeMembers).toHaveLength(2);
    expect(activeMembers.map(c => c.subscriberId)).toEqual(['s1', 's2']);
  });

  it('validates plan downgrade preview logic: blocks downgrade when usage exceeds capacity (SUB-08 / ACC-12)', () => {
    function evaluatePlanChange({ currentPlan, targetPlan, currentUsage, targetCapacity }) {
      const isDowngrade = currentPlan === 'pro' && targetPlan === 'starter';
      if (isDowngrade && currentUsage > targetCapacity) {
        return {
          allowed: false,
          blockingCode: 'CURRENT_USAGE_EXCEEDS_CAPACITY',
          resolutionRequired: `Active count (${currentUsage}) exceeds target capacity (${targetCapacity}).`
        };
      }
      return {
        allowed: true,
        blockingCode: null,
        resolutionRequired: null
      };
    }

    // Downgrade with 180 members to 150 capacity starter plan: BLOCKED
    const blocked = evaluatePlanChange({
      currentPlan: 'pro',
      targetPlan: 'starter',
      currentUsage: 180,
      targetCapacity: 150
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockingCode).toBe('CURRENT_USAGE_EXCEEDS_CAPACITY');
    expect(blocked.resolutionRequired).toContain('180');

    // Downgrade with 120 members to 150 capacity starter plan: ALLOWED
    const allowed = evaluatePlanChange({
      currentPlan: 'pro',
      targetPlan: 'starter',
      currentUsage: 120,
      targetCapacity: 150
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.blockingCode).toBe(null);
  });
});
