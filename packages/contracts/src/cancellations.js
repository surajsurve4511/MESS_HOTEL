/** Service-only cancellation contracts; no inferred refund or debt waiver. Codex, 2026-10-06. */
import {z} from 'zod';
export const cancellationInputSchema=z.object({key:z.string().uuid(),contractId:z.string().uuid(),
    effectiveOn:z.iso.date(),reason:z.string().trim().min(5).max(500)}).strict();
export const cancellationReceiptSchema=z.object({cancellationId:z.string().uuid(),contractId:z.string().uuid(),
    subscriberId:z.string().uuid(),invoiceId:z.string().uuid(),key:z.string().uuid(),effectiveOn:z.iso.date(),
    reason:z.string().min(5).max(500),actorId:z.string().uuid(),financialsUnchanged:z.literal(true),replayed:z.boolean()});
/** Both API and client verify the decision matches the submitted request and authenticated owner. */
export function cancellationMatches(receipt,input,actor) {
    return receipt.key===input.key && receipt.contractId===input.contractId && receipt.effectiveOn===input.effectiveOn
        && receipt.reason===input.reason && receipt.actorId===actor;
}
