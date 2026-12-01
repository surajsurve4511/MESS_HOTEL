/** Manual member receipt contracts and exact decimal conversion. Codex, 2026-10-03. */
import { z } from 'zod';
const paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const collectionInputSchema = z.object({ invoiceId:z.string().uuid(),key:z.string().uuid(),
    amountPaise:paise.min(1).max(1000000000),method:z.enum(['cash','upi','card','bank_transfer']),
    reference:z.string().trim().max(100).nullable(),
}).strict().refine(value=>value.method==='cash' || Boolean(value.reference),'Electronic collections require a reference');
export const collectionReceiptSchema = z.object({ paymentId:z.string().uuid(),invoiceId:z.string().uuid(),key:z.string().uuid(),
    amountPaise:paise.min(1),totalPaidPaise:paise,invoiceAmountPaise:paise,remainingPaise:paise,
    status:z.enum(['paid','partial']),evidence:z.literal('staff_recorded'),replayed:z.boolean(),
    creditPaise:paise.optional(),
}).refine(value=>value.totalPaidPaise+value.remainingPaise+(value.creditPaise??0)===value.invoiceAmountPaise && value.amountPaise<=value.totalPaidPaise
    && (value.status==='paid')===(value.remainingPaise===0),'Inconsistent receipt');
/** Convert decimal rupees without binary floating-point arithmetic; reject rounding. */
export function rupeesToPaise(value) {
    const text=String(value).trim();
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(text)) throw new Error('Enter a nonnegative amount with at most two decimal places');
    const [whole,fraction='']=text.split('.');const result=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    if (!Number.isSafeInteger(result)) throw new Error('Amount is too large');
    return result;
}
