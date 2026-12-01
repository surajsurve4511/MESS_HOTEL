/** Owner cancellation input and audited outcome. Codex, 2026-10-06. */
import type {z} from 'zod';
export interface CancellationInput {key:string;contractId:string;effectiveOn:string;reason:string}
export interface CancellationReceipt extends CancellationInput {cancellationId:string;subscriberId:string;invoiceId:string;actorId:string;financialsUnchanged:true;replayed:boolean}
export const cancellationInputSchema:z.ZodType<CancellationInput>;
export const cancellationReceiptSchema:z.ZodType<CancellationReceipt>;
export function cancellationMatches(receipt:CancellationReceipt,input:CancellationInput,actor:string):boolean;
