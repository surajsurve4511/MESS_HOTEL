/** Manual account approval and subscription workspace handoff. Codex, 2026-10-01. */
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import supabase from '@/lib/supabase'
import { useAuthStore } from '@/stores/authStore'
import '@/features/products/platform.css'
import { businessAccessView } from '@hospitalityos/contracts/business-access'
import { authApi, setToken } from '@/lib/api'
import { loadVerifiedWorkspace } from '@/platform/identity/workspaceSession'

export default function PendingApprovalPage() {
  const { organization, user, logout }=useAuthStore()
  const navigate=useNavigate()
  const view=businessAccessView(organization?.approval_status)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const live=useRef(true)
  useEffect(()=>{ live.current=true;return()=>{live.current=false} },[])
  async function refresh() {
    const actor=user?.id;if(!actor)return
    setBusy(true);setMessage('')
    try {
      const {data,error}=await supabase.auth.getSession()
      if(error || !data.session || data.session.user.id!==actor)throw Error('Sign in again to refresh your business status.')
      const current=()=>live.current && useAuthStore.getState().user?.id===actor
      const workspace=await loadVerifiedWorkspace(supabase.auth,data.session,{saveToken:setToken,load:authApi.me},current)
      if(workspace && current()){useAuthStore.getState().setAuth(workspace);setMessage('Business status refreshed from the server.')}
    } catch(error){if(live.current)setMessage(error instanceof Error?error.message:'Business status unavailable. Please retry.')}
    finally {if(live.current)setBusy(false)}
  }
  async function signOut() {
    const {error}=await supabase.auth.signOut()
    if(error){setMessage('Could not sign out. Please retry.');return}
    logout()
    navigate('/products')
  }
  return <div className="hos-platform"><main className="hos-content"><section className="hos-panel">
    <p className="hos-eyebrow">BUSINESS ACCOUNT</p>
    <h1>{view.title}</h1>
    <p>{view.message}</p>
    {!view.operational && <p>The platform operator reviews business access in the separate admin panel. Quote your business ID when requesting review; never share your password or recovery link.</p>}
    {organization?.business_tag && <p>Business ID: {organization.business_tag}</p>}
    {message && <p role="status" className="hos-alert">{message}</p>}
    <div className="hos-controls"><button className="hos-button" disabled={busy} onClick={()=>void refresh()}>{busy?'Verifying status…':'Refresh business status'}</button>
      {view.setup && <Link className="hos-button hos-secondary" to="/messes">Set up business location</Link>}
      {view.operational && <Link className="hos-button hos-secondary" to="/platform">Products & billing</Link>}
      <Link className="hos-button hos-secondary" to="/settings">Account settings</Link><Link className="hos-button hos-secondary" to="/products">Explore products</Link><button className="hos-button hos-secondary" disabled={busy} onClick={()=>{ void signOut() }}>Sign out</button></div>
  </section></main></div>
}
