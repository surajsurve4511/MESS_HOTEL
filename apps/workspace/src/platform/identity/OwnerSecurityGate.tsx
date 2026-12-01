/** Server-authorized recent owner MFA with no persistent setup secrets or credential shortcuts. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { authenticatorClient, authenticatorQrSource } from '@hospitalityos/ui/authenticator'
import { ownerSecurityStatusSchema } from '@hospitalityos/contracts/owner-security'
import { useAuthStore } from '@/stores/authStore'
import supabase from '@/lib/supabase'
import { setToken } from '@/lib/api'
import { platformRequest } from '@/features/products/api'
import { createOwnerSecurityWatcher, initialOwnerSecurity } from './ownerSecurityWatcher'
import { loadOwnerSecurity } from './ownerSecurityClient'

export default function OwnerSecurityGate({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  const { user, organization, isAuthenticated, isGuest } = useAuthStore()
  const actorId = user?.id, organizationId = organization?.id
  const [state, setState] = useState(initialOwnerSecurity)
  const [code, setCode] = useState('')
  const [scope, setScope] = useState('')
  const controller = useRef<ReturnType<typeof createOwnerSecurityWatcher> | null>(null)
  const key = `${actorId ?? ''}:${organizationId ?? ''}`
  const owner = isAuthenticated && !isGuest && !!actorId && organization?.owner_id === actorId && organization.approval_status === 'active'
  useEffect(() => {
    if (!owner || !actorId || !organizationId) return
    let live = true
    const current = () => {
      const now = useAuthStore.getState()
      return live && now.isAuthenticated && !now.isGuest && now.user?.id === actorId
        && now.organization?.id === organizationId && now.organization.owner_id === actorId
        && now.organization.approval_status === 'active'
    }
    const methods = authenticatorClient(supabase.auth, 'HospitalityOS business', current)
    const watcher = createOwnerSecurityWatcher(actorId, organizationId, {
      current,
      load: valid => loadOwnerSecurity(supabase.auth, actorId, organizationId, () => current() && valid(), setToken,
        () => platformRequest('/team/security-status', ownerSecurityStatusSchema)),
      existing: () => methods.existing(actorId),
      enroll: valid => authenticatorClient(supabase.auth, 'HospitalityOS business', () => current() && valid()).enroll(actorId),
      verify: (factor, value, valid) => authenticatorClient(supabase.auth, 'HospitalityOS business', () => current() && valid()).verify(actorId, factor, value),
      receive(next) { if (live) { setScope(key); setState(next); if (next.phase !== 'verify') setCode('') } },
    })
    controller.current = watcher
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session || session.user.id !== actorId) watcher.deny()
      else watcher.refresh()
    })
    watcher.refresh()
    return () => { live = false; watcher.dispose(); data.subscription.unsubscribe(); controller.current = null }
  }, [actorId, organizationId, owner, key])
  useEffect(() => {
    if (!state.expiresAt) return
    const timer = window.setTimeout(() => controller.current?.refresh(), Math.max(0, state.expiresAt - Date.now()))
    const resume = () => { if (state.expiresAt && state.expiresAt <= Date.now()) controller.current?.refresh() }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => { window.clearTimeout(timer);window.removeEventListener('focus', resume);document.removeEventListener('visibilitychange', resume) }
  }, [state.expiresAt])
  if (!owner) return <section className="hos-panel"><p role="alert">Only the current business owner can perform this action.</p>{onClose && <button type="button" onClick={onClose}>Close</button>}</section>
  if (scope === key && state.phase === 'ready' && state.expiresAt) return children
  const visible = scope === key ? state : initialOwnerSecurity
  return <section className="hos-panel hos-account">
    <h2>Verify sensitive owner access</h2>
    <p>Team access, service cancellation and fee-credit approval require a recent authenticator code. Verification lasts up to 60 minutes, as configured by your operator; the server checks every request.</p>
    {visible.busy && <p role="status">Checking security…</p>}{visible.error && <p role="alert" className="hos-alert">{visible.error}</p>}
    {visible.setup && <div><p>Scan privately in your authenticator app, or enter the setup key.</p>
      <img width={240} height={240} alt="Authenticator enrollment QR code" src={authenticatorQrSource(visible.setup.qrCode)} />
      <code>{visible.setup.secret}</code><p>Keep this key private and out of screenshots or support messages.</p></div>}
    {visible.phase === 'verify' && (visible.factorId ? <form className="hos-form" onSubmit={event => { event.preventDefault(); const value = code; setCode(''); void controller.current?.verify(value) }}>
      <label className="hos-authenticator-label">Authenticator code<input className="hos-authenticator-code" placeholder="6-digit code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={code} disabled={visible.busy} onChange={event => setCode(event.target.value)} /></label>
      <button className="hos-button" disabled={visible.busy}>Verify and continue</button>
    </form> : <button className="hos-button" disabled={visible.busy} onClick={() => void controller.current?.enroll()}>Set up authenticator</button>)}
    <div className="hos-controls"><button type="button" className="hos-button hos-secondary" disabled={visible.busy} onClick={() => controller.current?.refresh()}>Retry security check</button>
      {onClose && <button type="button" className="hos-button hos-secondary" onClick={onClose}>Close</button>}</div>
    <p className="hos-muted">Lost authenticator access requires independently reviewed recovery. Contact your operator; financial records and saved requests remain retained.</p>
  </section>
}
