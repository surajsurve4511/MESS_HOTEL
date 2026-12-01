import { beforeEach, expect, it, vi } from 'vitest'
import { createOwnerSecurityWatcher, type OwnerSecurityState } from './ownerSecurityWatcher'
const actor = '10000000-0000-4000-8000-000000000001', org = '10000000-0000-4000-8000-000000000002'
const verifiedAt = new Date(Date.now() - 10000).toISOString()
const status = { actorId: actor, organizationId: org, verifiedAt, expiresAt: new Date(Date.parse(verifiedAt) + 900000).toISOString() }
const flush = () => new Promise(resolve => setTimeout(resolve, 0))
let active: boolean, states: OwnerSecurityState[]
const hooks = { current: () => active, load: vi.fn(), existing: vi.fn(), enroll: vi.fn(), verify: vi.fn(), receive: (value: OwnerSecurityState) => states.push(value) }
beforeEach(() => {
  vi.clearAllMocks(); active = true; states = []
  hooks.load.mockResolvedValue(status); hooks.existing.mockResolvedValue('factor')
  hooks.enroll.mockResolvedValue({ id: 'factor', qrCode: '<svg/>', secret: 'SYNTHETIC-SETUP' })
  hooks.verify.mockResolvedValue(undefined)
})
const start = () => createOwnerSecurityWatcher(actor, org, hooks)
it('defers SDK work and adopts only bound recent server assurance', async () => {
  const watcher = start(); watcher.refresh(); expect(hooks.load).not.toHaveBeenCalled()
  await flush(); expect(states.at(-1)?.phase).toBe('ready'); expect(hooks.enroll).not.toHaveBeenCalled(); watcher.dispose()
})
it.each([
  { ...status, actorId: org }, { ...status, organizationId: actor },
  { ...status, expiresAt: verifiedAt }, { ...status, verifiedAt: 'invalid' },
  { ...status, verifiedAt: new Date(Date.now() + 10000).toISOString(), expiresAt: new Date(Date.now() + 910000).toISOString() },
  { ...status, verifiedAt: new Date(Date.now() - 1000000).toISOString(), expiresAt: new Date(Date.now() - 100000).toISOString() },
])('rejects wrong identity/business, malformed and expired/future assurance', async value => {
  hooks.load.mockResolvedValue(value); const watcher = start(); watcher.refresh(); await flush()
  expect(states.at(-1)?.phase).toBe('error'); expect(states.some(value => value.phase === 'ready')).toBe(false); watcher.dispose()
})
it('missing recent MFA reads the existing factor without enrolling', async () => {
  hooks.load.mockRejectedValue({ code: 'RECENT_MFA_REQUIRED' }); const watcher = start(); watcher.refresh(); await flush()
  expect(states.at(-1)?.phase).toBe('verify'); expect(states.at(-1)?.factorId).toBe('factor'); expect(hooks.enroll).not.toHaveBeenCalled(); watcher.dispose()
})
it('authority failure and outage do not expose enrollment as a bypass', async () => {
  hooks.load.mockRejectedValue(Error('Unavailable')); const watcher = start(); watcher.refresh(); await flush()
  expect(states.at(-1)?.phase).toBe('error'); expect(hooks.existing).not.toHaveBeenCalled(); watcher.dispose()
})
it('failed factor read is retryable and never ready', async () => {
  hooks.load.mockRejectedValue({ code: 'RECENT_MFA_REQUIRED' }); hooks.existing.mockRejectedValue(Error('private provider details'))
  const watcher = start(); watcher.refresh(); await flush(); expect(states.at(-1)?.error).not.toContain('private'); expect(states.at(-1)?.phase).toBe('error'); watcher.dispose()
})
it.each(['deny','dispose','refresh'])('late assurance is discarded after %s', async action => {
  let resolve!: (value: typeof status) => void
  hooks.load.mockImplementationOnce(() => new Promise(done => { resolve = done }))
  hooks.load.mockRejectedValue({ code: 'RECENT_MFA_REQUIRED' })
  const watcher = start(); watcher.refresh(); await flush(); watcher[action as 'deny' | 'dispose' | 'refresh']()
  resolve(status); await flush(); expect(states.some(value => value.phase === 'ready')).toBe(false); watcher.dispose()
})
it('scope loss before queued work prevents even the security read', async () => {
  const watcher = start(); watcher.refresh(); active = false; await flush()
  expect(hooks.load).not.toHaveBeenCalled(); expect(states.at(-1)?.phase).toBe('error'); watcher.dispose()
})
it('explicit refresh hides ready access synchronously and clears secrets', async () => {
  const watcher = start(); watcher.refresh(); await flush(); expect(states.at(-1)?.phase).toBe('ready')
  watcher.refresh(); expect(states.at(-1)?.phase).toBe('checking'); expect(states.at(-1)?.setup).toBeNull(); watcher.dispose()
})
it('a superseded identity check cannot publish an older credential for the security request',async()=>{
  let finish!: (value: typeof status) => void
  hooks.load.mockImplementationOnce((valid:()=>boolean)=>new Promise(resolve=>{
    finish=value=>{expect(valid()).toBe(false);resolve(value)}
  }))
  const watcher=start();watcher.refresh();await flush();watcher.deny();finish(status);await flush()
  expect(states.at(-1)?.phase).toBe('error');watcher.dispose()
})
it('enrollment requires an explicit action and only publishes current in-memory results', async () => {
  hooks.load.mockRejectedValue({ code: 'RECENT_MFA_REQUIRED' }); hooks.existing.mockResolvedValue(null)
  const watcher = start(); watcher.refresh(); await flush(); expect(hooks.enroll).not.toHaveBeenCalled()
  await watcher.enroll(); expect(states.at(-1)?.setup?.secret).toBe('SYNTHETIC-SETUP'); watcher.dispose()
})
it('late enrollment is cleared after an auth event and its continuation guard expires', async () => {
  hooks.load.mockRejectedValue({ code: 'RECENT_MFA_REQUIRED' }); hooks.existing.mockResolvedValue(null)
  let finish!: (value: { id: string; qrCode: string; secret: string }) => void
  hooks.enroll.mockImplementation(() => new Promise(resolve => { finish = resolve }))
  const watcher = start(); watcher.refresh(); await flush(); const operation = watcher.enroll()
  const valid = hooks.enroll.mock.calls[0][0]; expect(valid()).toBe(true); watcher.deny(); expect(valid()).toBe(false)
  finish({ id: 'factor', qrCode: '<svg/>', secret: 'SYNTHETIC-SETUP' }); await operation
  expect(states.at(-1)?.setup).toBeNull(); watcher.dispose()
})
it('challenge completion only opens access after a fresh server check', async () => {
  hooks.load.mockRejectedValueOnce({ code: 'RECENT_MFA_REQUIRED' })
  const watcher = start(); watcher.refresh(); await flush(); await watcher.verify('123456')
  expect(states.at(-1)?.phase).toBe('checking'); await flush(); expect(states.at(-1)?.phase).toBe('ready'); watcher.dispose()
})
it('challenge failure retains setup/factor and reports safe retry', async () => {
  hooks.load.mockRejectedValue({ code: 'RECENT_MFA_REQUIRED' }); hooks.verify.mockRejectedValue(Error('private details'))
  const watcher = start(); watcher.refresh(); await flush(); await watcher.verify('123456')
  expect(states.at(-1)?.phase).toBe('verify'); expect(states.at(-1)?.error).not.toContain('private'); watcher.dispose()
})
