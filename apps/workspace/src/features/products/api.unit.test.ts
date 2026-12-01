import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {z} from 'zod'
const provider=vi.hoisted(()=>({from:vi.fn(()=>{throw Error('Direct database fallback forbidden')}),auth:{getSession:vi.fn()}}))
vi.mock('../../lib/supabase',()=>({default:provider}))
import {platformRequest,PlatformRequestError} from './api'
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('localStorage',{getItem:()=> 'synthetic-token'})})
afterEach(()=>vi.unstubAllGlobals())
it.each(['/products','/saas-billing/history','/restaurant-inventory?messId=test','/restaurant-inventory/movements'])('API failure at %s cannot become an invented success or direct stock write',async path=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:503,json:async()=>({error:'Backend unavailable'})}))
 await expect(platformRequest(path,z.unknown(),path.endsWith('movements')?{qty:2}:undefined)).rejects.toBeInstanceOf(PlatformRequestError)
 expect(provider.from).not.toHaveBeenCalled()
})
it('cancelled navigation stays an abort and never triggers a database fallback',async()=>{
 const controller=new AbortController();controller.abort()
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new DOMException('Cancelled','AbortError')))
 await expect(platformRequest('/products',z.unknown(),undefined,undefined,undefined,controller.signal)).rejects.toMatchObject({name:'AbortError'})
 expect(provider.from).not.toHaveBeenCalled()
})
it('network failure cannot fabricate a successful inventory receipt',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('Network failed')))
 await expect(platformRequest('/restaurant-inventory/movements',z.unknown(),{qty:2})).rejects.toMatchObject({status:503})
 expect(provider.from).not.toHaveBeenCalled()
})
