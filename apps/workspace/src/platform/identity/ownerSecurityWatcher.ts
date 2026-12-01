/** Owner assurance controller; actor/business-bound results and enrollment stay in memory only. */
import { ownerSecurityStatusSchema, type OwnerSecurityStatus } from '@hospitalityos/contracts/owner-security'
import type { AuthenticatorSetup } from '@hospitalityos/ui/authenticator'

export interface OwnerSecurityState {
  phase: 'checking' | 'verify' | 'ready' | 'error'
  expiresAt: number | null
  factorId: string | null
  setup: AuthenticatorSetup | null
  error: string
  busy: boolean
}
export const initialOwnerSecurity: OwnerSecurityState = { phase: 'checking', expiresAt: null, factorId: null, setup: null, error: '', busy: true }
interface OwnerSecurityHooks {
  current(): boolean
  load(current: () => boolean): Promise<OwnerSecurityStatus>
  existing(): Promise<string | null>
  enroll(current: () => boolean): Promise<AuthenticatorSetup>
  verify(factorId: string, code: string, current: () => boolean): Promise<void>
  receive(state: OwnerSecurityState): void
}

/** No obsolete completion can reopen access after signout, scope change or newer verification. */
export function createOwnerSecurityWatcher(actorId: string, organizationId: string, hooks: OwnerSecurityHooks) {
  let generation = 0, live = true
  let state = { ...initialOwnerSecurity }
  const current = (run: number) => live && run === generation && hooks.current()
  function receive(next: OwnerSecurityState) { state = next; if (live) hooks.receive(next) }
  function invalid() { receive({ ...initialOwnerSecurity, phase: 'error', busy: false, error: 'Your account access changed. Sign in again.' }) }
  async function check(run: number) {
    if (!current(run)) { if (live && run === generation) invalid(); return }
    try {
      const value = ownerSecurityStatusSchema.parse(await hooks.load(() => current(run)))
      if (!current(run)) return
      const expiry = Date.parse(value.expiresAt), verified = Date.parse(value.verifiedAt)
      if (value.actorId !== actorId || value.organizationId !== organizationId || expiry <= Date.now() || verified > Date.now())
        throw Error('Sensitive access could not be verified. Retry the security check.')
      receive({ ...initialOwnerSecurity, phase: 'ready', busy: false, expiresAt: expiry })
    } catch (error) {
      if (!current(run)) return
      if (error && typeof error === 'object' && 'code' in error && error.code === 'RECENT_MFA_REQUIRED') {
        try {
          const factorId = await hooks.existing()
          if (current(run)) receive({ ...initialOwnerSecurity, phase: 'verify', busy: false, factorId })
        } catch { if (current(run)) receive({ ...initialOwnerSecurity, phase: 'error', busy: false, error: 'Could not read authenticators. Retry the security check.' }) }
      } else receive({ ...initialOwnerSecurity, phase: 'error', busy: false, error: error instanceof Error ? error.message : 'Security verification unavailable. Please retry.' })
    }
  }
  function refresh() {
    if (!live) return
    const run = ++generation
    receive({ ...initialOwnerSecurity })
    // Auth event listeners may call refresh; SDK work must happen outside their callback.
    queueMicrotask(() => { void check(run) })
  }
  return {
    refresh,
    deny() { if (live) { ++generation; invalid() } },
    async enroll() {
      if (!live || state.busy || state.phase !== 'verify' || state.factorId) return
      const run = ++generation
      receive({ ...state, busy: true, error: '' })
      try {
        const setup = await hooks.enroll(() => current(run))
        if (current(run)) receive({ ...state, factorId: setup.id, setup, busy: false })
      } catch { if (current(run)) receive({ ...state, busy: false, error: 'Could not start authenticator setup. Retry the security check.' }) }
    },
    async verify(code: string) {
      if (!live || state.busy || state.phase !== 'verify' || !state.factorId) return
      const run = ++generation, factorId = state.factorId
      receive({ ...state, busy: true, error: '' })
      try {
        await hooks.verify(factorId, code, () => current(run))
        if (current(run)) refresh()
      } catch { if (current(run)) receive({ ...state, busy: false, error: 'The code could not be verified. Check your authenticator and connection, then retry.' }) }
    },
    dispose() { live = false; ++generation; state = { ...initialOwnerSecurity } },
  }
}
