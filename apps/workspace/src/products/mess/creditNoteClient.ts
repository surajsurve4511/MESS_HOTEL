import { API_BASE } from '../../lib/apiBase';
/** Retained credit-note requests; a timeout never authorizes a second adjustment. Codex, 2026-10-07. */
import {creditNoteInputSchema,creditNoteReceiptSchema,creditNoteMatches,type CreditNoteInput} from '@hospitalityos/contracts/credit-notes'
export class CreditNoteRejected extends Error {}
/** Keep this decision separate from receipts, cancellations and other operators. */
export function creditNoteDraftKey(actor:string,org:string,invoice:string) {return `hos:credit-note:${actor}:${org}:${invoice}`}
/** Corruption or cross-invoice storage requires reconciliation, not a replacement request. */
export function readCreditNoteDraft(storage:Storage,key:string,invoice:string):CreditNoteInput|null {
  const raw=storage.getItem(key);if(raw===null)return null
  const input=creditNoteInputSchema.parse(JSON.parse(raw));if(input.invoiceId!==invoice)throw Error('Saved request belongs to another bill.')
  return input
}
/** Save validated fields before the first network call. */
export function saveCreditNoteDraft(storage:Storage,key:string,input:CreditNoteInput) {storage.setItem(key,JSON.stringify(creditNoteInputSchema.parse(input)))}
/** Submit the exact approved snapshot and verify its resulting ledger amounts. */
export async function submitCreditNote(input:CreditNoteInput,actor:string) {
  const body=creditNoteInputSchema.parse(input)
  const base=API_BASE
  const response=await fetch(`${base}/v1/mess/contracts/credit-notes`,{method:'POST',headers:{'Content-Type':'application/json',
    Authorization:`Bearer ${localStorage.getItem('messmaster-token')??''}`},body:JSON.stringify(body)})
  const value:unknown=await response.json();if(!response.ok)throwFailure(response.status,value)
  const receipt=creditNoteReceiptSchema.parse((value as {data?:unknown})?.data)
  if(!creditNoteMatches(receipt,body,actor))throw Error('Credit-note response unverified. Retry unchanged.')
  return receipt
}
/** Only explicit known rollback permits a newly reviewed request. */
function throwFailure(status:number,value:unknown):never {
  const error=value as {error?:unknown;code?:unknown;outcome?:unknown}
  const message=typeof error?.error==='string'?error.error:'Outcome unknown. Retry the saved request.'
  if(status===409&&error?.outcome==='not_issued'&&['CREDIT_INPUT_INVALID','CREDIT_BALANCE_CHANGED','CREDIT_EXCEEDS_BILL',
    'EFFECTIVE_CANCELLATION_REQUIRED','CREDIT_LOCATION_UNAVAILABLE','CREDIT_BILL_UNAVAILABLE','BALANCE_REVIEW_REQUIRED'].includes(String(error.code)))throw new CreditNoteRejected(message)
  throw Error(message)
}
