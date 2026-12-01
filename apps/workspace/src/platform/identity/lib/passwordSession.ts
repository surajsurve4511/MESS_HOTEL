/** Restore and verify password-change sessions without relying on one event. Codex, 2026-10-02. */
/** Readiness reported to the password-change form. */
export type PasswordSessionStatus = 'checking' | 'ready' | 'unavailable' | 'error'
/** Minimum Auth interface needed for identity verification and session events. */
export interface PasswordSessionClient {
  getUser(): Promise<{ data: { user: { id: string } | null }; error: unknown }>
  onAuthStateChange(callback: (event: string, session?: { user: { id: string } } | null) => void): {
    data: { subscription: { unsubscribe(): void } }
  }
}

/**
 * Verify restored or newly received password-change sessions with Supabase Auth.
 * @param auth - Auth client that verifies the current user and emits session events.
 * @param update - Receives checking, ready or unavailable for the current verification.
 * @returns Cleanup that invalidates in-flight results and unsubscribes the listener.
 * @remarks Auth callback work is deferred to avoid holding the provider's event lock. Verification errors disable password changes; no credential is accepted from the caller.
 */
export function watchPasswordSession(auth: PasswordSessionClient, update: (status: PasswordSessionStatus) => void) {
  let closed = false
  let generation = 0
  async function verify(request: number, actor?: string) {
    if (closed || request !== generation) return
    let status: PasswordSessionStatus = 'unavailable'
    try {
      const { data, error } = await auth.getUser()
      if (error) {
        const failure = error as { status?: number; name?: string }
        status = failure.status === 401 || failure.status === 403 || failure.name === 'AuthSessionMissingError'
          ? 'unavailable' : 'error'
      } else if (data.user?.id && (!actor || data.user.id === actor)) status = 'ready'
    } catch { status = 'error' }
    if (!closed && request === generation) update(status)
  }
  const initial = ++generation
  update('checking')
  const { data } = auth.onAuthStateChange((event, session) => {
    if (closed) return
    if (event === 'SIGNED_OUT') { generation++; update('unavailable'); return }
    if (['INITIAL_SESSION', 'PASSWORD_RECOVERY', 'SIGNED_IN', 'TOKEN_REFRESHED'].includes(event)) {
      // Invalidate before deferring: an older getUser may settle before the queued check.
      const request = ++generation
      if (session === null || (session && !session.user.id)) { update('unavailable'); return }
      update('checking')
      // Never await another Auth method inside its state-change callback (Auth lock).
      queueMicrotask(() => { void verify(request, session?.user.id) })
    }
  })
  void verify(initial)
  return () => { closed = true; generation++; data.subscription.unsubscribe() }
}
