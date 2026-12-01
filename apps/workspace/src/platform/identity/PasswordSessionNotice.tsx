import type { PasswordSessionStatus } from './lib/passwordSession'

/** Recovery actions distinguish missing identity from retryable verification failure. */
export default function PasswordSessionNotice({ status, retry }: { status: PasswordSessionStatus; retry(): void }) {
  return <>
    {status === 'checking' && <p role="status">Verifying your password-reset session…</p>}
    {status === 'unavailable' && <p role="status">No valid session found. Request a fresh password-reset email and open its link in this browser.</p>}
    {status === 'error' && <>
      <p role="status">Unable to verify your session right now. Check your connection and retry verification.</p>
      <button type="button" className="hos-button" onClick={retry}>Retry verification</button>
    </>}
    {(status === 'unavailable' || status === 'error') && <a href="/forgot-password">Request a fresh reset link</a>}
    {status === 'ready' && <p className="hos-muted">Your account session is verified. Enter matching passwords of at least 12 characters.</p>}
  </>
}
