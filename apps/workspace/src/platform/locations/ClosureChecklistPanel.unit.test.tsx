/** Checklist contracts/render states in Node memory, not browser automation. Codex, 2026-10-02. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { closureChecklistSchema, closureCountKeys, type ClosureChecklist } from '@hospitalityos/contracts/locations'
const fixtures = vi.hoisted(() => ({ auth: {} as Record<string, unknown>, query: {} as Record<string, unknown> }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => fixtures.auth }))
vi.mock('@/lib/api', () => ({ messesApi: { closureChecklist: vi.fn() } }))
vi.mock('@tanstack/react-query', () => ({ useQuery: vi.fn(() => fixtures.query), useQueryClient: () => ({ invalidateQueries: vi.fn() }), useMutation: () => ({ isSuccess: false }) }))
import { useQuery } from '@tanstack/react-query'
import { messesApi } from '@/lib/api'
import ClosureChecklistPanel from './ClosureChecklistPanel'

const id = '20000000-0000-4000-8000-000000000001'
const data = (): ClosureChecklist => ({ locationId: id, generatedAt: '2026-10-02T12:00:00Z', canArchive: false, coverage: 'legacy_readiness_only', counts: Object.fromEntries(closureCountKeys.map(key => [key, 0])) as ClosureChecklist['counts'] })
function render() { return renderToStaticMarkup(createElement(ClosureChecklistPanel, { locationId: id, locationName: 'Real branch', onClose: vi.fn() })) }
beforeEach(() => {
  fixtures.auth = { user: { id: 'owner' }, organization: { id: 'business-a', owner_id: 'owner' } }
  fixtures.query = { data: data(), isPending: false, isFetching: false, isError: false, refetch: vi.fn() }
})
it('complete counts display without any closure/archive action, including zero-obligation cases', () => {
  const html = render(); expect(html).toContain('Real branch'); expect(html).toContain('Active or paused members')
  expect(html).toContain('Archive is available only when the authoritative closeout check permits it'); expect(html).not.toContain('Archive location')
  expect((html.match(/<dt>/g) ?? []).length).toBe(closureCountKeys.length)
})
it('loading and errors never display cached counts as a current successful assessment', () => {
  fixtures.query.isFetching = true; expect(render()).toContain('Loading current obligations'); expect(render()).not.toContain('<dt>')
  fixtures.query.isFetching = false; fixtures.query.isError = true
  expect(render()).toContain('No location status was changed'); expect(render()).not.toContain('<dt>')
})
it('query scope includes organization, identity and target location', () => {
  render(); expect(vi.mocked(useQuery).mock.lastCall?.[0].queryKey).toEqual(['closure-checklist', 'business-a', 'owner', id])
})
it('staff cannot enable owner-only checklist requests', () => {
  fixtures.auth.user = { id: 'staff' }; render(); expect(vi.mocked(useQuery).mock.lastCall?.[0].enabled).toBe(false)
})
it('response validation rejects missing, fractional, negative, unsafe and archive-authorizing results', () => {
  for (const candidate of [null, {}, { ...data(), canArchive: true }, { ...data(), counts: {} }, ...[-1, 1.5, Number.MAX_SAFE_INTEGER + 1].map(value => ({ ...data(), counts: { ...data().counts, active_members: value } }))]) expect(closureChecklistSchema.safeParse(candidate).success).toBe(false)
})
it('the actual query parses the complete contract and passes its cancellation signal', async () => {
  render(); const options = vi.mocked(useQuery).mock.lastCall?.[0] as unknown as { queryFn: (context: { signal: AbortSignal }) => Promise<unknown> }
  const signal = new AbortController().signal
  vi.mocked(messesApi.closureChecklist).mockResolvedValueOnce(data())
  await expect(options.queryFn({ signal })).resolves.toEqual(data())
  expect(messesApi.closureChecklist).toHaveBeenCalledWith(id, signal)
  vi.mocked(messesApi.closureChecklist).mockResolvedValueOnce({})
  await expect(options.queryFn({ signal })).rejects.toThrow()
})
