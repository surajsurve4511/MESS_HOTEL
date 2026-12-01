/** Fixed-period purchase input and immutable receipt. Author: Codex, 2026-10-05. */
import {z} from 'zod';
const meal=z.enum(['breakfast','lunch','snacks','dinner']);
export const fixedTermsSchema=z.object({name:z.string().min(1).max(255),pricePaise:z.number().int().min(1).max(1000000000),
    meals:z.array(meal).min(1).max(4).refine(values=>new Set(values).size===values.length,'Duplicate meal windows')}).strict();
const newMemberInput=z.object({key:z.string().uuid(),messId:z.string().uuid(),planId:z.string().uuid(),
    name:z.string().trim().min(1).max(120),phone:z.string().trim().max(20),startsOn:z.iso.date(),endsOn:z.iso.date(),
    expectedTerms:fixedTermsSchema,creditReason:z.string().trim().min(5).max(500).nullable(),
}).strict();
export const fixedContractInputSchema=newMemberInput.refine(value=>value.endsOn>=value.startsOn,'End date must be on or after start date');
export const fixedRenewalInputSchema=newMemberInput.omit({name:true,phone:true}).extend({subscriberId:z.string().uuid()})
    .refine(value=>value.endsOn>=value.startsOn,'End date must be on or after start date');
export const fixedPurchaseInputSchema=z.union([fixedContractInputSchema,fixedRenewalInputSchema]);
export const fixedContractReceiptSchema=z.object({contractId:z.string().uuid(),subscriberId:z.string().uuid(),invoiceId:z.string().uuid(),
    key:z.string().uuid(),pricePaise:z.number().int().min(1).max(1000000000),planName:z.string(),meals:z.array(meal),
    startsOn:z.iso.date(),endsOn:z.iso.date(),policyVersion:z.literal('fixed-period-v1'),creditApproved:z.boolean(),replayed:z.boolean()});
