/** Workspace display failures and query isolation, in Node memory. Codex, 2026-10-07. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'

const fixture = vi.hoisted(() => ({ auth: {} as Record<string, unknown>, queries: [] as Record<string, unknown>[], options: [] as Record<string, unknown>[], request: vi.fn() }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => fixture.auth }))
vi.mock('@tanstack/react-query', () => ({ useQuery: (options: Record<string, unknown>) => { fixture.options.push(options); return fixture.queries[(fixture.options.length - 1) % 3] } }))
vi.mock('@/features/products/api', () => ({ platformRequest: fixture.request }))
vi.mock('@/features/products/checkout', () => ({ startCheckout: vi.fn() }))
import ProductWorkspacePage from './ProductWorkspacePage'
import WorkspaceWelcome from './WorkspaceWelcome'

const subscription = { id: 'synthetic', product_id: 'mess', plan_id: 'starter', status: 'trial', current_period_end: '2099-01-01', provider_subscription_id: null, cancel_at_period_end: false }
const success = (data: unknown) => ({ data, isPending: false, isSuccess: true, isError: false, isFetching: false, refetch: vi.fn().mockResolvedValue({}) })
const failed = () => ({ isPending: false, isSuccess: false, isError: true, isFetching: false, refetch: vi.fn().mockResolvedValue({}) })
const render = () => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ProductWorkspacePage)))

beforeEach(() => {
  fixture.options.length = 0; fixture.request.mockReset();
  fixture.auth = { organization: { id: 'org-a', owner_id: 'owner-a', name: 'Synthetic business', approval_status: 'active' }, user: { id: 'owner-a' }, activeMess: { name: 'Synthetic location' } }
  const disabled = { allowed: false, mode: 'disabled', reason: 'Preview or unavailable' }
  fixture.queries = [success({ subscriptions: [subscription] }), success({ data: [] }), success({ checkout: { mess: { allowed: true, mode: 'test', reason: 'Test only' }, restaurant: disabled, room_service: disabled } })]
})
it('shows approved setup, a real location and the active product without fake totals', () => {
  const html = render(); expect(html).toContain('Approved for operations'); expect(html).toContain('Synthetic location');
  expect(html).toContain('Open MessMaster'); expect(html).toContain('Test checkout');
  expect(html).toContain('<details'); expect(html).not.toContain('999 members');
})
it('does not present product loading as not activated or payment history loading as empty', () => {
  const pending = { isPending: true, isSuccess: false, isError: false, isFetching: true }
  fixture.queries = [pending, pending, pending]
  const html = render(); expect(html).toContain('Loading product access'); expect(html).toContain('Loading subscription events');
  expect(html).not.toContain('Not activated'); expect(html).not.toContain('No subscription payment events yet'); expect(html).not.toContain('Start 14-day trial');
})
it('payment-history failure preserves verified operational entry but never says the ledger is empty', () => {
  fixture.queries[1] = failed(); const html = render();
  expect(html).toContain('Open MessMaster'); expect(html).toContain('Payment history could not be loaded'); expect(html).not.toContain('No subscription payment events yet');
})
it('checkout failure leaves product entry usable and disables checkout actions', () => {
  fixture.queries[2] = failed(); const html = render();
  expect(html).toContain('Open MessMaster'); expect(html).toContain('Checkout availability is temporarily unavailable'); expect(html).not.toContain('Test checkout');
})
it('failed product verification hides cached product actions and offers retry', () => {
  fixture.queries[0] = { ...failed(), data: { subscriptions: [subscription] } }; const html = render();
  expect(html).toContain('Retry workspace'); expect(html).not.toContain('Open MessMaster'); expect(html).not.toContain('Start 14-day trial'); expect(html).not.toContain('Test checkout');
})
it('pending approval and staff accounts never receive billing actions', () => {
  fixture.auth.organization = { id: 'org-a', owner_id: 'owner-a', approval_status: 'pending' }
  let html = render(); expect(html).not.toContain('Test checkout'); expect(html).not.toContain('Open MessMaster');
  fixture.auth.organization = { id: 'org-a', owner_id: 'another-owner', approval_status: 'active' }
  html = render(); expect(html).not.toContain('Test checkout'); expect(html).toContain('Your owner manages product activation');
})
it('all read queries include identity and business and forward cancellation', async () => {
  render(); const controller = new AbortController();
  for (const options of fixture.options) {
    expect(options.queryKey).toEqual(expect.arrayContaining(['owner-a', 'org-a'])); expect(options.enabled).toBe(true);
    const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>;
    await queryFn({ signal: controller.signal });
    expect(fixture.request.mock.calls.at(-1)?.at(-1)).toBe(controller.signal);
  }
  expect(fixture.request.mock.calls.map(call => call[0])).toEqual(['/products', '/saas-billing/history', '/saas-billing/checkout-status']);
})
it('missing identity disables every request', () => {
  fixture.auth.user = null; render(); expect(fixture.options.every(options => options.enabled === false)).toBe(true);
})
it('setup never invents a location and exposes no owner setup link to staff', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(WorkspaceWelcome, { owner: false, approved: true, locationName: null, messActive: false, verified: true })));
  expect(html).toContain('Choose or review a location'); expect(html).not.toContain('href="/messes"'); expect(html).not.toContain('Open MessMaster');
})
