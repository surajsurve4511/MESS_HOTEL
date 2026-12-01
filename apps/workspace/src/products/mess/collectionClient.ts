import { API_BASE } from '../../lib/apiBase';
/** Persist an unresolved request before sending; a lost reply is not a failed receipt. Codex, 2026-10-03. */
import {collectionInputSchema,collectionReceiptSchema,type CollectionInput} from '@hospitalityos/contracts/collections'

export class CollectionRejected extends Error {}
/** Receipt retries use exact stored payloads, scoped to identity/business/invoice. */
export function collectionStorageKey(user:string,org:string,invoice:string) { return `hos:collection:${user}:${org}:${invoice}` }
export function readCollectionDraft(storage:Storage,key:string):CollectionInput|null {
  const value=storage.getItem(key);return value===null ? null : collectionInputSchema.parse(JSON.parse(value))
}
export function saveCollectionDraft(storage:Storage,key:string,draft:CollectionInput) {
  storage.setItem(key,JSON.stringify(collectionInputSchema.parse(draft)))
}
/** Only explicit transaction rollback responses permit changing the pending request. */
export async function submitCollection(draft:CollectionInput) {
  const base=API_BASE
  const response=await fetch(`${base}/billing/pay`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${localStorage.getItem('messmaster-token') ?? ''}`},body:JSON.stringify(draft)})
  const value:unknown=await response.json()
  if(!response.ok) {
    const error=value as {error?:unknown;code?:unknown;outcome?:unknown}
    const message=typeof error?.error==='string' ? error.error:'Collection outcome is unknown. Retry this request.'
    if(response.status===409 && error.outcome==='not_recorded' && ['AMOUNT_EXCEEDS_BALANCE','BALANCE_REVIEW_REQUIRED','INVOICE_NOT_COLLECTIBLE','REFERENCE_REQUIRED'].includes(String(error.code))) throw new CollectionRejected(message)
    throw new Error(message)
  }
  const receipt=collectionReceiptSchema.parse((value as {data?:unknown})?.data)
  if(receipt.key!==draft.key || receipt.invoiceId!==draft.invoiceId || receipt.amountPaise!==draft.amountPaise) throw new Error('Receipt could not be verified. Retry the same request.')
  return receipt
}
