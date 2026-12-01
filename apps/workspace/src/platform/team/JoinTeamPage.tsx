/** Standalone, verified-email staff activation; avoids automatic organisation signup. Codex, 2026-10-02. */
import { useEffect,useState } from 'react'
import { z } from 'zod'
import supabase from '@/lib/supabase'
import { platformRequest } from '@/features/products/api'
import '@/features/products/platform.css'

const tokenPattern=/^[a-f0-9]{64}$/
function invitationFromBrowser() {
  const fragment=window.location.hash.slice(1)
  try {
    if(tokenPattern.test(fragment)) {sessionStorage.setItem('hospitality-staff-invitation',fragment);return fragment}
    const stored=sessionStorage.getItem('hospitality-staff-invitation') || ''
    return tokenPattern.test(stored) ? stored:''
  } catch {return tokenPattern.test(fragment) ? fragment:''}
}
export default function JoinTeamPage() {
  const [token]=useState(invitationFromBrowser)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [sessionEmail,setSessionEmail]=useState('')
  const [mode,setMode]=useState<'signin'|'signup'>('signin')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [accepted,setAccepted]=useState(false)
  useEffect(()=>{
    let active=true
    const update=async()=>{
      const {data,error}=await supabase.auth.getSession()
      if(active) {setSessionEmail(data.session?.user.email || '');setLoading(false);if(error) setError('Could not restore your session')}
    }
    void update().catch(()=>{if(active){setLoading(false);setError('Authentication unavailable')}})
    const {data}=supabase.auth.onAuthStateChange((_event,session)=>{if(active) setSessionEmail(session?.user.email || '')})
    return()=>{active=false;data.subscription.unsubscribe()}
  },[])
  async function authenticate() {
    setBusy(true);setError('');setNotice('')
    try {
      if(mode==='signup') {
        const {error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:`${window.location.origin}/join`,data:{staff_signup:true}}})
        if(error) throw error
        setNotice('Check your inbox to confirm your email, then return to this invitation. If you confirm on another device, reopen the original private invitation link there.')
      } else {
        const {error}=await supabase.auth.signInWithPassword({email,password})
        if(error) throw error
      }
      setPassword('')
    } catch(error) {setError(error instanceof Error ? error.message:'Authentication failed')}
    finally {setBusy(false)}
  }
  async function accept() {
    setBusy(true);setError('');setNotice('')
    try {
      const {data,error}=await supabase.auth.getSession()
      if(error || !data.session) throw new Error('Sign in before accepting')
      localStorage.setItem('messmaster-token',data.session.access_token)
      await platformRequest('/team-invitations/accept',z.object({accepted:z.boolean()}),{token})
      sessionStorage.removeItem('hospitality-staff-invitation');setAccepted(true)
    } catch(error) {setError(error instanceof Error ? error.message:'Invitation acceptance failed')}
    finally {setBusy(false)}
  }
  async function signOut() {
    setBusy(true)
    try {const {error}=await supabase.auth.signOut();if(error) throw error;localStorage.removeItem('messmaster-token');setSessionEmail('')}
    catch {setError('Could not sign out. Please retry.')}
    finally {setBusy(false)}
  }
  return <div className="hos-platform"><header className="hos-topbar"><a className="hos-brand" href="/products">HospitalityOS</a><span className="hos-badge">STAFF INVITATION</span></header><main className="hos-content"><section className="hos-panel"><p className="hos-eyebrow">JOIN YOUR BUSINESS TEAM</p><h1>Verify your email. Activate your access.</h1><p>Your invitation is tied to the email the business owner selected. Signing up here does not create a new business or grant access by itself.</p>
    {loading && <p role="status">Checking your session…</p>}{error && <p className="hos-alert" role="alert">{error}</p>}{notice && <p className="hos-notice" role="status">{notice}</p>}
    {!token && <p className="hos-notice">Open the original private invitation link from the owner. Email confirmation alone is not an invitation.</p>}
    {accepted ? <div className="hos-notice" role="status"><h2>You’re part of the team</h2><p>Your verified account and location role are attached to the business.</p><a className="hos-button" href="/dashboard">Open workspace →</a></div>:!loading && sessionEmail ? <div className="hos-stack"><p>Signed in as {sessionEmail}. This must match the invited email.</p><div className="hos-controls"><button className="hos-button" disabled={busy || !token} onClick={()=>void accept()}>{busy ? 'Verifying…':'Accept invitation'}</button><button className="hos-button hos-secondary" disabled={busy} onClick={()=>void signOut()}>Use a different account</button></div></div>:!loading && <form className="hos-stack" onSubmit={event=>{event.preventDefault();void authenticate()}}><label>Invited email<input required type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)}/></label><label>Password<input required type="password" autoComplete={mode==='signup' ? 'new-password':'current-password'} minLength={mode==='signup' ? 12:1} value={password} onChange={event=>setPassword(event.target.value)}/></label><div className="hos-controls"><button className="hos-button" disabled={busy || !token}>{busy ? 'Please wait…':mode==='signup' ? 'Create staff account':'Sign in'}</button><button type="button" className="hos-button hos-secondary" disabled={busy} onClick={()=>{setMode(mode==='signin' ? 'signup':'signin');setError('');setPassword('')}}>{mode==='signin' ? 'New here? Create account':'Already registered? Sign in'}</button></div></form>}
    <p className="hos-muted">Invitations expire after seven days. Ask the owner for a new link if yours expires. Email confirmation must be enabled and its redirect configured for this site before live onboarding.</p>
  </section></main></div>
}
