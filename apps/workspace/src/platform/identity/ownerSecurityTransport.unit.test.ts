import { afterEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { platformRequest, PlatformRequestError } from '@/features/products/api'
afterEach(()=>vi.unstubAllGlobals())
it('owner status transport prevents cached private response reuse',async()=>{
  vi.stubGlobal('localStorage',{getItem:()=> 'synthetic-credential'})
  const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({ok:true})});vi.stubGlobal('fetch',fetch)
  await platformRequest('/team/security-status',z.object({ok:z.boolean()}))
  expect(fetch.mock.calls[0][1]).toMatchObject({cache:'no-store',headers:{Authorization:'Bearer synthetic-credential'}})
})
it('MFA denials retain a structured code for the gate and safe message',async()=>{
  vi.stubGlobal('localStorage',{getItem:()=> 'synthetic-credential'})
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:403,json:async()=>({error:'Verify an authenticator',code:'RECENT_MFA_REQUIRED'})}))
  try{await platformRequest('/team/security-status',z.unknown());expect.unreachable()}
  catch(error){expect(error).toBeInstanceOf(PlatformRequestError);expect(error).toMatchObject({status:403,code:'RECENT_MFA_REQUIRED'})}
})
it('malformed authority response stays a failure without invented assurance',async()=>{
  vi.stubGlobal('localStorage',{getItem:()=>null})
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:503,json:async()=>({diagnostic:'private'})}))
  await expect(platformRequest('/team/security-status',z.unknown())).rejects.toThrow('The request could not be completed')
})
