/** Owner fee credits are not returned money. Exact INR balance contracts. Codex, 2026-10-07. */
import {z} from 'zod';
const paise=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const creditSnapshotSchema=z.object({billedPaise:paise,paidPaise:paise,creditPaise:paise}).strict();
/** Calculate a debt or member liability, never both. Reject corrupt originals instead of rounding. */
export function adjustedInvoiceBalance(billedPaise,paidPaise,creditPaise) {
    creditSnapshotSchema.parse({billedPaise,paidPaise,creditPaise});
    if(paidPaise>billedPaise || creditPaise>billedPaise)throw Error('Balance review required');
    const netBilledPaise=billedPaise-creditPaise;
    return {billedPaise,paidPaise,creditPaise,netBilledPaise,remainingPaise:Math.max(netBilledPaise-paidPaise,0),memberCreditPaise:Math.max(paidPaise-netBilledPaise,0)};
}
export const creditNoteInputSchema=z.object({key:z.string().uuid(),invoiceId:z.string().uuid(),
    amountPaise:paise.min(1).max(1000000000),reason:z.string().trim().min(5).max(500),expected:creditSnapshotSchema}).strict();
export const creditNoteReceiptSchema=z.object({creditNoteId:z.string().uuid(),invoiceId:z.string().uuid(),key:z.string().uuid(),actorId:z.string().uuid(),
    amountPaise:paise.min(1),reason:z.string().min(5).max(500),billedPaise:paise,paidPaise:paise,creditPaise:paise,
    netBilledPaise:paise,remainingPaise:paise,memberCreditPaise:paise,moneyReturned:z.literal(false),replayed:z.boolean()})
    .refine(value=>{try {const amounts=adjustedInvoiceBalance(value.billedPaise,value.paidPaise,value.creditPaise);
        return Object.entries(amounts).every(([key,amount])=>value[key]===amount)&&value.amountPaise<=value.creditPaise;}catch{return false}},'Inconsistent credit note');
/** Verify the committed decision against the owner-approved snapshot, including accrued member liability. */
export function creditNoteMatches(receipt,input,actor) {
    return receipt.invoiceId===input.invoiceId && receipt.key===input.key && receipt.actorId===actor && receipt.reason===input.reason
        && receipt.amountPaise===input.amountPaise && receipt.billedPaise===input.expected.billedPaise && receipt.paidPaise===input.expected.paidPaise
        && receipt.creditPaise===input.expected.creditPaise+input.amountPaise;
}
