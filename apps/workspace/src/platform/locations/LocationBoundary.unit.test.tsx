/** Render boundary states in memory, never a browser/device. Codex, 2026-10-02. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
const fixtures = vi.hoisted(() => ({ auth: {} as Record<string, unknown>, query: {} as Record<string, unknown> }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => fixtures.auth }))
vi.mock('@/lib/api', () => ({ messesApi: { list: vi.fn() } }))
vi.mock('@tanstack/react-query', () => ({ useQuery: vi.fn(() => fixtures.query) }))
import { useQuery } from '@tanstack/react-query'
import LocationBoundary from './LocationBoundary'

const site = { id: 'a', org_id: 'business-a', name: 'Real location', is_active: true }
function render(path = '/attendance') {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(LocationBoundary, { children: createElement('div', null, 'OPERATIONAL_SCREEN') })))
}
beforeEach(() => {
  fixtures.auth = { user: { id: 'owner' }, organization: { id: 'business-a', owner_id: 'owner', approval_status: 'active' }, activeMess: null, locationPreference: null, setMesses: vi.fn() }
  fixtures.query = { data: [], isPending: false, isSuccess: true, isError: false, isFetching: false, refetch: vi.fn() }
})
it('empty verified lists show setup instead of mounting a location-specific operation', () => {
  const html = render(); expect(html).toContain('No location selected'); expect(html).toContain('Set up your first location'); expect(html).not.toContain('OPERATIONAL_SCREEN')
})
it('staff empty states explain access without offering owner configuration', () => {
  fixtures.auth.user = { id: 'staff' }; const html = render(); expect(html).toContain('Ask your business owner'); expect(html).not.toContain('Set up your first location')
})
it('fetch errors cannot display stale operational data or a false empty business', () => {
  fixtures.query = { ...fixtures.query, data: [site], isError: true, isSuccess: false }; fixtures.auth.activeMess = site
  const html = render(); expect(html).toContain('Locations could not be loaded'); expect(html).not.toContain('OPERATIONAL_SCREEN'); expect(html).not.toContain('Create your first')
})
it('initial loading and refresh both suspend location-specific operations', () => {
  for (const state of [{ isPending: true }, { isFetching: true }]) {
    fixtures.query = { ...fixtures.query, data: [site], isPending: false, isFetching: false, ...state }; fixtures.auth.activeMess = site
    expect(render()).toContain('Verifying location access'); expect(render()).not.toContain('OPERATIONAL_SCREEN')
  }
})
it('a removed selection cannot render while reconciliation is pending', () => {
  fixtures.query.data = [site]; fixtures.auth.activeMess = { ...site, id: 'deleted' }
  expect(render()).not.toContain('OPERATIONAL_SCREEN')
})
it('a reconciled authorized active location permits the operation', () => {
  fixtures.query.data = [site]; fixtures.auth.activeMess = site
  expect(render()).toContain('OPERATIONAL_SCREEN')
})
it('setup remains reachable with no location and errors on its own screen', () => {
  expect(render('/messes')).toContain('OPERATIONAL_SCREEN')
})
it('unapproved businesses cannot mount operational screens', () => {
  for (const approval_status of ['pending', 'suspended']) {
    fixtures.auth.organization = { id: 'business-a', owner_id: 'owner', approval_status }
    expect(render()).toContain('Business operations unavailable'); expect(render()).not.toContain('OPERATIONAL_SCREEN')
  }
})
it('location query keys include the current business and identity', () => {
  render(); expect(vi.mocked(useQuery).mock.lastCall?.[0].queryKey).toEqual(['messes', 'business-a', 'owner'])
})

it('inactive existing locations are retained and do not look like a new empty business', () => {
  fixtures.query.data = [{ ...site, is_active: false }]
  const html = render()
  expect(html).toContain('No active location available')
  expect(html).toContain('existing locations are still recorded')
  expect(html).toContain('Review business locations')
  expect(html).not.toContain('Set up your first location')
  expect(html).not.toContain('OPERATIONAL_SCREEN')
})
it('staff with inactive locations receive access guidance without owner controls', () => {
  fixtures.auth.user = { id: 'staff' }
  fixtures.query.data = [{ ...site, is_active: false }]
  const html = render()
  expect(html).toContain('Ask your business owner to review')
  expect(html).not.toContain('Review business locations')
  expect(html).not.toContain('OPERATIONAL_SCREEN')
})
