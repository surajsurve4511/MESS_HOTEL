import { refundInputSchema,refundReceiptSchema,refundReadSchema,refundMatches,type RefundInput } from '@hospitalityos/contracts/member-refunds'
import { API_BASE } from '@/lib/apiBase'
import supabase from '@/lib/supabase'
export class RefundRejected extends Error {}
export const refundDraftKey=(actor:string,org:string,invoice:string)=>`hos:refund:${actor}:${org}:${invoice}`
export function readRefundDraft(storage:Storage,key:string,invoice:string):RefundInput|null {
  const raw=storage.getItem(key);if(raw===null)return null
  const value=refundInputSchema.parse(JSON.parse(raw));if(value.invoiceId!==invoice)throw Error('Saved refund belongs to another bill.')
  return value
}
/** Verify the saved payload before dispatch; storage failure cannot create an unrecoverable request. */
export function saveRefundDraft(storage:Storage,key:string,input:RefundInput) {
  const parsed=refundInputSchema.parse(input);storage.setItem(key,JSON.stringify(parsed))
  if(JSON.stringify(readRefundDraft(storage,key,input.invoiceId))!==JSON.stringify(parsed))throw Error('Refund draft could not be retained.')
}
async function credential(actor:string,current:()=>boolean) {
  const {data,error}=await supabase.auth.getSession()
  if(!current()||error||data.session?.user.id!==actor)throw Error('Your account changed. Reconcile the saved refund before retrying.')
  const identity=await supabase.auth.getUser(data.session.access_token)
  if(!current()||identity.error||identity.data.user?.id!==actor||!identity.data.user.email_confirmed_at)throw Error('Refund identity could not be verified.')
  return data.session.access_token
}
const known=['REFUND_INPUT_INVALID','REFUND_STATE_CONFLICT','REFUND_BALANCE_CHANGED','REFUND_EXCEEDS_AVAILABLE','REFUND_CANCELLED_CONTRACT_REQUIRED','BALANCE_REVIEW_REQUIRED']
async function transport(path:string,actor:string,current:()=>boolean,body?:RefundInput,signal?:AbortSignal) {
  const token=await credential(actor,current)
  if(signal?.aborted||!current())throw Error('Refund request is no longer current.')
  const response=await fetch(`${API_BASE}/billing${path}`,{method:body?'POST':'GET',cache:'no-store',signal,
    headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:body?JSON.stringify(body):undefined})
  const value=await response.json()
  if(!current()||signal?.aborted)throw Error('Refund result is no longer current.')
  if(!response.ok) {
    const message=typeof value?.error==='string'?value.error:'Refund outcome unknown. Retry the saved decision.'
    if(body&&response.status===409&&value?.outcome==='not_posted'&&known.includes(value?.code))throw new RefundRejected(message)
    throw Error(message)
  }
  return value?.data
}
export async function submitRefund(input:RefundInput,actor:string,current:()=>boolean) {
  const parsed=refundInputSchema.parse(input)
  const receipt=refundReceiptSchema.parse(await transport('/refunds/actions',actor,current,parsed))
  if(!refundMatches(receipt,parsed,actor))throw Error('Refund receipt unverified. Retry the original saved decision.')
  return receipt
}
export async function fetchRefunds(invoice:string,location:string,page:number,actor:string,current:()=>boolean,signal:AbortSignal) {
  const value=refundReadSchema.parse(await transport(`/refunds/${encodeURIComponent(invoice)}?page=${page}`,actor,current,undefined,signal))
  if(value.invoiceId!==invoice||value.locationId!==location||value.page!==page)throw Error('Refund scope could not be verified.')
  return value
}
