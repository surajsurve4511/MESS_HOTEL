/** Shared fixed-period contracts. Author: Codex, 2026-10-05. */
import type {z} from 'zod';
export interface FixedTerms {name:string;pricePaise:number;meals:('breakfast'|'lunch'|'snacks'|'dinner')[]}
export interface FixedContractInput {key:string;messId:string;planId:string;name:string;phone:string;startsOn:string;endsOn:string;expectedTerms:FixedTerms;creditReason:string|null}
export interface FixedRenewalInput extends Omit<FixedContractInput,'name'|'phone'> {subscriberId:string}
export type FixedPurchaseInput=FixedContractInput|FixedRenewalInput;
export interface FixedContractReceipt {contractId:string;subscriberId:string;invoiceId:string;key:string;pricePaise:number;planName:string;meals:FixedTerms['meals'];startsOn:string;endsOn:string;policyVersion:'fixed-period-v1';creditApproved:boolean;replayed:boolean}
export const fixedTermsSchema:z.ZodType<FixedTerms>;
export const fixedContractInputSchema:z.ZodType<FixedContractInput>;
export const fixedRenewalInputSchema:z.ZodType<FixedRenewalInput>;
export const fixedPurchaseInputSchema:z.ZodType<FixedPurchaseInput>;
export const fixedContractReceiptSchema:z.ZodType<FixedContractReceipt>;
