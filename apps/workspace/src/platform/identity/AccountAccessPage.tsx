/** Supabase-only login and emailed password recovery. Codex, 2026-10-02. */
import { useEffect, useState, type FormEvent } from 'react'
import supabase from '@/lib/supabase'
import { authApi, setToken, ApiError } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'
import { watchPasswordSession, type PasswordSessionStatus } from '@/platform/identity/lib/passwordSession'
import '@/features/products/platform.css'
import { businessAccessView } from '@hospitalityos/contracts/business-access'
import PasswordSessionNotice from './PasswordSessionNotice'

export default function AccountAccessPage() {
  const reset = window.location.pathname === '/reset-password'
  const forgot = window.location.pathname === '/forgot-password'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionStatus, setSessionStatus] = useState<PasswordSessionStatus>('checking')
  const [verificationAttempt, setVerificationAttempt] = useState(0)
  const recovery = sessionStatus === 'ready'
  useEffect(() => {
    if (!reset) return
    return watchPasswordSession(supabase.auth, setSessionStatus)
  }, [reset, verificationAttempt])
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
        if (error) throw new Error('Unable to request a reset right now. Please try again later.')
        setMessage('If this email is registered, check your inbox for the password-reset link.')
      } else if (reset) {
        if (!recovery) throw new Error('Open a fresh password-reset link from your email.')
        if (password.length < 12 || password !== confirmation) throw new Error('Use at least 12 characters and matching passwords.')
        const { data: identity, error: identityError } = await supabase.auth.getUser()
        if (identityError || !identity.user) throw new Error('This reset link has expired. Request another link.')
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        await supabase.auth.signOut()
        useAuthStore.getState().logout()
        window.location.assign('/login')
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error || !data.session) throw new Error('Sign-in failed. Check your email, password and email confirmation.')
        setToken(data.session.access_token)
        const me = await authApi.me()
        useAuthStore.getState().setAuth(me)
        window.location.assign(businessAccessView(me.organization?.approval_status).operational ? '/platform' : '/pending-approval')
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && ['BUSINESS_SETUP_REQUIRED', 'BUSINESS_TAG_TAKEN'].includes(error.code ?? '')) {
        window.location.assign('/setup-business')
        return
      }
      setMessage(error instanceof Error ? error.message : 'Unable to complete this request.')
    } finally { setBusy(false) }
  }
  return <main className="hos-platform"><div className="hos-content"><section className="hos-panel hos-account">
    <a href="/products">HospitalityOS · Three products, one account</a>
    <h1>{reset ? 'Set a new password' : forgot ? 'Reset your password' : 'Sign in'}</h1>
    <form className="hos-stack" onSubmit={submit}>
      {!reset && <label>Email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>}
      {!forgot && <label>{reset ? 'New password' : 'Password'}<input type="password" autoComplete={reset ? 'new-password' : 'current-password'} required minLength={reset ? 12 : 1} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>}
      {reset && <label>Confirm password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>}
      <button className="hos-button" disabled={busy || (reset && !recovery)}>{busy ? 'Please wait…' : reset ? 'Save password' : forgot ? 'Send reset email' : 'Sign in'}</button>
    </form>
    {reset && <PasswordSessionNotice status={sessionStatus} retry={() => { setSessionStatus('checking'); setVerificationAttempt(value => value + 1) }} />}
    {message && <p role="status" className="hos-alert">{message}</p>}
    <div className="hos-controls"><a href="/register">Create account</a><a href={forgot || reset ? '/login' : '/forgot-password'}>{forgot || reset ? 'Back to sign in' : 'Forgot password?'}</a></div>
    <p className="hos-muted">There are no default accounts or shared passwords.</p>
  </section></div></main>
}
