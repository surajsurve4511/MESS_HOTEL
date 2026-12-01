/** Fixed-contract retry tests run in Node memory, not a browser. Codex, 2026-10-05. */
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import FixedContractHistory from './FixedContractHistory'
import type {FixedContractInput,FixedRenewalInput} from '@hospitalityos/contracts/fixed-contracts'
import {fixedDraftKey,readFixedDraft,saveFixedDraft,submitFixedContract,FixedContractRejected} from './fixedContractClient'
import {cancellationDraftKey,readCancellationDraft,saveCancellationDraft,submitCancellation,CancellationRejected,indiaServiceDate} from './cancellationClient'
const id='10000000-0000-4000-8000-000000000001'
const input:FixedContractInput={key:id,messId:id,planId:id,name:'Test member',phone:'',startsOn:'2026-10-01',endsOn:'2026-10-31',creditReason:null,expectedTerms:{name:'Fixed fee',pricePaise:300000,meals:['lunch']}}
const receipt={key:id,contractId:id,subscriberId:id,invoiceId:id,pricePaise:300000,planName:'Fixed fee',meals:['lunch'],startsOn:input.startsOn,endsOn:input.endsOn,creditApproved:false,policyVersion:'fixed-period-v1',replayed:false}
let storage:Storage
beforeEach(()=>{const values=new Map<string,string>();storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)},clear:()=>values.clear(),key:()=>null,length:0};vi.stubGlobal('localStorage',storage)})
afterEach(()=>vi.unstubAllGlobals())
it('restores the same identity/site-scoped request after reload',()=>{
  const key=fixedDraftKey('actor','org',id);saveFixedDraft(storage,key,input);expect(readFixedDraft(storage,key)).toEqual(input)
  expect(readFixedDraft(storage,fixedDraftKey('other','org',id))).toBeNull()
})
it('corrupt storage is not silently replaced',()=>{storage.setItem('draft','{}');expect(()=>readFixedDraft(storage,'draft')).toThrow()})
it('an uncertain request sends identical terms and key on retry',async()=>{
  const fetch=vi.fn().mockRejectedValue(Error('network'));vi.stubGlobal('fetch',fetch);saveFixedDraft(storage,'draft',input)
  await expect(submitFixedContract(input)).rejects.toThrow();await expect(submitFixedContract(readFixedDraft(storage,'draft')!)).rejects.toThrow()
  expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body)
})
it.each([{pricePaise:1},{creditApproved:true},{meals:['dinner']},{endsOn:'2026-11-01'}])('does not accept mismatched terms %j',async patch=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...receipt,...patch}})}));await expect(submitFixedContract(input)).rejects.toThrow()
})
it('only a known rollback releases the draft for correction',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:'Review changed plan',code:'PLAN_CHANGED',outcome:'not_created'})}));await expect(submitFixedContract(input)).rejects.toBeInstanceOf(FixedContractRejected)
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:'Key conflict',code:'IDEMPOTENCY_CONFLICT'})}));try{await submitFixedContract(input)}catch(error){expect(error).not.toBeInstanceOf(FixedContractRejected)}
})
it('accepts a verified original or replayed contract receipt',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...receipt,replayed:true}})}));expect((await submitFixedContract(input)).replayed).toBe(true)
})
const renewalTerms = { messId: input.messId, planId: input.planId, startsOn: input.startsOn, endsOn: input.endsOn, key: input.key, creditReason: input.creditReason, expectedTerms: input.expectedTerms }
const renewal:FixedRenewalInput={...renewalTerms,subscriberId:id}
it('stores renewal drafts separately per member and from new-member signup',()=>{
  const key=fixedDraftKey('actor','org',id,id);saveFixedDraft(storage,key,renewal)
  expect(readFixedDraft(storage,key)).toEqual(renewal)
  expect(readFixedDraft(storage,fixedDraftKey('actor','org',id))).toBeNull()
  expect(readFixedDraft(storage,fixedDraftKey('actor','org',id,'other'))).toBeNull()
})
it('submits a renewal through its own endpoint with no replacement identity fields',async()=>{
  const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({data:receipt})});vi.stubGlobal('fetch',fetch)
  await submitFixedContract(renewal);expect(fetch.mock.calls[0][0]).toMatch(/\/contracts\/renewals$/)
  expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty('name')
})
it('does not accept a renewal receipt for a different member',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...receipt,subscriberId:'20000000-0000-4000-8000-000000000001'}})}))
  await expect(submitFixedContract(renewal)).rejects.toThrow('unverified')
})
it('explicit overlap rejection unlocks correction',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:'Overlap',code:'CONTRACT_PERIOD_OVERLAP',outcome:'not_created'})}))
  await expect(submitFixedContract(renewal)).rejects.toBeInstanceOf(FixedContractRejected)
})
it('history renders separate purchased fees and funding states without a browser',()=>{
  const base={id,plan_name:'Original',price_paise:300000,starts_on:'2026-10-01',ends_on:'2026-10-31',meals:['lunch'],credit_approved_by:null,invoices:{status:'generated'}}
  const html=renderToStaticMarkup(createElement(FixedContractHistory,{contracts:[base,{...base,id:'renewal',plan_name:'Next period',price_paise:400000,starts_on:'2026-11-01',ends_on:'2026-11-30',invoices:{status:'paid'}}]}))
  for(const text of ['3000.00','4000.00','Awaiting full collection','Fully collected','2026-10-31','2026-11-30'])expect(html).toContain(text)
})
const cancelInput={key:id,contractId:id,effectiveOn:'2026-10-12',reason:'Member requested service stop'}
const cancelReceipt={...cancelInput,cancellationId:id,subscriberId:id,invoiceId:id,actorId:id,financialsUnchanged:true,replayed:false}
it('uses India midnight rather than the device timezone for the first cancellable day',()=>{
  expect(indiaServiceDate(new Date('2026-10-06T18:29:59Z'))).toBe('2026-10-06')
  expect(indiaServiceDate(new Date('2026-10-06T18:30:00Z'))).toBe('2026-10-07')
})
it('retains cancellation requests under an isolated owner and contract key',()=>{
  const key=cancellationDraftKey(id,'org',id);saveCancellationDraft(storage,key,cancelInput)
  expect(readCancellationDraft(storage,key,id)).toEqual(cancelInput)
  expect(readCancellationDraft(storage,cancellationDraftKey('other','org',id),id)).toBeNull()
  expect(()=>readCancellationDraft(storage,key,'other')).toThrow()
  storage.setItem(key,'invalid');expect(()=>readCancellationDraft(storage,key,id)).toThrow()
})
it('uncertain cancellation retries send identical input',async()=>{
  const fetch=vi.fn().mockRejectedValue(Error('network'));vi.stubGlobal('fetch',fetch);saveCancellationDraft(storage,'draft',cancelInput)
  await expect(submitCancellation(cancelInput,id)).rejects.toThrow()
  await expect(submitCancellation(readCancellationDraft(storage,'draft',id)!,id)).rejects.toThrow()
  expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body)
})
it.each([{actorId:'20000000-0000-4000-8000-000000000001'},{effectiveOn:'2026-10-13'},{financialsUnchanged:false},{reason:'Changed decision'}])('rejects mismatched cancellation receipt %j',async patch=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...cancelReceipt,...patch}})}))
  await expect(submitCancellation(cancelInput,id)).rejects.toThrow()
})
it('accepts a verified cancellation replay',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...cancelReceipt,replayed:true}})}))
  expect((await submitCancellation(cancelInput,id)).replayed).toBe(true)
})
it.each([{status:409,code:'CANCELLATION_DATE_INVALID',outcome:'not_cancelled',unlocks:true},
  {status:409,code:'IDEMPOTENCY_CONFLICT',outcome:'not_cancelled',unlocks:false},
  {status:403,code:'CANCELLATION_ACCESS_DENIED',unlocks:false},{status:503,code:'CANCELLATION_UNVERIFIED',unlocks:false}])('only known cancellation rollback permits edits: $code',async error=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:error.status,json:async()=>error}))
  try{await submitCancellation(cancelInput,id);expect.unreachable()}catch(cause){expect(cause instanceof CancellationRejected).toBe(error.unlocks)}
})
it('history discloses service cancellation separately from collected money and escapes the reason',()=>{
  const contract={id,plan_name:'Original',price_paise:300000,starts_on:'2026-10-01',ends_on:'2026-10-31',meals:['lunch'],credit_approved_by:null,invoices:{status:'paid'},
    member_contract_cancellations:{effective_on:'2026-10-12',reason:'<script>test</script>',created_at:'2026-10-06T00:00:00Z',actor_id:id}}
  const html=renderToStaticMarkup(createElement(FixedContractHistory,{contracts:[contract],onCancel:()=>{}}))
  for(const text of ['Fully collected','Cancelled from 2026-10-12','Cancellation preserves the bill and receipts', 'See Dues for later fee credits and recorded returns','Review cancellation','&lt;script&gt;'])expect(html).toContain(text)
  expect(html).not.toContain('<script>')
  expect(renderToStaticMarkup(createElement(FixedContractHistory,{contracts:[contract]}))).not.toContain('<button')
  const adjusted=renderToStaticMarkup(createElement(FixedContractHistory,{contracts:[{...contract,invoices:{status:'generated'}}]}))
  expect(adjusted).toContain('see Dues for the adjusted balance');expect(adjusted).not.toContain('Awaiting full collection')
})
