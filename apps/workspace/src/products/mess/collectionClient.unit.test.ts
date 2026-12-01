/** Retry persistence and exact money tests in Node, not a browser. Codex, 2026-10-03. */
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {rupeesToPaise,type CollectionInput} from '@hospitalityos/contracts/collections'
import {CollectionRejected,collectionStorageKey,readCollectionDraft,saveCollectionDraft,submitCollection} from './collectionClient'
const draft:CollectionInput={invoiceId:'10000000-0000-4000-8000-000000000001',key:'20000000-0000-4000-8000-000000000001',amountPaise:1001,method:'cash',reference:null}
let storage:Storage
beforeEach(()=>{const values=new Map<string,string>();storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)},clear:()=>values.clear(),key:()=>null,length:0};vi.stubGlobal('localStorage',storage)})
afterEach(()=>vi.unstubAllGlobals())
it('keeps exact paise and rejects implicit rounding',()=>{expect(rupeesToPaise('10.01')).toBe(1001);expect(rupeesToPaise('0.29')).toBe(29);for(const value of ['1.001','-1','NaN','1e3'])expect(()=>rupeesToPaise(value)).toThrow()})
it('reload restores the same immutable request scoped to business and user',()=>{
  const key=collectionStorageKey('user','org',draft.invoiceId);saveCollectionDraft(storage,key,draft);expect(readCollectionDraft(storage,key)).toEqual(draft);expect(readCollectionDraft(storage,collectionStorageKey('other','org',draft.invoiceId))).toBeNull()
})
it('malformed storage never silently produces a fresh request',()=>{storage.setItem('draft','{}');expect(()=>readCollectionDraft(storage,'draft')).toThrow()})
it('network ambiguity preserves the saved request and sends the same payload on retry',async()=>{
  saveCollectionDraft(storage,'draft',draft);const fetch=vi.fn().mockRejectedValue(new Error('network'));vi.stubGlobal('fetch',fetch)
  await expect(submitCollection(draft)).rejects.toThrow();await expect(submitCollection(readCollectionDraft(storage,'draft')!)).rejects.toThrow()
  expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body);expect(readCollectionDraft(storage,'draft')?.key).toBe(draft.key)
})
it('only explicit safe rollback unlocks a request',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:'Too much',code:'AMOUNT_EXCEEDS_BALANCE',outcome:'not_recorded'})}));await expect(submitCollection(draft)).rejects.toBeInstanceOf(CollectionRejected)
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:403,json:async()=>({error:'No access'})}));try{await submitCollection(draft)}catch(error){expect(error).not.toBeInstanceOf(CollectionRejected)}
})
it('a malformed or mismatched receipt remains an unknown outcome',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{}})}));await expect(submitCollection(draft)).rejects.toThrow()
})
