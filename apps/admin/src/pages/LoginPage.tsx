/** Existing Supabase account login for the platform operator. Codex, 2026-10-02. */
import { useState, type FormEvent } from 'react'
import supabase from '@/lib/supabase'
import '../styles/admin.css'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function signIn(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw new Error('Sign-in failed. Check your email, password and email confirmation.')
    } catch (error: unknown) { setError(error instanceof Error ? error.message : 'Unable to sign in') }
    finally { setBusy(false) }
  }
  return <main className="admin-shell admin-login"><section className="admin-panel admin-login-card">
    <div className="admin-brand"><img src="/brand/hospitalityos-mark.webp" alt="" width={32} height={32}/><strong>HospitalityOS</strong></div><h1>Business admin</h1>
    <p className="admin-muted">Use your confirmed Supabase account. Only explicitly authorised platform administrators can manage clients.</p>
    <form className="admin-login-form" onSubmit={signIn}><label>Email<input required type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)}/></label><label>Password<input required type="password" autoComplete="current-password" maxLength={128} value={password} onChange={event => setPassword(event.target.value)}/></label><button className="admin-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form>
    {error && <p role="alert" className="admin-alert">{error}</p>}
    <p className="admin-muted">Password recovery is available from the shared client login. There are no default administrator credentials.</p>
  </section></main>
}
