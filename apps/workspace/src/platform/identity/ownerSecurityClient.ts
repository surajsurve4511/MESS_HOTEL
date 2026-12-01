import { ownerSecurityStatusSchema, type OwnerSecurityStatus } from '@hospitalityos/contracts/owner-security'
interface SecurityAuth {
  getSession(): Promise<{ data: { session: { access_token: string; user: { id: string } } | null }; error: unknown }>
  getUser(token: string): Promise<{ data: { user: { id: string; email_confirmed_at?: string } | null }; error: unknown }>
}
/** Confirm current identity before publishing a credential; obsolete runs cannot overwrite a newer session. */
export async function loadOwnerSecurity(auth: SecurityAuth, actorId: string, organizationId: string, current: () => boolean,
  saveToken: (token: string) => void, request: () => Promise<OwnerSecurityStatus>): Promise<OwnerSecurityStatus> {
  if (!current()) throw Error('Your account access changed. Sign in again.')
  const session = await auth.getSession().catch(() => { throw Error('Session verification is unavailable. Please retry.') })
  if (!current() || session.error || session.data.session?.user.id !== actorId)
    throw Error('Sign in again before verifying sensitive access.')
  const token = session.data.session.access_token
  const identity = await auth.getUser(token).catch(() => { throw Error('Identity verification is unavailable. Please retry.') })
  if (!current() || identity.error || identity.data.user?.id !== actorId || !identity.data.user.email_confirmed_at)
    throw Error('Your account identity could not be verified. Sign in again.')
  saveToken(token)
  const value = await request()
  if (!current()) throw Error('Your account access changed. Sign in again.')
  const parsed = ownerSecurityStatusSchema.safeParse(value)
  if (!parsed.success || parsed.data.actorId !== actorId || parsed.data.organizationId !== organizationId)
    throw Error('Sensitive access could not be verified. Retry the security check.')
  return parsed.data
}
