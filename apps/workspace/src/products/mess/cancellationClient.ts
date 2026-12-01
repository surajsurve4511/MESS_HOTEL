import { API_BASE } from '../../lib/apiBase';
/** Retain owner cancellation requests across uncertain responses. Codex, 2026-10-06. */
import {cancellationInputSchema,cancellationReceiptSchema,cancellationMatches,type CancellationInput} from '@hospitalityos/contracts/cancellations'
export class CancellationRejected extends Error {}
/** Date-only India boundary; the database validates it again at commit time. */
export function indiaServiceDate(now=new Date()) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
  return ['year','month','day'].map(type=>parts.find(part=>part.type===type)?.value).join('-')
}
/** Isolate saved decisions by actor, organization and purchased contract. */
export function cancellationDraftKey(actor:string,org:string,contract:string) {return `hos:cancel:${actor}:${org}:${contract}`}
/** Corrupted/cross-contract storage is a reconciliation issue, never a reason to silently create a new key. */
export function readCancellationDraft(storage:Storage,key:string,contract:string):CancellationInput|null {
  const raw=storage.getItem(key);if(raw===null)return null
  const input=cancellationInputSchema.parse(JSON.parse(raw))
  if(input.contractId!==contract)throw Error('Saved request belongs to another contract.')
  return input
}
/** Persist validated input before sending any HTTP mutation. */
export function saveCancellationDraft(storage:Storage,key:string,input:CancellationInput) {
  storage.setItem(key,JSON.stringify(cancellationInputSchema.parse(input)))
}
/** Submit the retained request and verify the identity and decision in its receipt. */
export async function submitCancellation(input:CancellationInput,actor:string) {
  const validated=cancellationInputSchema.parse(input)
  const base=API_BASE
  const response=await fetch(`${base}/v1/mess/contracts/cancellations`,{method:'POST',headers:{'Content-Type':'application/json',
    Authorization:`Bearer ${localStorage.getItem('messmaster-token')??''}`},body:JSON.stringify(validated)})
  const value:unknown=await response.json()
  if(!response.ok)throwFailure(response.status,value)
  const receipt=cancellationReceiptSchema.parse((value as {data?:unknown})?.data)
  if(!cancellationMatches(receipt,validated,actor))throw Error('Cancellation response unverified. Retry the saved request.')
  return receipt
}
/** A known rollback releases editing; all other errors retain the original key. */
function throwFailure(status:number,value:unknown):never {
  const error=value as {error?:unknown;outcome?:unknown;code?:unknown}
  const message=typeof error?.error==='string'?error.error:'Outcome unknown. Retry the saved request.'
  if(status===409 && error?.outcome==='not_cancelled' && ['CANCELLATION_INPUT_INVALID','CANCELLATION_DATE_INVALID',
    'CANCELLATION_ATTENDANCE_CONFLICT','CONTRACT_ALREADY_CANCELLED','CANCELLATION_LOCATION_UNAVAILABLE'].includes(String(error.code)))throw new CancellationRejected(message)
  throw Error(message)
}
