/** Finance read failures and interrupted generation visibility. Codex, 2026-10-12. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const fixture = vi.hoisted(() => ({ failed: false, invalidate: vi.fn(), settled: undefined as undefined | (() => unknown) }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({ activeMess: { id: 'site' } }) }))
vi.mock('@tanstack/react-query', () => ({
    useQueryClient: () => ({ invalidateQueries: fixture.invalidate }),
    useQuery: () => ({ isError: fixture.failed, isLoading: false, refetch: vi.fn(), data: [{ id: 'invoice', subscriber_name: 'Synthetic member', remainingPaise: 10000, paidPaise: 0, billedPaise: 10000 }] }),
    useMutation: (options: { onSettled: () => unknown }) => { fixture.settled = options.onSettled; return { mutate: vi.fn(), isPending: false } },
}))
vi.mock('./CollectionModal', () => ({ default: () => null }))
vi.mock('./InvoiceLedger', () => ({ default: () => null, invoiceSettlementLabel: () => 'Due' }))
vi.mock('./CreditNoteControl', () => ({ default: () => null }))
import FinancePage from './pages/FinancePage'
beforeEach(() => { fixture.failed = false; fixture.invalidate.mockReset(); fixture.settled = undefined })
it('unverified invoice reads hide stale balances and collection rows with a retry action', () => {
    fixture.failed = true
    const html = renderToStaticMarkup(createElement(FinancePage))
    expect(html).toContain('Invoices could not be loaded')
    expect(html).toContain('Retry')
    expect(html).not.toContain('Synthetic member')
    expect(html).not.toContain('Pending Collection')
    expect(html).not.toContain('No invoices found')
})
it('verified reads expose the current member bills', () => {
    expect(renderToStaticMarkup(createElement(FinancePage))).toContain('Synthetic member')
})
it('completion or interruption refreshes committed member bills', async () => {
    renderToStaticMarkup(createElement(FinancePage))
    await fixture.settled?.()
    expect(fixture.invalidate).toHaveBeenCalledWith({ queryKey: ['invoices'] })
})
