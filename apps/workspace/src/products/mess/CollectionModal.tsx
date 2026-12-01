/** Single manual receipt form shared by legacy and current billing views. Codex, 2026-10-03. */
import {useRef,useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {useAuthStore} from '@/stores/authStore'
import {collectionInputSchema,rupeesToPaise,type CollectionInput} from '@hospitalityos/contracts/collections'
import {CollectionRejected,collectionStorageKey,readCollectionDraft,saveCollectionDraft,submitCollection} from './collectionClient'

export interface CollectionInvoice {id:string;subscriber_name?:string;remainingPaise?:number|null;balanceReviewRequired?:boolean}
export default function CollectionModal({invoice,onClose}:{invoice:CollectionInvoice;onClose:()=>void}) {
  const {user,organization}=useAuthStore();const client=useQueryClient();const inFlight=useRef(false)
  const storageKey=collectionStorageKey(user?.id??'',organization?.id??'',invoice.id)
  const [restored]=useState(()=>{try{const draft=readCollectionDraft(sessionStorage,storageKey);if(draft&&draft.invoiceId!==invoice.id)throw new Error('Mismatched draft');return {draft,error:''}}catch{return {draft:null,error:'Pending collection storage is unavailable or invalid. Do not collect again; review the earlier receipt.'}}})
  const [pending,setPending]=useState<CollectionInput|null>(restored.draft)
  const [amount,setAmount]=useState(String((restored.draft?.amountPaise ?? invoice.remainingPaise ?? 0)/100))
  const [method,setMethod]=useState<CollectionInput['method']>(restored.draft?.method??'cash')
  const [reference,setReference]=useState(restored.draft?.reference??'')
  const [busy,setBusy]=useState(false);const [error,setError]=useState(restored.error);const [success,setSuccess]=useState('');const [receiptRemaining,setReceiptRemaining]=useState<number|null>(null)
  const blocked=!!restored.error || !user || !organization || (!pending && (invoice.balanceReviewRequired || invoice.remainingPaise==null || invoice.remainingPaise<=0))
  async function collect() {
    if(inFlight.current || blocked || success)return
    inFlight.current=true;setBusy(true);setError('')
    try {
      const draft=pending??collectionInputSchema.parse({invoiceId:invoice.id,key:crypto.randomUUID(),amountPaise:rupeesToPaise(amount),method,reference:reference.trim()||null})
      saveCollectionDraft(sessionStorage,storageKey,draft);setPending(draft)
      const receipt=await submitCollection(draft)
      // Verify and show success even if storage cleanup fails; never offer another submit here.
      setReceiptRemaining(receipt.remainingPaise)
      setSuccess(`Receipt recorded${receipt.replayed?' (verified retry)':''}. Remaining at receipt: ₹${(receipt.remainingPaise/100).toFixed(2)}.`)
      try{sessionStorage.removeItem(storageKey)}catch{/* Saved key can still be replayed safely. */}
      await client.invalidateQueries({queryKey:['invoices']})
      await client.invalidateQueries({queryKey:['subscribers']})
      await client.invalidateQueries({queryKey:['attendance-grid']})
      await client.invalidateQueries({queryKey:['dashboard-analytics']})
    } catch(cause) {
      if(cause instanceof CollectionRejected) {try{sessionStorage.removeItem(storageKey);setPending(null)}catch{/* Keep the same draft if cleanup is unavailable. */}}
      setError(cause instanceof Error?cause.message:'Outcome unknown. Retry the same request.')
    } finally {inFlight.current=false;setBusy(false)}
  }
  return <div className="modal-overlay"><section className="modal-panel hos-content" role="dialog" aria-modal="true" aria-labelledby="collection-title"><h2 id="collection-title">Record a received collection</h2><p>{invoice.subscriber_name} · {receiptRemaining==null?'Remaining':'Remaining at receipt'}: {(receiptRemaining??invoice.remainingPaise)==null?'Needs review':`₹${((receiptRemaining??invoice.remainingPaise)!/100).toFixed(2)}`} </p>
    <p>Record money actually received. This is a staff-recorded receipt, not bank verification.</p>
    {!pending && invoice.remainingPaise===0 && <p role="status">This invoice has no remaining amount to collect.</p>}
    {pending && !success && <p role="status">An unresolved request is saved in this browser tab. Retry it unchanged; do not take payment again. Closing this form does not cancel the request.</p>}
    {error && <p className="hos-alert" role="alert">{error}</p>}{success && <p className="hos-notice" role="status">{success}</p>}
    <form className="hos-form" onSubmit={event=>{event.preventDefault();void collect()}}><fieldset disabled={busy||!!pending||!!success||!!blocked}><label>Amount received (₹)<input inputMode="decimal" required value={amount} onChange={event=>setAmount(event.target.value)}/></label><label>Method<select value={method} onChange={event=>setMethod(event.target.value as CollectionInput['method'])}><option value="cash">Cash</option><option value="upi">UPI received</option><option value="card">Card received</option><option value="bank_transfer">Bank transfer received</option></select></label><label>Payment reference<input maxLength={100} required={method!=='cash'} value={reference} onChange={event=>setReference(event.target.value)}/></label></fieldset><button className="btn-primary" disabled={busy||!!blocked||!!success}>{success?'Receipt recorded':busy?'Verifying receipt…':pending?'Retry saved request':'Confirm received collection'}</button><button className="btn-secondary" type="button" disabled={busy} onClick={onClose}>Close</button></form>
  </section></div>
}
