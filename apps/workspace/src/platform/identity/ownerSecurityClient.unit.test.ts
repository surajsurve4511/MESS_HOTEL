import { beforeEach, expect, it, vi } from 'vitest'
import { loadOwnerSecurity } from './ownerSecurityClient'
const actor='10000000-0000-4000-8000-000000000001',org='10000000-0000-4000-8000-000000000002'
const auth={getSession:vi.fn(),getUser:vi.fn()},save=vi.fn(),request=vi.fn()
const status={actorId:actor,organizationId:org,verifiedAt:'2026-10-15T00:00:00.000Z',expiresAt:'2026-10-15T00:15:00.000Z'}
let active:boolean
const load=()=>loadOwnerSecurity(auth,actor,org,()=>active,save,request)
beforeEach(()=>{
  vi.clearAllMocks();active=true
  auth.getSession.mockResolvedValue({data:{session:{user:{id:actor},access_token:'synthetic-session'}},error:null})
  auth.getUser.mockResolvedValue({data:{user:{id:actor,email_confirmed_at:'2026-10-14'}},error:null})
  request.mockResolvedValue(status)
})
it('verifies exact credential and confirmed actor before sending the status request',async()=>{
  expect(await load()).toEqual(status);expect(auth.getUser).toHaveBeenCalledWith('synthetic-session');expect(save).toHaveBeenCalledWith('synthetic-session');expect(request).toHaveBeenCalledOnce()
})
it.each([null,{user:{id:org},access_token:'synthetic-session'}])('missing/foreign local session cannot publish a credential',async session=>{
  auth.getSession.mockResolvedValue({data:{session},error:null});await expect(load()).rejects.toThrow('Sign in again');expect(save).not.toHaveBeenCalled();expect(request).not.toHaveBeenCalled()
})
it.each([null,{id:org,email_confirmed_at:'2026-10-14'},{id:actor}])('missing/wrong/unconfirmed verified identity cannot request owner access',async user=>{
  auth.getUser.mockResolvedValue({data:{user},error:null});await expect(load()).rejects.toThrow('identity');expect(save).not.toHaveBeenCalled();expect(request).not.toHaveBeenCalled()
})
it('old verification cannot overwrite a newer credential after invalidation',async()=>{
  auth.getUser.mockImplementation(async()=>{active=false;return {data:{user:{id:actor,email_confirmed_at:'2026-10-14'}},error:null}})
  await expect(load()).rejects.toThrow('identity');expect(save).not.toHaveBeenCalled();expect(request).not.toHaveBeenCalled()
})
it('scope change during API request prevents late assurance adoption',async()=>{
  request.mockImplementation(async()=>{active=false;return status});await expect(load()).rejects.toThrow('account access changed')
})
it.each([{...status,actorId:org},{...status,organizationId:actor},{...status,expiresAt:'invalid'}])('rejects mismatched or malformed API assurance',async value=>{
  request.mockResolvedValue(value);await expect(load()).rejects.toThrow('Sensitive access could not be verified')
})
it.each(['getSession','getUser'] as const)('thrown %s errors do not disclose provider diagnostics',async method=>{
  auth[method].mockRejectedValue(Error('PRIVATE-PROVIDER-DIAGNOSTIC'));await expect(load()).rejects.toThrow('verification is unavailable');expect(request).not.toHaveBeenCalled()
})
