import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const fixture = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({ user: { id: 'actor' }, organization: { id: 'business' }, activeMess: { id: 'location', name: 'Test outlet', timezone: 'Asia/Kolkata' } }) }))
vi.mock('@tanstack/react-query', () => ({ useQuery: vi.fn(() => fixture.query) }))
vi.mock('@/lib/api', () => ({ restaurantApi: { dashboard: vi.fn(), getExpenses: vi.fn() } }))
import { useQuery } from '@tanstack/react-query'
import RestaurantFinancePage from './RestaurantFinancePage'
const render = () => renderToStaticMarkup(createElement(RestaurantFinancePage))
beforeEach(() => { fixture.query = { isPending: false, isError: false, data: { dashboard: { todayRevenue: 100, totalOrders: 1 }, expenses: [{ category: 'Groceries', amount: 40 }] }, refetch: vi.fn() } })
it('displays verified revenue, expenses and net profit', () => {
    const html = render()
    for (const amount of ['₹100', '₹40', '₹60']) expect(html).toContain(amount)
    expect(html).not.toContain('role="alert"')
})
it('a failed refresh hides retained financial totals and offers retry', () => {
    fixture.query.isError = true
    const html = render()
    expect(html).toContain('Financial totals could not be verified')
    expect(html).toContain('Retry financial totals')
    expect(html).not.toContain('₹100')
    expect(html).not.toContain('Net Profit')
})
it('a date or scope change without data shows loading instead of zero financial results', () => {
    fixture.query = { isPending: true, isError: false, data: undefined }
    const html = render()
    expect(html).toContain('Loading...')
    expect(html).not.toContain('₹0')
    const options = vi.mocked(useQuery).mock.lastCall?.[0]
    expect(options?.queryKey.slice(0, 4)).toEqual(['restaurant-finance', 'actor', 'business', 'location'])
})
