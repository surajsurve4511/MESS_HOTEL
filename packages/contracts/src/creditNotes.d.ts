/** Explicit owner credit notes, not refunds or payment receipts. Codex, 2026-10-07. */
import type {z} from 'zod';
export interface CreditSnapshot {billedPaise:number;paidPaise:number;creditPaise:number}
export interface AdjustedBalance extends CreditSnapshot {netBilledPaise:number;remainingPaise:number;memberCreditPaise:number}
export interface CreditNoteInput {key:string;invoiceId:string;amountPaise:number;reason:string;expected:CreditSnapshot}
export interface CreditNoteReceipt extends AdjustedBalance {creditNoteId:string;invoiceId:string;key:string;actorId:string;amountPaise:number;reason:string;moneyReturned:false;replayed:boolean}
export const creditSnapshotSchema:z.ZodType<CreditSnapshot>;
export const creditNoteInputSchema:z.ZodType<CreditNoteInput>;
export const creditNoteReceiptSchema:z.ZodType<CreditNoteReceipt>;
export function adjustedInvoiceBalance(billedPaise:number,paidPaise:number,creditPaise:number):AdjustedBalance;
export function creditNoteMatches(receipt:CreditNoteReceipt,input:CreditNoteInput,actor:string):boolean;
