import {ApiError} from '@/lib/api'
/** Explicit session schedule, preparation counts and staff redemption. Codex, 2026-10-16. */
import {useRef,useState} from 'react'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {fixedPilotApi} from './fixedPilotApi'
import './forms.css'
import {useAuthStore} from '@/stores/authStore'
interface Member {subscriber_id:string;name:string;phone?:string}
/** A QR reader may enter the member UUID; possession never grants service eligibility. */
export default function MealSessions({messId,date,members}:{messId:string;date:string;members:Member[]}) {
 const cache=useQueryClient()
 const {user,organization}=useAuthStore()
 const [sessionId,setSessionId]=useState('')
 const [memberId,setMemberId]=useState('')
 const [lookup,setLookup]=useState('')
 const [meal,setMeal]=useState('lunch')
 const [open,setOpen]=useState('')
 const [cutoff,setCutoff]=useState('')
 const [close,setClose]=useState('')
 const [lateCapacity,setLateCapacity]=useState(0)
 const [lateReason,setLateReason]=useState('')
 const pending=useRef<{messId:string;sessionId:string;subscriberId:string;key:string;lateReason:string|null}|null>(null)
 const participationPending=useRef<{messId:string;sessionId:string;subscriberId:string;key:string;participating:boolean}|null>(null)
 const scope=[organization?.id,user?.id,messId,date]
 const query=useQuery({queryKey:['meal-sessions',...scope],queryFn:()=>fixedPilotApi.sessions(messId,date),refetchInterval:15000})
 const refresh=()=>{void cache.invalidateQueries({queryKey:['meal-sessions']});void cache.invalidateQueries({queryKey:['attendance-grid']})}
 const configure=useMutation({mutationFn:()=>fixedPilotApi.configure({messId,date,mealType:meal,opensAt:new Date(open).toISOString(),cutoffAt:new Date(cutoff).toISOString(),closesAt:new Date(close).toISOString(),lateCapacity}),onSuccess:refresh})
 const finish=useMutation({mutationFn:()=>fixedPilotApi.close(messId,sessionId),onSuccess:refresh})
 const redeem=useMutation({mutationFn:()=>{
  if(!pending.current)pending.current={messId,sessionId,subscriberId:memberId||lookup.trim(),key:crypto.randomUUID(),lateReason:lateReason.trim()||null}
  return fixedPilotApi.redeem(pending.current)
 },onSuccess:()=>{pending.current=null;refresh()},onError:error=>{if(error instanceof ApiError&&[400,401,402,403,409].includes(error.status))pending.current=null}})
 const participation=useMutation({mutationFn:(participating:boolean)=>{
  participationPending.current??={messId,sessionId,subscriberId:memberId||lookup.trim(),key:crypto.randomUUID(),participating}
  return fixedPilotApi.participation(participationPending.current)
 },onSuccess:()=>{participationPending.current=null;refresh()},onError:error=>{if(error instanceof ApiError&&[400,401,402,403,409].includes(error.status))participationPending.current=null}})
 const locked=!!pending.current||!!participationPending.current
 const error=participation.error??query.error??configure.error??finish.error??redeem.error
 return <section className="card"><h2>Fixed member meal service</h2>
 <p>Times use this device’s timezone. Preparation quantity freezes at cutoff. Arrivals after cutoff are counted separately.</p>
 {error&&<p role="alert">{error.message}</p>}
 <form onSubmit={e=>{e.preventDefault();configure.mutate()}}>
 <div className="mess-field-grid">
 <label>Meal <select className="input-field" value={meal} onChange={e=>setMeal(e.target.value)}>{['breakfast','lunch','snacks','dinner'].map(m=><option key={m}>{m}</option>)}</select></label>
 <label>Opens <input className="input-field" required type="datetime-local" value={open} onChange={e=>setOpen(e.target.value)}/></label>
 <label>Preparation cutoff <input className="input-field" required type="datetime-local" value={cutoff} onChange={e=>setCutoff(e.target.value)}/></label>
 <label>Closes <input className="input-field" required type="datetime-local" value={close} onChange={e=>setClose(e.target.value)}/></label>
 <label>Extra late places <input className="input-field" type="number" min="0" max="100000" value={lateCapacity} onChange={e=>setLateCapacity(Number(e.target.value))}/></label>
 </div>
 <div className="mess-form-actions"><button className="btn-secondary" disabled={configure.isPending}>Create session</button></div></form>
 <ul>{query.data?.map(s=><li key={s.id}>{s.meal_type}: {new Date(s.opens_at).toLocaleTimeString()} – {new Date(s.closes_at).toLocaleTimeString()} · Preparation {s.preparationQuantity??'pending cutoff'} · Served {s.redeemedCount} · Late {s.lateCount}{s.closed_at?' · Closed':''}<details><summary>Preparation and participation history</summary><p>{s.preparation_members===null?'Snapshot pending':s.preparation_members.map(id=>members.find(m=>m.subscriber_id===id)?.name??id).join(', ')||'No members in preparation roster'}</p><ul>{s.participation.map((e,index)=><li key={`${e.subscriber_id}:${index}`}>{members.find(m=>m.subscriber_id===e.subscriber_id)?.name??e.subscriber_id}: {e.participating?'attend':'skip'} · {new Date(e.created_at).toLocaleString()}</li>)}</ul></details></li>)}</ul>
 {participation.data&&<p role="status">{participation.data.participating?'Participation recorded':'Skip recorded'}; fixed fee and validity unchanged.</p>}
 <div className="mess-field-grid">
 <label>Session <select className="input-field" value={sessionId} disabled={locked} onChange={e=>setSessionId(e.target.value)}><option value="">Choose session</option>{query.data?.map(s=><option key={s.id} value={s.id}>{s.meal_type}</option>)}</select></label>
 <label>Staff lookup <input className="input-field" value={lookup} disabled={locked} onChange={e=>{setLookup(e.target.value);setMemberId('')}} placeholder="Name, phone or scanned member UUID"/></label>
 <label>Member <select className="input-field" value={memberId} disabled={locked} onChange={e=>setMemberId(e.target.value)}><option value="">Choose member or use scanned UUID</option>{members.filter(m=>`${m.name} ${m.phone??''}`.toLowerCase().includes(lookup.toLowerCase())).map(m=><option key={m.subscriber_id} value={m.subscriber_id}>{m.name} {m.phone}</option>)}</select></label>
 <label>Late admission reason (outside preparation roster) <input className="input-field" value={lateReason} disabled={locked} onChange={e=>setLateReason(e.target.value)} maxLength={500}/></label>
 </div>
 <div className="mess-form-actions">
 <button className="btn-secondary" disabled={!sessionId||(!memberId&&!lookup)||participation.isPending||!!pending.current||!!participationPending.current&&participationPending.current.participating} onClick={()=>participation.mutate(false)}>Skip before cutoff</button>
 <button className="btn-secondary" disabled={!sessionId||(!memberId&&!lookup)||participation.isPending||!!pending.current||!!participationPending.current&&!participationPending.current.participating} onClick={()=>participation.mutate(true)}>Attend before cutoff</button>
 <button className="btn-primary" disabled={!sessionId||(!memberId&&!lookup)||redeem.isPending||!!participationPending.current} onClick={()=>redeem.mutate()}>{pending.current?'Retry saved redemption':'Redeem meal'}</button>
 <button className="btn-secondary" disabled={!sessionId||finish.isPending} onClick={()=>finish.mutate()}>Close session</button>
 </div>
 {redeem.data&&<p role="status">{redeem.data.alreadyRedeemed?'Already served':'Meal redeemed'}{redeem.data.late?' · Late arrival':''} · Receipt {redeem.data.id}</p>}
 </section>
}
