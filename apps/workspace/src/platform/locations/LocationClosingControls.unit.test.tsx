/** Closing confirmation states, Node rendering only. Codex, 2026-10-02. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const fixture = vi.hoisted(() => ({ user: 'owner', mutation: {} as Record<string, unknown> }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({ user: { id: fixture.user }, organization: { id: 'business', owner_id: 'owner' } }) }))
vi.mock('@/lib/api', () => ({ messesApi: { beginClosing: vi.fn() } }))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }), useMutation: () => fixture.mutation }))
import LocationClosingControls from './LocationClosingControls'
function render(state?: string) { return renderToStaticMarkup(createElement(LocationClosingControls, { locationId: 'location', lifecycleState: state })) }
beforeEach(() => { fixture.user = 'owner'; fixture.mutation = { isSuccess: false, isPending: false, isError: false } })
afterEach(() => { vi.unstubAllGlobals() })
it('unknown migration/state never enables a closing action', () => {
  expect(render()).toContain('unavailable until'); expect(render()).not.toContain('<form')
})
it('staff do not receive owner closing controls', () => { fixture.user = 'staff'; expect(render('active')).toBe('') })
it('owners must provide a bounded reason and explicit confirmation', () => {
  const html = render('active'); expect(html).toContain('Closure reason'); expect(html).toContain('maxLength="500"')
  expect(html).toContain('type="checkbox"'); expect(html).toContain('disabled=""'); expect(html).toContain('Reopening is not available')
})
it('existing closing state shows closeout instructions without another action', () => {
  const html = render('closing'); expect(html).toContain('Finish existing obligations'); expect(html).not.toContain('<form')
})
it('a verified successful closing response shows closeout instructions while the list refreshes', () => {
  fixture.mutation.isSuccess = true; expect(render('active')).toContain('This location is closing')
})
it('missing secure-context UUID support cannot crash the checklist', () => {
  vi.stubGlobal('crypto', {})
  const html = render('active'); expect(html).toContain('HTTPS or localhost'); expect(html).toContain('disabled=""')
})
