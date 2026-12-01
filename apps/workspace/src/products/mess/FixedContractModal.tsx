/** New fixed-period membership purchase, retaining uncertain requests. Codex, 2026-10-05. */
import {useRef,useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {useAuthStore} from '@/stores/authStore'
import {fixedPurchaseInputSchema,fixedTermsSchema,type FixedPurchaseInput} from '@hospitalityos/contracts/fixed-contracts'
import {rupeesToPaise} from '@hospitalityos/contracts/collections'
import {fixedDraftKey,readFixedDraft,saveFixedDraft,submitFixedContract,FixedContractRejected} from './fixedContractClient'
import './forms.css'
interface Plan {id:string;name:string;price_monthly:string|number;price_per_meal:string|number;absence_credit:boolean;meals_included:unknown}
interface RenewalMember {id:string;name:string;lastEndsOn:string}
/** Offer the next inclusive service day; invalid/beyond-range dates require manual review. */
function nextServiceDay(date?:string) {
  if(!date)return ''
  try{const next=new Date(`${date}T00:00:00Z`);next.setUTCDate(next.getUTCDate()+1);return next.toISOString().slice(0,10).match(/^\d{4}-\d{2}-\d{2}$/)?.[0]??''}catch{return ''}
}
/** Reject incompatible legacy templates rather than silently stripping their purchased rules. */
function termsFor(plan:Plan) {
  if(plan.absence_credit!==false || Number(plan.price_per_meal)!==0)return null
  try {return fixedTermsSchema.parse({name:plan.name,pricePaise:rupeesToPaise(plan.price_monthly),meals:plan.meals_included})}catch{return null}
}
/** Render purchase fields and the saved-retry state; DB remains authority for all terms/roles. */
export default function FixedContractModal({messId,plans,onClose,member}:{messId:string;plans:Plan[];onClose:()=>void;member?:RenewalMember}) {
  const {user,organization}=useAuthStore();const query=useQueryClient();const inFlight=useRef(false)
  const key=fixedDraftKey(user?.id??'',organization?.id??'',messId,member?.id)
  const [restored]=useState(()=>{try{const draft=readFixedDraft(sessionStorage,key);if(draft&&(draft.messId!==messId||('subscriberId' in draft?draft.subscriberId:undefined)!==member?.id))throw Error();return {draft,error:''}}
    catch{return {draft:null,error:'Saved request unavailable or invalid. Review earlier contracts before creating another.'}}})
  const [pending,setPending]=useState<FixedPurchaseInput|null>(restored.draft)
  const identity=restored.draft&&'name' in restored.draft?restored.draft:null
  const [form,setForm]=useState({name:identity?.name??'',phone:identity?.phone??'',planId:restored.draft?.planId??'',
    startsOn:restored.draft?.startsOn??nextServiceDay(member?.lastEndsOn),endsOn:restored.draft?.endsOn??'',creditReason:restored.draft?.creditReason??'',credit:!!restored.draft?.creditReason})
  const [busy,setBusy]=useState(false);const [error,setError]=useState(restored.error);const [success,setSuccess]=useState('')
  const choices=plans.flatMap(plan=>{const terms=termsFor(plan);return terms?[{id:plan.id,terms}]:[]})
  const selected=choices.find(plan=>plan.id===form.planId);const terms=pending?.expectedTerms??selected?.terms
  const blocked=!!restored.error||!user||!organization
  async function save() {
    if(inFlight.current||blocked||success)return
    inFlight.current=true;setBusy(true);setError('')
    try {
      const input=pending??fixedPurchaseInputSchema.parse({key:crypto.randomUUID(),messId,planId:form.planId,...(member?{subscriberId:member.id}:{name:form.name,phone:form.phone}),
        startsOn:form.startsOn,endsOn:form.endsOn,expectedTerms:terms,creditReason:form.credit?form.creditReason:null})
      saveFixedDraft(sessionStorage,key,input);setPending(input)
      const receipt=await submitFixedContract(input)
      setSuccess(`Contract and bill ${receipt.replayed?'verified from the saved request':'created'}. ${receipt.creditApproved?'Credit approval was recorded.':'This period requires full collection before access.'} Check Dues for current balances; older bills remain separate.`)
      try{sessionStorage.removeItem(key)}catch{/* Replaying an uncleared key remains safe. */}
      await Promise.all([query.invalidateQueries({queryKey:['subscribers']}),query.invalidateQueries({queryKey:['invoices']})])
    } catch(cause) {
      if(cause instanceof FixedContractRejected){try{sessionStorage.removeItem(key);setPending(null)}catch{/* Retain the original key. */}void query.invalidateQueries({queryKey:['plans']})}
      setError(cause instanceof Error?cause.message:'Outcome unknown. Retry the saved request.')
    } finally {inFlight.current=false;setBusy(false)}
  }
  return <div className="modal-overlay"><section className="modal-panel mess-fixed-contract" role="dialog" aria-modal="true" aria-labelledby="fixed-contract-title">
    <header className="modal-header"><h2 id="fixed-contract-title">{member?'Renew fixed-period membership':'New fixed-period member'}</h2></header>
    <form onSubmit={event=>{event.preventDefault();void save()}}>
    <div className="modal-body">
    <p>One fixed fee for the dates below. Skips do not refund fees or extend validity. Legacy memberships are not converted.</p>
    {member&&<p>Renewing {member.name} on the same member record. Latest purchased end: {member.lastEndsOn}. Older unpaid bills remain due; this renewal does not settle them.</p>}
    {error&&<p role="alert" className="hos-alert">{error}</p>}{success&&<p role="status" className="hos-notice">{success}</p>}
    {pending&&!success&&<p role="status">A request is saved in this tab. Retry unchanged; closing this form does not cancel it.</p>}
    {!choices.length&&!pending&&<p>Create a fixed-fee plan with a positive price, no per-meal billing and no automatic absence credits first.</p>}
      <fieldset className="mess-field-grid mess-contract-fields" disabled={busy||!!pending||!!success||blocked}>
        {!member&&<><label>Member name<input className="input-field" required maxLength={120} value={form.name} onChange={event=>setForm({...form,name:event.target.value})}/></label>
        <label>Phone (optional)<input className="input-field" maxLength={20} value={form.phone} onChange={event=>setForm({...form,phone:event.target.value})}/></label></>}
        <label>Fixed-fee template<select className="input-field" required value={form.planId} onChange={event=>setForm({...form,planId:event.target.value})}><option value="">Choose a plan</option>{choices.map(plan=><option key={plan.id} value={plan.id}>{plan.terms.name} — ₹{(plan.terms.pricePaise/100).toFixed(2)}</option>)}</select></label>
        <label>First service date<input className="input-field" type="date" required min={nextServiceDay(member?.lastEndsOn)} value={form.startsOn} onChange={event=>setForm({...form,startsOn:event.target.value})}/></label>
        <label>Last service date (inclusive)<input className="input-field" type="date" required min={form.startsOn} value={form.endsOn} onChange={event=>setForm({...form,endsOn:event.target.value})}/></label>
        <label className="mess-checkbox"><input type="checkbox" checked={form.credit} onChange={event=>setForm({...form,credit:event.target.checked})}/> Approve access before full payment as this location's owner/manager</label>
        {form.credit&&<label>Credit approval reason<input className="input-field" required minLength={5} maxLength={500} value={form.creditReason} onChange={event=>setForm({...form,creditReason:event.target.value})}/></label>}
        <label className="mess-checkbox"><input type="checkbox" required/> I confirm the full fixed fee and dates were agreed with the member. No automatic proration.</label>
      </fieldset>
      {terms&&<p>Agreed fee: ₹{(terms.pricePaise/100).toFixed(2)} · {terms.meals.join(', ')} · fixed-period-v1. Credit approval never records a payment.</p>}
    </div>
    <footer className="modal-footer mess-form-actions">
      <button className="btn-primary" disabled={busy||blocked||!!success||(!pending&&!selected)}>{success?'Contract recorded':busy?'Verifying…':pending?'Retry saved request':member?'Confirm renewal and bill':'Create contract and bill'}</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Close</button>
    </footer></form></section></div>
}
