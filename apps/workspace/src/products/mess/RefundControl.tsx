import { useEffect,useRef,useState } from 'react'
import { useQuery,useQueryClient } from '@tanstack/react-query'
import { refundInputSchema,type RefundInput,type RefundCase,type RefundAction } from '@hospitalityos/contracts/member-refunds'
import { rupeesToPaise } from '@hospitalityos/contracts/collections'
import { useAuthStore } from '@/stores/authStore'
import OwnerSecurityGate from '@/platform/identity/OwnerSecurityGate'
import type { CreditInvoice } from './InvoiceLedger'
import { fetchRefunds,submitRefund,readRefundDraft,saveRefundDraft,refundDraftKey,RefundRejected } from './refundClient'

export default function RefundControl({invoice}:{invoice:CreditInvoice}) {
  const {user,organization,activeMess}=useAuthStore();const [open,setOpen]=useState(false)
  if(!user||!organization||activeMess?.id!==invoice.mess_id||!invoice.member_fixed_contracts)return null
  const close=()=>setOpen(false)
  const panel=<RefundPanel key={`${user.id}:${organization.id}:${invoice.id}`} invoice={invoice} close={close}/>
  return <><button type="button" className="btn-secondary" onClick={()=>setOpen(true)}>Refund review</button>
    {open&&<div className="modal-overlay">{organization.owner_id===user.id?<OwnerSecurityGate onClose={close}>{panel}</OwnerSecurityGate>:panel}</div>}</>
}
function RefundPanel({invoice,close}:{invoice:CreditInvoice;close:()=>void}) {
  const {user,organization,activeMess}=useAuthStore();const actor=user!.id,org=organization!.id,location=invoice.mess_id
  const owner=organization?.owner_id===actor,query=useQueryClient(),generation=useRef(0),inFlight=useRef(false)
  useEffect(()=>()=>{++generation.current},[])
  const current=(run:number)=>{const now=useAuthStore.getState();return generation.current===run&&now.isAuthenticated&&!now.isGuest
    &&now.user?.id===actor&&now.organization?.id===org&&now.activeMess?.id===location}
  const key=refundDraftKey(actor,org,invoice.id)
  const [restored]=useState(()=>{try{return {input:readRefundDraft(sessionStorage,key,invoice.id),error:''}}catch{return {input:null,error:'Saved refund unavailable. Reconcile recorded history before another decision.'}}})
  const [pending,setPending]=useState<RefundInput|null>(restored.input),[page,setPage]=useState(1)
  const [selection,setSelection]=useState<{row:RefundCase;action:RefundAction}|null>(null)
  const [amount,setAmount]=useState(''),[reason,setReason]=useState(''),[evidence,setEvidence]=useState('')
  const [method,setMethod]=useState<NonNullable<RefundInput['method']>>('upi'),[reference,setReference]=useState(''),[exception,setException]=useState('')
  const [occurred,setOccurred]=useState(''),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(restored.error),[notice,setNotice]=useState('')
  const records=useQuery({queryKey:['member-refunds',actor,org,location,invoice.id,page],queryFn:({signal})=>{
    const run=generation.current;return fetchRefunds(invoice.id,location,page,actor,()=>current(run),signal)
  }})
  const state=records.data,action=pending?.action??selection?.action??'request'
  const tender=['dispatch','return'].includes(action),needsEvidence=['dispatch','return','reconcile_failure','withdraw'].includes(action)
  async function save() {
    if(inFlight.current||restored.error||activeMess?.id!==location||!state)return
    const run=generation.current;inFlight.current=true;setBusy(true);setError('');setNotice('')
    try {
      const row=selection?.row
      const input=pending??refundInputSchema.parse({key:crypto.randomUUID(),invoiceId:invoice.id,refundId:row?.id??crypto.randomUUID(),action,
        amountPaise:row?.amountPaise??rupeesToPaise(amount),reason,expectedVersion:row?.version??null,
        expected:action==='approve'?Object.fromEntries(['billedPaise','paidPaise','creditPaise','returnedPaise','reservedPaise'].map(name=>[name,state.amounts[name as keyof typeof state.amounts]])):null,
        evidence:needsEvidence?evidence:null,method:tender?method:null,reference:tender?(reference.trim()||null):null,exceptionReason:tender?(exception.trim()||null):null,
        occurredAt:action==='return'&&occurred?new Date(occurred).toISOString():null,recipientConfirmed:action==='return'&&ack})
      if(!current(run))throw Error('Your account changed.')
      saveRefundDraft(sessionStorage,key,input);setPending(input)
      const receipt=await submitRefund(input,actor,()=>current(run))
      if(!current(run))return
      setNotice(`${receipt.replayed?'Verified saved':'Recorded'} ${receipt.status} at version ${receipt.version}. This action sends no money. Do not repeat an external return after a retry; reconcile its actual outcome.`)
      sessionStorage.removeItem(key);setPending(null);setSelection(null);setReason('');setEvidence('');setReference('');setException('');setAck(false)
      await Promise.all(['member-refunds','invoices','dashboard-analytics','closure-checklist'].map(name=>query.invalidateQueries({queryKey:[name]})))
    }catch(cause) {
      if(!current(run))return
      if(cause instanceof RefundRejected){try{sessionStorage.removeItem(key);setPending(null);setSelection(null)}catch{/* Keep an unremovable draft. */}void records.refetch()}
      setError(cause instanceof Error?cause.message:'Outcome unknown. Retry the saved refund decision.')
    }finally{inFlight.current=false;if(current(run))setBusy(false)}
  }
  function choose(row:RefundCase,next:RefundAction){setSelection({row,action:next});setReason('');setEvidence('');setReference('');setException('');setOccurred('');setAck(false);setNotice('')}
  return <section className="modal-panel hos-content" role="dialog" aria-modal="true" aria-labelledby="refund-review-title">
    <h2 id="refund-review-title">Member refund review</h2><p>{invoice.subscriber_name}</p>
    <p>For effectively cancelled fixed contracts with an approved fee credit. Requests do not reserve funds. Only the owner approves or records returns; bank/provider confirmation is not implied.</p>
    {records.isLoading&&<p role="status">Loading authoritative refund balances…</p>}{records.isError&&<p role="alert">Refund records unavailable. Verify setup and retry; no balance is assumed.</p>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {state&&<><p>Received ₹{(state.amounts.paidPaise/100).toFixed(2)} · Returned — staff recorded ₹{(state.amounts.returnedPaise/100).toFixed(2)} · Owed ₹{(state.amounts.memberCreditPaise/100).toFixed(2)} · Reserved ₹{(state.amounts.reservedPaise/100).toFixed(2)} · Available ₹{(state.amounts.availableRefundPaise/100).toFixed(2)}.</p>
      <p>{state.total} refund cases; page {page}. Balances include the whole invoice.</p>
      {state.cases.map(row=><div key={row.id} className="hos-panel"><strong>₹{(row.amountPaise/100).toFixed(2)} · {row.status}</strong><p>{row.reason} · version {row.version}</p>
        {owner&&!pending&&!selection&&<div className="hos-controls">
          {row.status==='requested'&&<><button onClick={()=>choose(row,'approve')}>Approve and reserve</button><button onClick={()=>choose(row,'reject')}>Reject request</button></>}
          {['requested','approved'].includes(row.status)&&<button onClick={()=>choose(row,'withdraw')}>Withdraw before attempt</button>}
          {row.status==='approved'&&<button onClick={()=>choose(row,'dispatch')}>Record manual attempt</button>}
          {row.status==='dispatched'&&<><button onClick={()=>choose(row,'return')}>Record actual returned money</button><button onClick={()=>choose(row,'reconcile_failure')}>Reconcile not returned</button></>}
        </div>}</div>)}
      <div className="hos-controls"><button disabled={page<=1||busy||!!pending} onClick={()=>setPage(value=>value-1)}>Previous cases</button><button disabled={page*25>=state.total||busy||!!pending} onClick={()=>setPage(value=>value+1)}>Next cases</button></div>
      {pending&&<p role="status">A saved {pending.action} decision must be retried unchanged or reconciled. Closing does not cancel it.</p>}
      <form className="hos-form" onSubmit={event=>{event.preventDefault();void save()}}>
        <h3>{pending?'Retry saved decision':selection?`${selection.action} refund`:'Request refund review'}</h3>
        <fieldset disabled={busy||!!pending||!!restored.error}>
          {!selection&&<label>Requested amount (₹)<input required inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}/></label>}
          <label>Reason<textarea required minLength={5} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></label>
          {needsEvidence&&<label>Evidence / reconciliation explanation<textarea required minLength={10} maxLength={500} value={evidence} onChange={event=>setEvidence(event.target.value)}/></label>}
          {tender&&<><label>Return tender<select value={method} onChange={event=>setMethod(event.target.value as typeof method)}><option value="cash">Cash</option><option value="upi">UPI — manual</option><option value="card">Card — manual</option><option value="bank_transfer">Bank transfer — manual</option></select></label>
            <label>External reference<input maxLength={100} value={reference} onChange={event=>setReference(event.target.value)} required={action==='return'&&method!=='cash'}/></label>
            <label>Cash/different-tender exception reason<textarea minLength={10} maxLength={500} value={exception} onChange={event=>setException(event.target.value)} required={action==='return'&&method==='cash'}/></label></>}
          {action==='return'&&<><label>Actual return time<input type="datetime-local" step="1" required value={occurred} onChange={event=>setOccurred(event.target.value)}/></label><label><input type="checkbox" required checked={ack} onChange={event=>setAck(event.target.checked)}/> I verified the recipient and received acknowledgment that these funds were actually returned.</label></>}
          {action==='withdraw'&&<p>Record evidence that no external return was attempted. After an attempt, use reconciliation instead.</p>}
          {action==='dispatch'&&<p>Save this attempt identity before any external manual transfer. This system does not send funds. If an attempt may already exist, reconcile before paying again.</p>}
        </fieldset>
        <button className="btn-primary" disabled={busy||!!restored.error||(!owner&&action!=='request')}>{busy?'Verifying…':pending?'Retry saved decision':action==='request'?'Submit review request':'Record owner decision'}</button>
        {selection&&!pending&&<button type="button" onClick={()=>setSelection(null)}>Cancel decision</button>}
      </form></>}
    <div className="hos-controls"><button type="button" disabled={busy} onClick={()=>void records.refetch()}>Refresh refund records</button><button type="button" disabled={busy} onClick={close}>Close</button></div>
  </section>
}
