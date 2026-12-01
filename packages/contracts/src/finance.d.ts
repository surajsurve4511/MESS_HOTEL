import { z } from 'zod';

export declare const PAYMENT_EVIDENCE_TYPES: readonly [
  'provider_verified',
  'manual_upi',
  'manual_card',
  'manual_bank',
  'cash_handed'
];

export declare const paymentEvidenceTypeSchema: z.ZodEnum<[
  'provider_verified',
  'manual_upi',
  'manual_card',
  'manual_bank',
  'cash_handed'
]>;

export declare const PAYMENT_METHODS: readonly ['cash', 'upi', 'card', 'bank_transfer'];
export declare const paymentMethodSchema: z.ZodEnum<['cash', 'upi', 'card', 'bank_transfer']>;

export declare const BILL_RECEIPT_DISCLOSURE: string;

export declare const splitTenderSchema: z.ZodObject<{
  method: typeof paymentMethodSchema;
  amountPaise: z.ZodNumber;
  reference: z.ZodDefault<z.ZodNullable<z.ZodString>>;
}>;

export interface ReconciledTenderSplits {
  totalPaise: number;
  splits: Array<{
    method: 'cash' | 'upi' | 'card' | 'bank_transfer';
    amountPaise: number;
    reference: string | null;
  }>;
  tenderCount: number;
  isSplit: boolean;
}

export declare function reconcileTenderSplits(
  totalPaise: number,
  splits: Array<{
    method: string;
    amountPaise: number;
    reference?: string | null;
  }>
): ReconciledTenderSplits;

export declare const paymentReversalInputSchema: z.ZodObject<{
  key: z.ZodString;
  paymentId: z.ZodString;
  reason: z.ZodString;
  evidence: z.ZodDefault<z.ZodNullable<z.ZodString>>;
}>;

export declare const paymentReversalReceiptSchema: z.ZodObject<{
  reversalId: z.ZodString;
  originalPaymentId: z.ZodString;
  invoiceId: z.ZodString;
  key: z.ZodString;
  actorId: z.ZodString;
  amountPaise: z.ZodNumber;
  method: typeof paymentMethodSchema;
  reason: z.ZodString;
  replayed: z.ZodBoolean;
  disclosure: z.ZodDefault<z.ZodString>;
}>;
