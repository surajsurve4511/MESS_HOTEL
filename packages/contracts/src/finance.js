/**
 * Shared Finance Contracts: Immutable Money Ledger, Tender Splits, and Evidence Types.
 * Requirements: OPS-04, OPS-05, OPS-06, OPS-07, OPS-08, ACC-20, DEC-07, DEC-11.
 * Author: Codex, 2026-11-24.
 */
import { z } from 'zod';

const paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const PAYMENT_EVIDENCE_TYPES = [
  'provider_verified',
  'manual_upi',
  'manual_card',
  'manual_bank',
  'cash_handed'
];

export const paymentEvidenceTypeSchema = z.enum([
  'provider_verified',
  'manual_upi',
  'manual_card',
  'manual_bank',
  'cash_handed'
]);

export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'bank_transfer'];
export const paymentMethodSchema = z.enum(['cash', 'upi', 'card', 'bank_transfer']);

export const BILL_RECEIPT_DISCLOSURE =
  'Commercial Bill / Receipt for services rendered. Not a certified GST Tax Invoice. Subject to DEC-11 qualified legal and accounting review.';

/**
 * Validates that an array of payment tender splits sums exactly to the bill total in integer paise (DEC-07 / ACC-20).
 * Prevents fractional rounding divergence and unallocated or over-allocated tenders.
 */
export const splitTenderSchema = z.object({
  method: paymentMethodSchema,
  amountPaise: z.number().int().positive().max(1000000000),
  reference: z.string().trim().min(1).max(100).nullable().default(null)
}).strict();

export function reconcileTenderSplits(totalPaise, splits) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error('TOTAL_AMOUNT_INVALID: total must be a non-negative integer paise');
  }

  if (!Array.isArray(splits) || splits.length === 0) {
    throw new Error('SPLITS_EMPTY: at least one tender split is required');
  }

  const parsedSplits = splits.map(s => splitTenderSchema.parse(s));
  const sumSplits = parsedSplits.reduce((acc, s) => acc + s.amountPaise, 0);

  if (sumSplits !== totalPaise) {
    throw new Error(`SPLIT_SUM_MISMATCH: sum of tender splits (${sumSplits}) does not match total amount (${totalPaise})`);
  }

  return {
    totalPaise,
    splits: parsedSplits,
    tenderCount: parsedSplits.length,
    isSplit: parsedSplits.length > 1
  };
}

/**
 * Reversal Entry Schema:
 * Tender adjustments and corrections create an explicit, linked negative reversal entry.
 * Never in-place mutate or delete an issued receipt (OPS-05).
 */
export const paymentReversalInputSchema = z.object({
  key: z.string().uuid(),
  paymentId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
  evidence: z.string().trim().min(5).max(500).nullable().default(null)
}).strict();

export const paymentReversalReceiptSchema = z.object({
  reversalId: z.string().uuid(),
  originalPaymentId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  key: z.string().uuid(),
  actorId: z.string().uuid(),
  amountPaise: z.number().int().negative(),
  method: paymentMethodSchema,
  reason: z.string().min(5).max(500),
  replayed: z.boolean(),
  disclosure: z.string().default(BILL_RECEIPT_DISCLOSURE)
}).strict();
