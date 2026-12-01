import { z } from 'zod';
export interface RefundSnapshot { billedPaise:number;paidPaise:number;creditPaise:number;returnedPaise:number;reservedPaise:number }
export interface RefundAmounts extends RefundSnapshot {netBilledPaise:number;remainingPaise:number;memberCreditPaise:number;availableRefundPaise:number}
export type RefundAction='request'|'approve'|'reject'|'withdraw'|'dispatch'|'return'|'reconcile_failure';
export type RefundState='requested'|'approved'|'rejected'|'withdrawn'|'dispatched'|'returned'|'failed_reconciled';
export interface RefundInput {key:string;invoiceId:string;refundId:string;action:RefundAction;amountPaise:number;reason:string;expectedVersion:number|null;expected:RefundSnapshot|null;method:'cash'|'upi'|'card'|'bank_transfer'|null;reference:string|null;evidence:string|null;occurredAt:string|null;recipientConfirmed:boolean;exceptionReason:string|null}
export interface RefundReceipt extends RefundAmounts {key:string;invoiceId:string;refundId:string;eventId:string;actorId:string;action:RefundAction;amountPaise:number;status:RefundState;version:number;request:RefundInput;replayed:boolean}
export interface RefundCase {id:string;amountPaise:number;reason:string;requestedBy:string;createdAt:string;status:RefundState;version:number}
export interface RefundRead {invoiceId:string;locationId:string;amounts:RefundAmounts;cases:RefundCase[];page:number;pageSize:25;total:number}
export const refundSnapshotSchema:z.ZodType<RefundSnapshot>;
export const refundInputSchema:z.ZodType<RefundInput>;
export const refundAmountsSchema:z.ZodType<RefundAmounts>;
export const refundReceiptSchema:z.ZodType<RefundReceipt>;
export const refundReadSchema:z.ZodType<RefundRead>;
export function refundInvoiceBalance(billedPaise:number,paidPaise:number,creditPaise:number,returnedPaise?:number,reservedPaise?:number):RefundAmounts;
export function refundMatches(receipt:RefundReceipt,input:RefundInput,actor:string):boolean;
