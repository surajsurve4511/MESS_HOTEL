/** Shared fixed-pilot TypeScript response types. Codex, 2026-10-16. */
import {z} from 'zod';
import type {RefundAmounts} from './memberRefunds.js';
export interface MealSession {id:string;org_id:string;mess_id:string;service_date:string;meal_type:string;opens_at:string;cutoff_at:string;closes_at:string;closed_at:string|null;late_capacity:number;preparation_members:string[]|null;frozen_at:string|null}
export interface MealSessionCounts extends MealSession {preparationQuantity:number|null;redeemedCount:number;lateCount:number;participation:{subscriber_id:string;participating:boolean;created_at:string}[]}
export interface MealRedemption {id:string;sessionId:string;subscriberId:string;key:string;late:boolean;lateReason:string|null;replayed:boolean;alreadyRedeemed:boolean;redeemedAt:string}
export interface MealParticipation {id:string;session_id:string;subscriber_id:string;actor_id:string;request_key:string;participating:boolean;created_at:string}
export interface StatementContract {id:string;planName:string;startsOn:string;endsOn:string;pricePaise:number;invoiceId:string;meals:string[];creditReason:string|null;amounts:RefundAmounts;cancellations:{effective_on:string;reason:string}[];collections:{id:string;amountPaise:number;method:string;reference:string|null;recordedAt:string}[];creditNotes:{id:string;amountPaise:number;reason:string;createdAt:string}[];refunds:{id:string;amountPaise:number;reason:string;status:string;version:number}[]}
export interface FixedMemberStatement {memberId:string;locationId:string;generatedAt:string;page:number;pageSize:25;total:number;contracts:StatementContract[]}
export const mealSessionSchema:z.ZodType<MealSession>;
export const mealSessionsSchema:z.ZodType<MealSessionCounts[]>;
export const mealRedemptionSchema:z.ZodType<MealRedemption>;
export const mealParticipationSchema:z.ZodType<MealParticipation>;
export const fixedStatementSchema:z.ZodType<FixedMemberStatement>;
