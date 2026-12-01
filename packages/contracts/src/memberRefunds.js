/** Liability-backed manual refunds; exact paise, immutable state/version receipts. */
import { z } from 'zod';
import { adjustedInvoiceBalance } from './creditNotes.js';
const paise=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const refundSnapshotSchema=z.object({billedPaise:paise,paidPaise:paise,creditPaise:paise,returnedPaise:paise,reservedPaise:paise}).strict();
export function refundInvoiceBalance(billedPaise,paidPaise,creditPaise,returnedPaise=0,reservedPaise=0) {
    refundSnapshotSchema.parse({billedPaise,paidPaise,creditPaise,returnedPaise,reservedPaise});
    const original=adjustedInvoiceBalance(billedPaise,paidPaise,creditPaise);
    if(returnedPaise>original.memberCreditPaise || reservedPaise>original.memberCreditPaise-returnedPaise)throw Error('Balance review required');
    return {...original,returnedPaise,reservedPaise,memberCreditPaise:original.memberCreditPaise-returnedPaise,
        availableRefundPaise:original.memberCreditPaise-returnedPaise-reservedPaise};
}
const state=z.enum(['requested','approved','rejected','withdrawn','dispatched','returned','failed_reconciled']);
export const refundInputSchema=z.object({key:z.uuid(),invoiceId:z.uuid(),refundId:z.uuid(),
    action:z.enum(['request','approve','reject','withdraw','dispatch','return','reconcile_failure']),
    amountPaise:paise.min(1).max(1000000000),reason:z.string().trim().min(5).max(500),
    expectedVersion:z.number().int().min(1).max(2147483646).nullable().default(null),expected:refundSnapshotSchema.nullable().default(null),
    method:z.enum(['cash','upi','card','bank_transfer']).nullable().default(null),reference:z.string().trim().min(1).max(100).nullable().default(null),
    evidence:z.string().trim().min(10).max(500).nullable().default(null),occurredAt:z.iso.datetime().nullable().default(null),
    recipientConfirmed:z.boolean().default(false),exceptionReason:z.string().trim().min(10).max(500).nullable().default(null),
}).strict().superRefine((value,ctx)=>{
    const fail=message=>ctx.addIssue({code:'custom',message});
    if((value.action==='request')!==(value.expectedVersion===null))fail('Review the current refund version');
    if((value.action==='approve')!==(value.expected!==null))fail('Approval requires the current balance snapshot');
    const evidence=['dispatch','return','reconcile_failure','withdraw'].includes(value.action);
    if(evidence!==(value.evidence!==null))fail('Record the required evidence');
    const tender=['dispatch','return'].includes(value.action);
    if(tender!==!!value.method || (!tender && (value.reference!==null || value.exceptionReason!==null)))fail('Review the return tender');
    if(value.action==='return') {
        if(!value.recipientConfirmed || !value.occurredAt || (value.method!=='cash'&&!value.reference)
            || (value.method==='cash'&&!value.exceptionReason))fail('Returned funds require recipient confirmation, date and tender evidence');
    }else if(value.recipientConfirmed || value.occurredAt!==null)fail('Only completed returns carry recipient acknowledgment');
});
export const refundAmountsSchema=refundSnapshotSchema.extend({netBilledPaise:paise,remainingPaise:paise,memberCreditPaise:paise,availableRefundPaise:paise})
    .refine(value=>{try{return Object.entries(refundInvoiceBalance(value.billedPaise,value.paidPaise,value.creditPaise,value.returnedPaise,value.reservedPaise)).every(([key,amount])=>value[key]===amount);}catch{return false;}},'Inconsistent refund balance');
export const refundReceiptSchema=refundAmountsSchema.and(z.object({key:z.uuid(),invoiceId:z.uuid(),refundId:z.uuid(),eventId:z.uuid(),actorId:z.uuid(),
    action:refundInputSchema.shape.action,amountPaise:paise.min(1).max(1000000000),status:state,version:z.number().int().positive(),
    request:refundInputSchema,replayed:z.boolean()})).refine(value=>value.status===({request:'requested',approve:'approved',reject:'rejected',withdraw:'withdrawn',dispatch:'dispatched',return:'returned',reconcile_failure:'failed_reconciled'})[value.action]
        && value.version===(value.request.expectedVersion??0)+1,'Inconsistent refund transition');
export function refundMatches(receipt,input,actor) {
    return receipt.actorId===actor && receipt.invoiceId===input.invoiceId && receipt.refundId===input.refundId && receipt.key===input.key
        && receipt.action===input.action && receipt.amountPaise===input.amountPaise
        && JSON.stringify(refundInputSchema.parse(receipt.request))===JSON.stringify(refundInputSchema.parse(input));
}
export const refundReadSchema=z.object({invoiceId:z.uuid(),locationId:z.uuid(),amounts:refundAmountsSchema,
    cases:z.array(z.object({id:z.uuid(),amountPaise:paise.min(1),reason:z.string().min(5).max(500),requestedBy:z.uuid(),createdAt:z.iso.datetime({offset:true}),status:state,version:z.number().int().positive()})),
    page:z.number().int().positive(),pageSize:z.literal(25),total:z.number().int().nonnegative()}).strict()
    .refine(value=>value.cases.length<=25 && new Set(value.cases.map(row=>row.id)).size===value.cases.length,'Invalid refund page');
