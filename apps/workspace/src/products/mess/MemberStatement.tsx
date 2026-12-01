/** Staff-assisted statement with explicit ledger failures and paging. Codex, 2026-10-16. */
import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {fixedPilotApi} from './fixedPilotApi'
import {useAuthStore} from '@/stores/authStore'
const money=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paise/100)
/** Reads immutable terms and reconciled balances under manager authority. */
export default function MemberStatement({memberId}:{memberId:string}) {
 const [open,setOpen]=useState(false)
 const [page,setPage]=useState(1)
 const {user,organization,activeMess}=useAuthStore()
 const query=useQuery({queryKey:['member-statement',user?.id,organization?.id,activeMess?.id,memberId,page],queryFn:()=>fixedPilotApi.statement(memberId,page),enabled:open})
 return <section><button className="btn-secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>Member statement</button>
 {open&&<div aria-live="polite">
 {query.isLoading&&<p>Loading statement…</p>}
 {query.isError&&<p role="alert">Statement unavailable. {query.error.message}</p>}
 {query.data&&<><p>Statement as of {new Date(query.data.generatedAt).toLocaleString()}</p>
 {query.data.contracts.map(c=><article key={c.id}>
 <h4>{c.planName}: {c.startsOn} – {c.endsOn}</h4><p>Billed {money(c.pricePaise)} · Collected {money(c.amounts.paidPaise)} · Fee credits {money(c.amounts.creditPaise)} · Due {money(c.amounts.remainingPaise)} · Member credit {money(c.amounts.memberCreditPaise)} · Returned {money(c.amounts.returnedPaise)}</p>
 {c.cancellations.map(x=><p key={x.effective_on}>Cancelled from {x.effective_on}: {x.reason}</p>)}
 <ul>{c.collections.map(x=><li key={x.id}>Collection {money(x.amountPaise)} via {x.method}{x.reference?` · ${x.reference}`:''} · {new Date(x.recordedAt).toLocaleString()}</li>)}
 {c.creditNotes.map(x=><li key={x.id}>Fee credit {money(x.amountPaise)}: {x.reason}</li>)}
 {c.refunds.map(x=><li key={x.id}>Refund {money(x.amountPaise)} · {x.status}: {x.reason}</li>)}</ul>
 </article>)}
 <button className="btn-secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
 <span> Page {page} </span><button className="btn-secondary" disabled={page*query.data.pageSize>=query.data.total} onClick={()=>setPage(page+1)}>Next</button></>}
 </div>}</section>
}
