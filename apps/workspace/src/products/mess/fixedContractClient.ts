import { API_BASE } from '../../lib/apiBase';
/** Saved fixed-contract requests; no new key after an uncertain outcome. Codex, 2026-10-05. */
import {fixedPurchaseInputSchema,fixedContractReceiptSchema,type FixedPurchaseInput} from '@hospitalityos/contracts/fixed-contracts'
export class FixedContractRejected extends Error {}
/** Identity/site-scoped tab storage persists retries over a refresh, not across devices. */
export function fixedDraftKey(user:string,org:string,site:string,member?:string) {return `hos:fixed-contract:${user}:${org}:${site}${member?`:renew:${member}`:''}`}
/** Return a validated saved request or throw; corrupted storage must never silently reset a key. */
export function readFixedDraft(storage:Storage,key:string):FixedPurchaseInput|null {
  const raw=storage.getItem(key);return raw===null?null:fixedPurchaseInputSchema.parse(JSON.parse(raw))
}
/** Save the full validated request before the first HTTP attempt. */
export function saveFixedDraft(storage:Storage,key:string,input:FixedPurchaseInput) {
  storage.setItem(key,JSON.stringify(fixedPurchaseInputSchema.parse(input)))
}
/** Submit and check the immutable terms, never accepting a mismatched receipt as success. */
export async function submitFixedContract(input:FixedPurchaseInput) {
  const validated=fixedPurchaseInputSchema.parse(input)
  const base=API_BASE
  const path='subscriberId' in validated?'/renewals':''
  const response=await fetch(`${base}/v1/mess/contracts${path}`,{method:'POST',headers:{'Content-Type':'application/json',
    Authorization:`Bearer ${localStorage.getItem('messmaster-token')??''}`},body:JSON.stringify(validated)})
  const value:unknown=await response.json()
  if(!response.ok)throwFixedFailure(response.status,value)
  const receipt=fixedContractReceiptSchema.parse((value as {data?:unknown})?.data)
  if(('subscriberId' in input && receipt.subscriberId!==input.subscriberId) || receipt.key!==input.key || receipt.pricePaise!==input.expectedTerms.pricePaise || receipt.startsOn!==input.startsOn
    || receipt.endsOn!==input.endsOn || receipt.planName!==input.expectedTerms.name || receipt.creditApproved!==(input.creditReason!==null)
    || JSON.stringify(receipt.meals)!==JSON.stringify(input.expectedTerms.meals))throw Error('Contract response unverified. Retry the saved request.')
  return receipt
}
/** Only an explicit known rollback allows the user to edit the saved request. */
function throwFixedFailure(status:number,value:unknown):never {
  const error=value as {error?:unknown;outcome?:unknown;code?:unknown}
  const message=typeof error?.error==='string'?error.error:'Outcome unknown. Retry the saved request.'
  if(status===409 && error.outcome==='not_created' && ['PLAN_CHANGED','FIXED_PLAN_REQUIRED','LOCATION_NOT_ACTIVE','CONTRACT_INPUT_INVALID','CONTRACT_PERIOD_OVERLAP','RENEWAL_MEMBER_REQUIRED'].includes(String(error.code)))
    throw new FixedContractRejected(message)
  throw Error(message)
}
