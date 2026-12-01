import { beforeEach, expect, it, vi } from 'vitest'
import { authenticatorClient, authenticatorQrSource } from '@hospitalityos/ui/authenticator'
it('renders hosted SVG data URIs without double wrapping and supports native raw SVG', () => {
  const uri='data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"></svg>'
  expect(authenticatorQrSource(uri)).toBe(uri)
  expect(decodeURIComponent(authenticatorQrSource('<svg/>').split(',')[1])).toBe('<svg/>')
  expect(()=>authenticatorQrSource('https://untrusted.example/qr')).toThrow()
})
const auth = { getUser: vi.fn(), mfa: { listFactors: vi.fn(), enroll: vi.fn(), unenroll: vi.fn(), challengeAndVerify: vi.fn() } }
let live: boolean
const client = () => authenticatorClient(auth, 'HospitalityOS business', () => live)
beforeEach(() => {
  vi.clearAllMocks();live=true
  auth.getUser.mockResolvedValue({data:{user:{id:'actor',email_confirmed_at:'2026-10-14'}}})
  auth.mfa.listFactors.mockResolvedValue({data:{totp:[],all:[]}})
  auth.mfa.enroll.mockResolvedValue({data:{id:'factor',totp:{qr_code:'<svg/>',secret:'SYNTHETIC-SETUP'}}})
  auth.mfa.unenroll.mockResolvedValue({error:null});auth.mfa.challengeAndVerify.mockResolvedValue({error:null})
})
it('does not enroll on read or remove another app or verified factor',async()=>{
  expect(await client().existing('actor')).toBeNull();expect(auth.mfa.enroll).not.toHaveBeenCalled()
  auth.mfa.listFactors.mockResolvedValue({data:{totp:[],all:[{id:'foreign',factor_type:'totp',status:'unverified',friendly_name:'HospitalityOS platform'},{id:'verified',factor_type:'totp',status:'verified',friendly_name:'HospitalityOS business'}]}})
  await client().enroll('actor');expect(auth.mfa.unenroll).not.toHaveBeenCalled()
})
it('only replaces its own unfinished enrollment after actor verification',async()=>{
  auth.mfa.listFactors.mockResolvedValue({data:{totp:[],all:[{id:'own',factor_type:'totp',status:'unverified',friendly_name:'HospitalityOS business'}]}})
  await client().enroll('actor');expect(auth.mfa.unenroll).toHaveBeenCalledWith({factorId:'own'})
  expect(auth.mfa.enroll).toHaveBeenCalledWith({factorType:'totp',friendlyName:'HospitalityOS business'})
})
it('generation invalidation during factor reads prevents enrollment',async()=>{
  auth.mfa.listFactors.mockImplementation(async()=>{live=false;return {data:{totp:[],all:[]}}})
  await expect(client().enroll('actor')).rejects.toThrow('account changed');expect(auth.mfa.enroll).not.toHaveBeenCalled()
})
it('a late enrollment response never returns its setup key after invalidation',async()=>{
  auth.mfa.enroll.mockImplementation(async()=>{live=false;return {data:{id:'factor',totp:{qr_code:'<svg/>',secret:'SYNTHETIC-SETUP'}}}})
  await expect(client().enroll('actor')).rejects.toThrow('account changed')
})
it('wrong/removed identity cannot submit a challenge',async()=>{
  auth.getUser.mockResolvedValue({data:{user:{id:'foreign',email_confirmed_at:'2026-10-14'}}})
  await expect(client().verify('actor','factor','123456')).rejects.toThrow('account changed');expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled()
})
it.each(['','12345','abcdef',' 123456'])('rejects malformed code %j before provider',async value=>{
  await expect(client().verify('actor','factor',value)).rejects.toThrow('six-digit');expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled()
})
it.each(['getUser','listFactors','enroll','unenroll','challengeAndVerify'])('thrown %s errors never disclose raw provider details',async method=>{
  const target=method==='getUser'?auth.getUser:auth.mfa[method as keyof typeof auth.mfa]
  target.mockRejectedValue(Error('PRIVATE-PROVIDER-DIAGNOSTIC'))
  if(method==='unenroll')auth.mfa.listFactors.mockResolvedValue({data:{totp:[],all:[{id:'own',factor_type:'totp',status:'unverified',friendly_name:'HospitalityOS business'}]}})
  try {
    if(method==='challengeAndVerify')await client().verify('actor','factor','123456')
    else await client().enroll('actor')
    expect.unreachable()
  }catch(error){expect(String(error)).not.toContain('PRIVATE-PROVIDER-DIAGNOSTIC')}
})
