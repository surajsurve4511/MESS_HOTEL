/**
 * Immutable Money Ledger, Tender Splits, and Evidence Contracts Unit Tests.
 * Requirements: OPS-04, OPS-05, OPS-06, OPS-07, OPS-08, ACC-20, DEC-07, DEC-11.
 * Author: Codex, 2026-11-24.
 */
import { describe, it, expect } from 'vitest';
import {
  reconcileTenderSplits,
  splitTenderSchema,
  PAYMENT_EVIDENCE_TYPES,
  paymentEvidenceTypeSchema,
  BILL_RECEIPT_DISCLOSURE,
  paymentReversalInputSchema,
  paymentReversalReceiptSchema
} from '@hospitalityos/contracts/finance';

describe('Exact Integer Paise Tender Splits (OPS-04 / DEC-07 / ACC-20)', () => {
  it('single tender matching total exactly succeeds', () => {
    const result = reconcileTenderSplits(15000, [
      { method: 'cash', amountPaise: 15000, reference: null }
    ]);
    expect(result.totalPaise).toBe(15000);
    expect(result.isSplit).toBe(false);
    expect(result.tenderCount).toBe(1);
    expect(result.splits).toHaveLength(1);
  });

  it('split tenders summing exactly to bill total succeed', () => {
    const result = reconcileTenderSplits(25000, [
      { method: 'cash', amountPaise: 15000, reference: null },
      { method: 'upi', amountPaise: 10000, reference: 'UPI-REF-12345' }
    ]);
    expect(result.totalPaise).toBe(25000);
    expect(result.isSplit).toBe(true);
    expect(result.tenderCount).toBe(2);
    expect(result.splits[0].amountPaise).toBe(15000);
    expect(result.splits[1].amountPaise).toBe(10000);
  });

  it('multi-way split tenders (cash + card + upi) summing exactly succeed', () => {
    const result = reconcileTenderSplits(30000, [
      { method: 'cash', amountPaise: 10000, reference: null },
      { method: 'card', amountPaise: 12000, reference: 'AUTH-999' },
      { method: 'upi', amountPaise: 8000, reference: 'UPI-888' }
    ]);
    expect(result.totalPaise).toBe(30000);
    expect(result.isSplit).toBe(true);
    expect(result.tenderCount).toBe(3);
  });

  it('rejects split tenders when sum is 1 paisa less than total', () => {
    expect(() =>
      reconcileTenderSplits(20000, [
        { method: 'cash', amountPaise: 10000, reference: null },
        { method: 'upi', amountPaise: 9999, reference: 'UPI-1' }
      ])
    ).toThrow('SPLIT_SUM_MISMATCH');
  });

  it('rejects split tenders when sum is 1 paisa more than total', () => {
    expect(() =>
      reconcileTenderSplits(20000, [
        { method: 'cash', amountPaise: 10000, reference: null },
        { method: 'upi', amountPaise: 10001, reference: 'UPI-1' }
      ])
    ).toThrow('SPLIT_SUM_MISMATCH');
  });

  it('rejects empty tender splits array', () => {
    expect(() => reconcileTenderSplits(10000, [])).toThrow('SPLITS_EMPTY');
  });

  it('rejects non-integer, negative, or invalid amounts', () => {
    expect(() => reconcileTenderSplits(100.5, [{ method: 'cash', amountPaise: 100.5 }])).toThrow();
    expect(() => reconcileTenderSplits(-1000, [{ method: 'cash', amountPaise: 1000 }])).toThrow();
    expect(() =>
      reconcileTenderSplits(1000, [{ method: 'cash', amountPaise: -1000, reference: null }])
    ).toThrow();
  });
});

describe('Payment Evidence Types & Distinction (OPS-06)', () => {
  it('defines distinct evidence types for provider vs manual staff records', () => {
    expect(PAYMENT_EVIDENCE_TYPES).toEqual([
      'provider_verified',
      'manual_upi',
      'manual_card',
      'manual_bank',
      'cash_handed'
    ]);

    for (const evidence of PAYMENT_EVIDENCE_TYPES) {
      expect(paymentEvidenceTypeSchema.safeParse(evidence).success).toBe(true);
    }

    // Invalid evidence type rejected
    expect(paymentEvidenceTypeSchema.safeParse('screenshot').success).toBe(false);
    expect(paymentEvidenceTypeSchema.safeParse('staff_typed').success).toBe(false);
    expect(paymentEvidenceTypeSchema.safeParse('callback_only').success).toBe(false);
  });
});

describe('Payment Reversal Contracts & Immutability (OPS-05 / DEC-07)', () => {
  const validKey = '10000000-0000-4000-8000-000000000001';
  const validPayment = '20000000-0000-4000-8000-000000000001';
  const validInvoice = '30000000-0000-4000-8000-000000000001';
  const validActor = '40000000-0000-4000-8000-000000000001';
  const validReversal = '50000000-0000-4000-8000-000000000001';

  it('validates a compliant payment reversal input', () => {
    const input = {
      key: validKey,
      paymentId: validPayment,
      reason: 'Incorrect tender entered as Cash instead of UPI',
      evidence: 'Cash drawer count mismatch noted during shift close'
    };
    const parsed = paymentReversalInputSchema.safeParse(input);
    expect(parsed.success).toBe(true);
  });

  it('rejects reversal reason shorter than 5 characters', () => {
    const input = {
      key: validKey,
      paymentId: validPayment,
      reason: 'oops',
      evidence: null
    };
    const parsed = paymentReversalInputSchema.safeParse(input);
    expect(parsed.success).toBe(false);
  });

  it('validates a compliant payment reversal receipt with negative amount and DEC-11 disclosure', () => {
    const receipt = {
      reversalId: validReversal,
      originalPaymentId: validPayment,
      invoiceId: validInvoice,
      key: validKey,
      actorId: validActor,
      amountPaise: -15000, // Negative amount representing reversal
      method: 'cash',
      reason: 'Incorrect tender entered as Cash instead of UPI',
      replayed: false,
      disclosure: BILL_RECEIPT_DISCLOSURE
    };
    const parsed = paymentReversalReceiptSchema.safeParse(receipt);
    expect(parsed.success).toBe(true);
    expect(parsed.data.amountPaise).toBe(-15000);
    expect(parsed.data.disclosure).toContain('Not a certified GST Tax Invoice');
  });

  it('rejects reversal receipt with positive amount', () => {
    const receipt = {
      reversalId: validReversal,
      originalPaymentId: validPayment,
      invoiceId: validInvoice,
      key: validKey,
      actorId: validActor,
      amountPaise: 15000, // Positive amount forbidden for reversal
      method: 'cash',
      reason: 'Reversal reason',
      replayed: false,
      disclosure: BILL_RECEIPT_DISCLOSURE
    };
    const parsed = paymentReversalReceiptSchema.safeParse(receipt);
    expect(parsed.success).toBe(false);
  });
});

describe('Truthful Document Disclosures (OPS-08 / DEC-11)', () => {
  it('discloses non-GST status truthfully without automated compliance claims', () => {
    expect(BILL_RECEIPT_DISCLOSURE).toContain('Commercial Bill / Receipt');
    expect(BILL_RECEIPT_DISCLOSURE).toContain('Not a certified GST Tax Invoice');
    expect(BILL_RECEIPT_DISCLOSURE).toContain('Subject to DEC-11 qualified legal and accounting review');
  });
});
