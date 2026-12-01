/** Dashboard response/render regression tests in Node memory. Codex, 2026-10-02. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const fixtures = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({ activeMess: { id: 'location-a' } }) }))
vi.mock('@/lib/api', () => ({ analyticsApi: { dashboard: vi.fn() } }))
vi.mock('@tanstack/react-query', () => ({ useQuery: vi.fn(() => fixtures.query) }))
import DashboardPage from './DashboardPage'
import { useQuery } from '@tanstack/react-query'
import { analyticsApi } from '@/lib/api'
import { parseDashboardResponse } from '@/platform/reporting/dashboardResponse'

/** Build the field names emitted by the analytics endpoint, including timelineTrend. */
function payload() {
  return {
    subscribers: { active: 0, total: 0 },
    attendance: { present: 0, absent: 0, totalMarked: 0, byMeal: [] },
    tasks: { total: 0, completed: 0, inProgress: 0 },
    inventory: { outOfStock: 0, lowStock: 0 },
    revenue: { thisMonth: 0, paidInvoices: 0, unpaidInvoices: 0, outstandingDues: 0 },
    workers: 0, dishes: 0, recentTransactions: [],
    timelineTrend: [] as { date: string; present: number; absent: number }[],
  }
}
beforeEach(() => {
  fixtures.query = { data: payload(), isLoading: false, isError: false, refetch: vi.fn() }
  vi.mocked(analyticsApi.dashboard).mockReset()
})

it('a fresh location renders zero metrics and an empty timelineTrend without crashing', () => {
  const html = renderToStaticMarkup(createElement(DashboardPage))
  expect(html).toContain('MessMaster · Today')
  expect(html).toContain('No attendance data yet')
  expect(html).not.toContain('Recent Inventory Activity')
  expect(html).toContain('Active Subscribers')
})
it('attendance from the API timelineTrend renders without a legacy weekTrend field', () => {
  fixtures.query.data = { ...payload(), timelineTrend: [{ date: '2026-10-02', present: 3, absent: 1 }] }
  const html = renderToStaticMarkup(createElement(DashboardPage))
  expect(html).toContain('75%')
  expect(html).not.toContain('No attendance data yet')
})
it('discloses adjusted debt separately from money owed back, without claiming a refund',()=>{
  fixtures.query.data=parseDashboardResponse({...payload(),revenue:{...payload().revenue,outstandingDues:1500,memberCreditLiability:500}})
  const html=renderToStaticMarkup(createElement(DashboardPage))
  expect(html).toContain('Remaining monthly dues');expect(html).toContain('500 owed back, not refunded')
  expect(()=>parseDashboardResponse({...payload(),revenue:{...payload().revenue,memberCreditLiability:-1}})).toThrow()
})
it('legacy inventory fields remain parseable but do not expose extension widgets in MessMaster', () => {
  fixtures.query.data = parseDashboardResponse({ ...payload(), recentTransactions: [{
    type: 'in', qty: '2.50', created_at: '2026-10-02T10:30:00+05:30', ingredient_name: 'Rice', unit: 'kg',
  }] })
  const html = renderToStaticMarkup(createElement(DashboardPage))
  expect(html).not.toContain('Rice')
  expect(html).not.toContain("Today's Tasks")
  expect(html).not.toContain('No recent transactions')
})
it('failed requests show a visible retry state instead of claiming no location is selected', () => {
  fixtures.query = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() }
  const html = renderToStaticMarkup(createElement(DashboardPage))
  expect(html).toContain('Dashboard could not be loaded')
  expect(html).toContain('Retry')
  expect(html).not.toContain('No mess selected')
})
it('slow requests keep a visible loading status without accessing absent data', () => {
  fixtures.query = { data: undefined, isLoading: true, isError: false }
  const html = renderToStaticMarkup(createElement(DashboardPage))
  expect(html).toContain('Loading dashboard')
  expect(html).toContain('role="status"')
})
it.each([
  { timelineTrend: undefined },
  { timelineTrend: [{ date: 'invalid-date', present: 1, absent: 0 }] },
  { timelineTrend: [{ date: '2026-02-30', present: 1, absent: 0 }] },
  { attendance: { present: 0, absent: 0, byMeal: null } },
  { revenue: { thisMonth: null, outstandingDues: 0, paidInvoices: 0, unpaidInvoices: 0 } },
  { recentTransactions: null },
  { recentTransactions: [{ type: 'in', qty: 2, created_at: 'invalid-date' }] },
  { subscribers: { active: -1, total: 0 } },
])('incomplete or malformed dashboard data rejects safely: %j', patch => {
  expect(() => parseDashboardResponse({ ...payload(), ...patch })).toThrow('Dashboard response could not be verified. Please retry.')
})
it('the dashboard query binds the selected location, seven-day timeline and abort signal', async () => {
  renderToStaticMarkup(createElement(DashboardPage))
  const options = vi.mocked(useQuery).mock.lastCall?.[0] as {
    queryKey: string[]; queryFn: (context: { signal: AbortSignal }) => Promise<unknown>
  }
  const signal = new AbortController().signal
  vi.mocked(analyticsApi.dashboard).mockResolvedValueOnce(payload())
  await expect(options.queryFn({ signal })).resolves.toMatchObject({ timelineTrend: [] })
  expect(options.queryKey).toEqual(['dashboard-analytics', 'location-a'])
  expect(analyticsApi.dashboard).toHaveBeenCalledWith('location-a', '7d', signal)
  vi.mocked(analyticsApi.dashboard).mockResolvedValueOnce({ privateDiagnostic: 'must not render' } as never)
  await expect(options.queryFn({ signal })).rejects.toThrow('Dashboard response could not be verified. Please retry.')
})
