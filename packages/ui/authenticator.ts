/** Shared injected Supabase authenticator orchestration; creates no Auth client or persistent secret storage. */
export interface AuthenticatorSetup { id: string; qrCode: string; secret: string }
/** Supabase JS returns an SVG data URI; native providers may return raw SVG. */
export function authenticatorQrSource(value: string): string {
  if (/^data:image\/svg\+xml[;,]/i.test(value)) return value
  if (/^\s*<svg[\s>]/i.test(value) || /^\s*<svg\//i.test(value)) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`
  throw Error('Authenticator QR image could not be displayed. Use the setup key privately.')
}
interface Factor { id: string; factor_type: string; status: string; friendly_name?: string }
export interface AuthenticatorClient {
  getUser(): Promise<{ data: { user: { id: string; email_confirmed_at?: string } | null }; error?: unknown }>
  mfa: {
    listFactors(): Promise<{ data: { totp: { id: string }[]; all: Factor[] } | null; error?: unknown }>
    enroll(input: { factorType: 'totp'; friendlyName: string }): Promise<{ data: { id: string; totp?: { qr_code: string; secret: string } } | null; error?: unknown }>
    unenroll(input: { factorId: string }): Promise<{ error?: unknown }>
    challengeAndVerify(input: { factorId: string; code: string }): Promise<{ error?: unknown }>
  }
}
/** Checks surrounding awaited work reject another account and cancel obsolete UI operations. */
export function authenticatorClient(auth: AuthenticatorClient, friendlyName: string, current: () => boolean = () => true) {
  async function provider<T>(action: () => Promise<T>, message: string): Promise<T> {
    try { return await action() } catch { throw Error(message) }
  }
  async function assertAccount(actorId: string) {
    if (!current()) throw Error('The signed-in account changed or could not be verified. Refresh and sign in again.')
    const { data, error } = await provider(() => auth.getUser(), 'The signed-in account changed or could not be verified. Refresh and sign in again.')
    if (!current() || error || !actorId || data?.user?.id !== actorId || !data.user.email_confirmed_at)
      throw Error('The signed-in account changed or could not be verified. Refresh and sign in again.')
  }
  return {
    async existing(actorId: string): Promise<string | null> {
      await assertAccount(actorId)
      const { data, error } = await provider(() => auth.mfa.listFactors(), 'Could not read authenticators. Retry when the connection is available.')
      if (error || !data) throw Error('Could not read authenticators. Retry when the connection is available.')
      await assertAccount(actorId)
      return data.totp[0]?.id ?? null
    },
    async enroll(actorId: string): Promise<AuthenticatorSetup> {
      await assertAccount(actorId)
      const { data: factors, error } = await provider(() => auth.mfa.listFactors(), 'Could not read authenticators. Please retry.')
      if (error || !factors) throw Error('Could not read authenticators. Please retry.')
      await assertAccount(actorId)
      if (factors.totp.length) throw Error('An authenticator is already active. Refresh to verify it.')
      const unfinished = factors.all.find(factor => factor.factor_type === 'totp' && factor.status === 'unverified' && factor.friendly_name === friendlyName)
      if (unfinished) {
        await assertAccount(actorId)
        const { error: removalError } = await provider(() => auth.mfa.unenroll({ factorId: unfinished.id }), 'Could not replace unfinished enrollment. Please retry.')
        if (removalError) throw Error('Could not replace unfinished enrollment. Please retry.')
      }
      await assertAccount(actorId)
      const { data, error: enrollmentError } = await provider(() => auth.mfa.enroll({ factorType: 'totp', friendlyName }), 'Could not start authenticator setup. Please retry.')
      if (enrollmentError || !data?.totp) throw Error('Could not start authenticator setup. Confirm that TOTP MFA is enabled in Supabase.')
      await assertAccount(actorId)
      return { id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
    },
    async verify(actorId: string, factorId: string, code: string): Promise<void> {
      if (!/^[0-9]{6}$/.test(code) || !factorId) throw Error('Enter the six-digit authenticator code.')
      await assertAccount(actorId)
      const { error } = await provider(() => auth.mfa.challengeAndVerify({ factorId, code }), 'The code could not be verified. Check your authenticator and connection, then retry.')
      if (error) throw Error('The code could not be verified. Check your authenticator and connection, then retry.')
      await assertAccount(actorId)
    },
  }
}
