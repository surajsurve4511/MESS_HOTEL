/** Owner cancellation confirmation with retained, identity-scoped retries. Codex, 2026-10-06. */
import {useRef,useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {useAuthStore} from '@/stores/authStore'
import {cancellationInputSchema,type CancellationInput} from '@hospitalityos/contracts/cancellations'
import {type ContractHistoryEntry} from './FixedContractHistory'
import { cancellationOf } from './contractHistory'
import {cancellationDraftKey,readCancellationDraft,saveCancellationDraft,submitCancellation,CancellationRejected,indiaServiceDate} from './cancellationClient'
import OwnerSecurityGate from '@/platform/identity/OwnerSecurityGate'
/** Never describe cancellation as a debt waiver, refund or deletion. */
export default function CancellationModal({contract,onClose}:{contract:ContractHistoryEntry;onClose:()=>void}) {
  return <div className="modal-overlay"><OwnerSecurityGate onClose={onClose}><VerifiedCancellationModal contract={contract} onClose={onClose}/></OwnerSecurityGate></div>
}
function VerifiedCancellationModal({contract,onClose}:{contract:ContractHistoryEntry;onClose:()=>void}) {
  const {user,organization}=useAuthStore();const query=useQueryClient();const inFlight=useRef(false)
  const key=cancellationDraftKey(user?.id??'',organization?.id??'',contract.id)
  const [restored]=useState(()=>{try{return {draft:readCancellationDraft(sessionStorage,key,contract.id),error:''}}
    catch{return {draft:null,error:'Saved request unavailable or invalid. Reconcile contract history before another cancellation.'}}})
  const [pending,setPending]=useState<CancellationInput|null>(restored.draft)
  const earliest=[indiaServiceDate(),contract.starts_on].sort().at(-1)!
  const [date,setDate]=useState(restored.draft?.effectiveOn??earliest);const [reason,setReason]=useState(restored.draft?.reason??'')
  const [busy,setBusy]=useState(false);const [error,setError]=useState(restored.error);const [success,setSuccess]=useState('')
  const existing=cancellationOf(contract)
  const blocked=!!restored.error||!user||organization?.owner_id!==user.id
  const unavailable=!pending&&(!!existing||earliest>contract.ends_on)
  async function save() {
    if(inFlight.current||blocked||unavailable||success||!user)return
    inFlight.current=true;setBusy(true);setError('')
    try {
      const input=pending??cancellationInputSchema.parse({key:crypto.randomUUID(),contractId:contract.id,effectiveOn:date,reason})
      saveCancellationDraft(sessionStorage,key,input);setPending(input)
      const receipt=await submitCancellation(input,user.id)
      setSuccess(`Cancellation ${receipt.replayed?'verified':'recorded'}: no service from ${receipt.effectiveOn}. The bill and receipts are unchanged. No money was refunded.`)
      try{sessionStorage.removeItem(key)}catch{/* A retained request safely replays. */}
      await Promise.all(['subscribers','attendance-grid','dashboard-analytics'].map(name=>query.invalidateQueries({queryKey:[name]})))
    }catch(cause) {
      if(cause instanceof CancellationRejected){try{sessionStorage.removeItem(key);setPending(null)}catch{/* Do not replace an unremovable saved request. */}void query.invalidateQueries({queryKey:['subscribers']})}
      setError(cause instanceof Error?cause.message:'Outcome unknown. Retry the saved request.')
    }finally{inFlight.current=false;setBusy(false)}
  }
  return <section className="modal-panel hos-content" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
    <h2 id="cancel-title">Cancel contract service</h2><p>{contract.plan_name} · {contract.starts_on} to {contract.ends_on} · ₹{(contract.price_paise/100).toFixed(2)}</p>
    <p>Owner only. Stop service from a chosen date; do not erase purchased terms, attendance, bills or collections. No automatic fee reduction, refund or validity extension. Other purchased periods are unaffected.</p>
    <p>This decision cannot currently be undone. Renewal still starts after the original purchased end date.</p>
    {existing&&<p>Recorded cancellation: {existing.effective_on}. Reason: {existing.reason}. Recorded at {existing.created_at}; owner ID {existing.actor_id}.</p>}
    {error&&<p role="alert" className="hos-alert">{error}</p>}{success&&<p role="status" className="hos-notice">{success}</p>}
    {pending&&!success&&<p role="status">Request saved in this tab. Retry unchanged to verify its outcome; closing the form does not cancel the request.</p>}
    {unavailable&&!existing&&<p>This period has ended. Retrospective cancellation is not available.</p>}
    <form className="hos-form" onSubmit={event=>{event.preventDefault();void save()}}>
      <fieldset disabled={busy||blocked||unavailable||!!pending||!!success}>
        <label>First day without service (India time)<input type="date" required min={earliest} max={contract.ends_on} value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label>Cancellation reason<textarea required minLength={5} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></label>
        <label><input type="checkbox" required/> I confirm the service cancellation with the member. The bill remains due unless separately adjusted; this does not record a refund.</label>
      </fieldset>
      <button className="btn-primary" disabled={busy||blocked||unavailable||!!success}>{success?'Cancellation recorded':busy?'Verifying…':pending?'Retry saved request':'Confirm service cancellation'}</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Close</button>
    </form></section>
}
