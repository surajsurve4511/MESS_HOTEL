/** Node-only credit-note recovery and ledger display tests; no browser. Codex, 2026-10-07. */
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {adjustedInvoiceBalance} from '@hospitalityos/contracts/credit-notes'
import InvoiceLedger from './InvoiceLedger'
import { invoiceSettlementLabel } from './invoiceSettlement'
import {creditNoteDraftKey,readCreditNoteDraft,saveCreditNoteDraft,submitCreditNote,CreditNoteRejected} from './creditNoteClient'
const id='10000000-0000-4000-8000-000000000001'
const input={key:id,invoiceId:id,amountPaise:100000,reason:'Agreed cancellation adjustment',expected:{billedPaise:300000,paidPaise:250000,creditPaise:0}}
const receipt={...adjustedInvoiceBalance(300000,250000,100000),key:id,invoiceId:id,creditNoteId:id,actorId:id,amountPaise:100000,reason:input.reason,moneyReturned:false,replayed:false}
let storage:Storage
beforeEach(()=>{const values=new Map<string,string>();storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)},clear:()=>values.clear(),key:()=>null,length:0};vi.stubGlobal('localStorage',storage)})
afterEach(()=>vi.unstubAllGlobals())
it('restores the exact owner/org/invoice-scoped approval',()=>{
  const key=creditNoteDraftKey(id,'org',id);saveCreditNoteDraft(storage,key,input);expect(readCreditNoteDraft(storage,key,id)).toEqual(input)
  expect(readCreditNoteDraft(storage,creditNoteDraftKey('other','org',id),id)).toBeNull()
  expect(()=>readCreditNoteDraft(storage,key,'other')).toThrow()
  storage.setItem(key,'{}');expect(()=>readCreditNoteDraft(storage,key,id)).toThrow()
})
it('uncertain retries never change the expected snapshot or key',async()=>{
  const fetch=vi.fn().mockRejectedValue(Error('timeout'));vi.stubGlobal('fetch',fetch);saveCreditNoteDraft(storage,'draft',input)
  await expect(submitCreditNote(input,id)).rejects.toThrow();await expect(submitCreditNote(readCreditNoteDraft(storage,'draft',id)!,id)).rejects.toThrow()
  expect(fetch.mock.calls[0][1].body).toEqual(fetch.mock.calls[1][1].body)
})
it.each([{moneyReturned:true},{reason:'Different reason'},{paidPaise:249999},{actorId:'20000000-0000-4000-8000-000000000001'},{memberCreditPaise:0}])('rejects unverified reply %j',async patch=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...receipt,...patch}})}))
  await expect(submitCreditNote(input,id)).rejects.toThrow()
})
it('accepts a verified historical credit-note replay',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{...receipt,replayed:true}})}))
  expect((await submitCreditNote(input,id)).replayed).toBe(true)
})
it.each([{status:409,code:'CREDIT_BALANCE_CHANGED',outcome:'not_issued',unlocks:true},
  {status:409,code:'IDEMPOTENCY_CONFLICT',outcome:'not_issued',unlocks:false},{status:403,code:'CREDIT_ACCESS_DENIED',unlocks:false},
  {status:503,code:'CREDIT_NOTE_UNVERIFIED',unlocks:false}])('only known rollback releases editing: $code',async error=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:error.status,json:async()=>error}))
  try {await submitCreditNote(input,id);expect.unreachable()}catch(cause){expect(cause instanceof CreditNoteRejected).toBe(error.unlocks)}
})
it('renders the original charge, credit, received money and unreturned liability distinctly',()=>{
  const invoice={id,mess_id:id,...adjustedInvoiceBalance(300000,250000,100000),balanceReviewRequired:false,
    member_invoice_credit_notes:[{id,amount_paise:100000,reason:'<script>test</script>',created_at:'2026-10-07',actor_id:id}]}
  const html=renderToStaticMarkup(createElement(InvoiceLedger,{invoice}))
  for(const text of ['3000.00','1000.00','2000.00','2500.00','500.00','Returned — staff recorded: Review refund records','&lt;script&gt;'])expect(html).toContain(text)
  expect(html).not.toContain('<script>');expect(invoiceSettlementLabel(invoice)).toBe('Money owed back — not refunded')
  expect(invoiceSettlementLabel({...invoice,memberCreditPaise:0})).toBe('Settled with credit note')
  expect(invoiceSettlementLabel({...invoice,memberCreditPaise:0,remainingPaise:100})).toBe('Balance due')
  expect(invoiceSettlementLabel({...invoice,balanceReviewRequired:true})).toBe('Needs review')
})
