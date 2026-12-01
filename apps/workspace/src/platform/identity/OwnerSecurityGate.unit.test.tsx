import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const f=vi.hoisted(()=>({owner:true,active:true,guest:false}))
vi.mock('@/stores/authStore',()=>({useAuthStore:()=>({user:{id:'actor'},organization:{id:'business',owner_id:f.owner?'actor':'another',approval_status:f.active?'active':'suspended'},isAuthenticated:true,isGuest:f.guest})}))
vi.mock('@/lib/supabase',()=>({default:{auth:{}}}))
vi.mock('@/lib/api',()=>({setToken:vi.fn()}))
vi.mock('@/features/products/api',()=>({platformRequest:vi.fn()}))
import OwnerSecurityGate from './OwnerSecurityGate'
const render=()=>renderToStaticMarkup(createElement(OwnerSecurityGate,{children:createElement('p',null,'PRIVATE TEAM DATA')}))
beforeEach(()=>{f.owner=true;f.active=true;f.guest=false})
it('never mounts private children before server assurance is confirmed',()=>{
  const html=render();expect(html).toContain('Checking security');expect(html).not.toContain('PRIVATE TEAM DATA');expect(html).not.toContain('Set up authenticator')
})
it.each(['staff','suspended','guest'])('denies %s without factor setup or private data',state=>{
  if(state==='staff')f.owner=false;if(state==='suspended')f.active=false;if(state==='guest')f.guest=true
  const html=render();expect(html).toContain('Only the current business owner');expect(html).not.toContain('PRIVATE TEAM DATA');expect(html).not.toContain('Authenticator code')
})
