/** Owner-approved fee reductions after service has stopped. Codex, 2026-10-07. */
import {useRef,useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {useAuthStore} from '@/stores/authStore'
import {creditNoteInputSchema,adjustedInvoiceBalance,type CreditNoteInput,type AdjustedBalance} from '@hospitalityos/contracts/credit-notes'
import {rupeesToPaise} from '@hospitalityos/contracts/collections'
import {indiaServiceDate} from './cancellationClient'
import InvoiceLedger,{type CreditInvoice} from './InvoiceLedger'
import {creditNoteDraftKey,readCreditNoteDraft,saveCreditNoteDraft,submitCreditNote,CreditNoteRejected} from './creditNoteClient'
import OwnerSecurityGate from '@/platform/identity/OwnerSecurityGate'
/** The database checks this again under a lock; the UI explains when a new decision is available. */
function cancellationEffective(invoice:CreditInvoice) {
  const raw=invoice.member_fixed_contracts?.member_contract_cancellations
  const cancellation=Array.isArray(raw)?raw[0]:raw
  return !!cancellation?.effective_on&&cancellation.effective_on<=indiaServiceDate()
}
/** Always permit review of a saved request, even after the remaining adjustable fee reaches zero. */
export default function CreditNoteControl({invoice}:{invoice:CreditInvoice}) {
  const [open,setOpen]=useState(false);const {user,organization,activeMess}=useAuthStore()
  if(!user||organization?.owner_id!==user.id||activeMess?.id!==invoice.mess_id||!invoice.member_fixed_contracts)return null
  return <><button type="button" className="btn-secondary" onClick={()=>setOpen(true)}>Credit note / review</button>
    {open&&<div className="modal-overlay"><OwnerSecurityGate key={`${user.id}:${organization.id}:${invoice.id}`} onClose={()=>setOpen(false)}><CreditNoteModal invoice={invoice} onClose={()=>setOpen(false)}/></OwnerSecurityGate></div>}</>
}
/** Freeze an approved amount/snapshot across timeouts. No automatic proration or money movement. */
function CreditNoteModal({invoice,onClose}:{invoice:CreditInvoice;onClose:()=>void}) {
  const {user,organization}=useAuthStore();const query=useQueryClient();const inFlight=useRef(false)
  const key=creditNoteDraftKey(user?.id??'',organization?.id??'',invoice.id)
  const [restored]=useState(()=>{try{return {draft:readCreditNoteDraft(sessionStorage,key,invoice.id),error:''}}
    catch{return {draft:null,error:'Saved request unavailable or invalid. Reconcile this bill before another adjustment.'}}})
  const [pending,setPending]=useState<CreditNoteInput|null>(restored.draft)
  const [amount,setAmount]=useState(restored.draft?String(restored.draft.amountPaise/100):'');const [reason,setReason]=useState(restored.draft?.reason??'')
  const [busy,setBusy]=useState(false);const [error,setError]=useState(restored.error);const [success,setSuccess]=useState('')
  const blocked=!!restored.error||!user||organization?.owner_id!==user.id
  const unavailable=!pending&&(invoice.balanceReviewRequired||!cancellationEffective(invoice)||invoice.netBilledPaise==null||invoice.netBilledPaise<=0)
  const expected=pending?.expected??{billedPaise:invoice.billedPaise!,paidPaise:invoice.paidPaise!,creditPaise:invoice.creditPaise!}
  let preview:AdjustedBalance|null=null
  try {preview=adjustedInvoiceBalance(expected.billedPaise,expected.paidPaise,expected.creditPaise+(pending?.amountPaise??rupeesToPaise(amount)))}catch{/* Invalid amounts disable approval. */}
  async function save() {
    if(inFlight.current||blocked||unavailable||success||!preview||!user)return
    inFlight.current=true;setBusy(true);setError('')
    try {
      const input=pending??creditNoteInputSchema.parse({key:crypto.randomUUID(),invoiceId:invoice.id,amountPaise:rupeesToPaise(amount),reason,expected})
      saveCreditNoteDraft(sessionStorage,key,input);setPending(input)
      const receipt=await submitCreditNote(input,user.id)
      setSuccess(`Credit note ${receipt.replayed?'verified':'issued'}. Remaining at decision: ₹${(receipt.remainingPaise/100).toFixed(2)}. Owed back: ₹${(receipt.memberCreditPaise/100).toFixed(2)}. No money was returned.`)
      try{sessionStorage.removeItem(key)}catch{/* The retained request safely replays. */}
      await Promise.all(['invoices','dashboard-analytics','closure-checklist'].map(name=>query.invalidateQueries({queryKey:[name]})))
    }catch(cause) {
      if(cause instanceof CreditNoteRejected){try{sessionStorage.removeItem(key);setPending(null)}catch{/* Keep the original key if storage fails. */}void query.invalidateQueries({queryKey:['invoices']})}
      setError(cause instanceof Error?cause.message:'Outcome unknown. Retry the saved request.')
    }finally{inFlight.current=false;setBusy(false)}
  }
  return <section className="modal-panel hos-content" role="dialog" aria-modal="true" aria-labelledby="credit-note-title">
    <h2 id="credit-note-title">Owner credit note</h2><p>{invoice.subscriber_name}</p><InvoiceLedger invoice={invoice}/>
    <p>Reduce a cancelled contract's fee by an explicitly approved amount. No automatic proration, refund, service restoration or change to purchased terms. Posted credit notes cannot currently be reversed.</p>
    {!cancellationEffective(invoice)&&<p>First cancel service. A new credit note is available only once the cancellation date has arrived in India time.</p>}
    {error&&<p role="alert" className="hos-alert">{error}</p>}{success&&<p role="status" className="hos-notice">{success}</p>}
    {pending&&!success&&<p role="status">A decision is saved in this tab. Retry unchanged to verify it. Closing this form does not cancel the request.</p>}
    <form className="hos-form" onSubmit={event=>{event.preventDefault();void save()}}>
      <fieldset disabled={busy||blocked||unavailable||!!pending||!!success}>
        <label>Fee reduction (₹)<input required inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}/></label>
        <label>Owner's adjustment reason<textarea required minLength={5} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></label>
        <label><input type="checkbox" required/> I approve this fee reduction and any resulting amount owed back. This is not a refund receipt.</label>
      </fieldset>
      {preview&&<p>After this credit: charge ₹{(preview.netBilledPaise/100).toFixed(2)} · remaining due ₹{(preview.remainingPaise/100).toFixed(2)} · owed back ₹{(preview.memberCreditPaise/100).toFixed(2)} (not returned).</p>}
      <button className="btn-primary" disabled={busy||blocked||unavailable||!preview||!!success}>{success?'Credit note recorded':busy?'Verifying…':pending?'Retry saved request':'Issue credit note'}</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Close</button>
    </form></section>
}
