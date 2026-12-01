/** Public types for manual collection requests/receipts. Codex, 2026-10-03. */
import type { z } from 'zod';
export interface CollectionInput { invoiceId:string;key:string;amountPaise:number;method:'cash'|'upi'|'card'|'bank_transfer';reference:string|null }
export interface CollectionReceipt { paymentId:string;invoiceId:string;key:string;amountPaise:number;totalPaidPaise:number;invoiceAmountPaise:number;remainingPaise:number;creditPaise?:number;status:'paid'|'partial';evidence:'staff_recorded';replayed:boolean }
export const collectionInputSchema:z.ZodType<CollectionInput>;
export const collectionReceiptSchema:z.ZodType<CollectionReceipt>;
export function rupeesToPaise(value:string|number):number;
