/** Fixed-pilot verified response contracts. Codex, 2026-10-16. */
import {z} from 'zod';
import {refundAmountsSchema} from './memberRefunds.js';
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const instant=z.iso.datetime({offset:true});
export const mealSessionSchema=z.object({id:z.uuid(),org_id:z.uuid(),mess_id:z.uuid(),service_date:z.iso.date(),
 meal_type:z.enum(['breakfast','lunch','snacks','dinner']),opens_at:instant,cutoff_at:instant,closes_at:instant,closed_at:instant.nullable(),
 late_capacity:count,preparation_members:z.array(z.uuid()).nullable(),frozen_at:instant.nullable()}).passthrough();
export const mealSessionsSchema=z.array(mealSessionSchema.extend({preparationQuantity:count.nullable(),redeemedCount:count,lateCount:count,participation:z.array(z.object({subscriber_id:z.uuid(),participating:z.boolean(),created_at:instant}).passthrough())}));
export const mealRedemptionSchema=z.object({id:z.uuid(),sessionId:z.uuid(),subscriberId:z.uuid(),key:z.uuid(),late:z.boolean(),
 lateReason:z.string().nullable(),replayed:z.boolean(),alreadyRedeemed:z.boolean(),redeemedAt:instant}).strict();
export const mealParticipationSchema=z.object({id:z.uuid(),session_id:z.uuid(),subscriber_id:z.uuid(),actor_id:z.uuid(),
 request_key:z.uuid(),participating:z.boolean(),created_at:instant}).passthrough();
export const fixedStatementSchema=z.object({memberId:z.uuid(),locationId:z.uuid(),generatedAt:instant,page:count.min(1),pageSize:z.literal(25),total:count,
 contracts:z.array(z.object({id:z.uuid(),planName:z.string(),startsOn:z.iso.date(),endsOn:z.iso.date(),pricePaise:count,invoiceId:z.uuid(),meals:z.array(z.string()),creditReason:z.string().nullable(),amounts:refundAmountsSchema,
 cancellations:z.array(z.object({effective_on:z.iso.date(),reason:z.string()}).passthrough()),
 collections:z.array(z.object({id:z.uuid(),amountPaise:count,method:z.string(),reference:z.string().nullable(),recordedAt:instant})),
 creditNotes:z.array(z.object({id:z.uuid(),amountPaise:count,reason:z.string(),createdAt:instant})),
 refunds:z.array(z.object({id:z.uuid(),amountPaise:count,reason:z.string(),status:z.enum(['requested','approved','rejected','withdrawn','dispatched','returned','failed_reconciled']),version:count.min(1)}))
 }).strict()).max(25)}).strict();
