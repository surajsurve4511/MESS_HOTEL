/** Actual server-driven action controls rendered in Node, no browser automation. Codex, 2026-10-08. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const fixture = vi.hoisted(() => ({ canCreate: false, capabilityError: false, kitchenAction: false, feedError: false }));
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({ user: { id: 'actor' }, organization: { id: 'org' }, activeMess: { id: '20000000-0000-4000-8000-000000000001' } }) }));
vi.mock('@/hooks/useRestaurantCapabilities', () => ({ useRestaurantCapabilities: () => ({ value: { canCreateOrder: fixture.canCreate }, unavailable: fixture.capabilityError, refresh: () => {} }) }));
vi.mock('@/hooks/useRestaurantFeed', () => ({ restaurantContextKey: () => 'fixture-context', useRestaurantFeed: (_site: string, filter: string) => ({
    data: filter === '' ? [{ id: 'ticket', status: 'new', items: [], station: 'Fixture', created_at: '2026-10-08T00:00:00Z', can_update_status: fixture.kitchenAction }] : [],
    loading: false, unavailable: fixture.feedError, lastRefresh: null, refresh: () => {},
}) }));
import { OrderActionButtons, DownloadReceiptButton } from '../../components/restaurant/OrderStatusComponents';
import RestaurantOrdersPage, { PendingStaffOrderPanel, RestaurantPaymentTotal } from './pages/RestaurantOrdersPage';
import RestaurantKDSPage from './pages/RestaurantKDSPage';
import { staffOrderStorageKey, type StaffOrderDraft } from './staffOrderClient';
const orderScope = { userId: 'actor', organizationId: 'org', locationId: '20000000-0000-4000-8000-000000000001' };
const pendingDraft: StaffOrderDraft = {
    requestId: '10000000-0000-4000-8000-000000000001', messId: orderScope.locationId,
    orderType: 'takeaway', tableId: null, covers: 2, customerName: 'Example customer', customerPhone: null,
    items: [{ dishId: '30000000-0000-4000-8000-000000000001', dishName: 'Soup', quantity: 2, unitPrice: 100,
        variantName: 'Large', modifiers: [{ name: 'Extra herbs', price: 5 }], cookingNotes: 'Less salt' }],
};
let savedOrders: Map<string, string>;
const matchingButton = (html: string, label: string) => [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(match => match[0]).find(button => button.includes(label));
const action = (allowedTransitions?: string[]) => renderToStaticMarkup(createElement(OrderActionButtons, { orderId: 'fixture', currentStatus: 'pending', onSuccess: () => {}, allowedTransitions }));
beforeEach(() => {
    fixture.canCreate = fixture.capabilityError = fixture.kitchenAction = fixture.feedError = false;
    savedOrders = new Map();
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => savedOrders.get(key) ?? null });
});
afterEach(() => vi.unstubAllGlobals());
it('missing server hints cannot fall back to lifecycle-derived mutation buttons', () => expect(action()).toBe(''));
it('explicit empty hints leave the row read-only', () => expect(action([])).toBe(''));
it('known authorized hints show only the server-selected control', () => { const html = action(['confirmed']); expect(html).toContain('Confirm'); expect(html).not.toContain('Reject'); });
it('payment control needs its payment dialog and never falls back to a status-only action', () => {
    expect(action(['paid'])).toBe('');
    const html = renderToStaticMarkup(createElement(OrderActionButtons, { orderId: 'fixture', currentStatus: 'billed', allowedTransitions: ['paid'], onSuccess: () => {}, onPaymentClick: () => {} }));
    expect(html).toContain('Mark Paid');
});
it.each(['unknown','constructor','__proto__'])('untrusted hint %s does not invent mutation controls', status => expect(action([status])).toBe(''));
it('receipt download remains available for an already billed order', () => {
    expect(renderToStaticMarkup(createElement(DownloadReceiptButton, { orderId: 'fixture', currentStatus: 'billed' }))).toContain('Download Receipt');
});
it.each([false, true])('order creation buttons reflect verified server capability %j', allowed => {
    fixture.canCreate = allowed; const html = renderToStaticMarkup(createElement(RestaurantOrdersPage));
    const button = html.match(/<button[^>]*>[\s\S]*?New Order<\/button>/)?.[0]; expect(button).toBeDefined();
    expect(button?.includes('disabled=""')).toBe(!allowed);
});
it('unavailable capability verification hides ordering actions and shows Retry', () => {
    fixture.capabilityError = true; const html = renderToStaticMarkup(createElement(RestaurantOrdersPage));
    expect(html).toContain('could not be verified'); expect(html).toContain('Retry'); expect(html).not.toContain('New Order');
});
it.each([false, true])('kitchen mutation button reflects server capability %j', allowed => {
    fixture.kitchenAction = allowed; const html = renderToStaticMarkup(createElement(RestaurantKDSPage));
    const button = html.match(/<button[^>]*class="kds-action-btn"[^>]*>/)?.[0]; expect(button).toBeDefined();
    expect(button?.includes('disabled=""')).toBe(!allowed);
});
it('unverified kitchen read hides private rows and action controls', () => {
    fixture.feedError = true; const html = renderToStaticMarkup(createElement(RestaurantKDSPage));
    expect(html).toContain('Retry'); expect(html).not.toContain('kds-action-btn');
});
it.each([[105, 10, '115.00'], [0.1, 0.2, '0.30'], [105, 0, '105.00']])('payment collection displays bill %s plus tip %s as %s', (billTotal, tipAmount, payable) => {
    const html = renderToStaticMarkup(createElement(RestaurantPaymentTotal, { billTotal, tipAmount }));
    expect(html).toContain(`aria-label="Total to collect">₹${payable}</div>`);
    expect(html).toContain(`Bill ₹${billTotal.toFixed(2)} + tip ₹${tipAmount.toFixed(2)}`);
});
it('reload displays the saved request summary and recovery actions while blocking a fresh order', () => {
    fixture.canCreate = true;
    savedOrders.set(staffOrderStorageKey(orderScope), JSON.stringify(pendingDraft));
    const html = renderToStaticMarkup(createElement(RestaurantOrdersPage));
    expect(html).toContain('Order awaiting confirmation');
    expect(html).toContain('2 × Soup (Large) · Extra herbs · Less salt');
    expect(html).toContain(pendingDraft.requestId);
    expect(matchingButton(html, 'Retry same order')).not.toContain('disabled=""');
    expect(matchingButton(html, 'Cancel pending request')).not.toContain('disabled=""');
    expect(matchingButton(html, 'New Order')).toContain('disabled=""');
    expect(matchingButton(html, 'Create First Order')).toContain('disabled=""');
    expect(html).not.toContain('Place Order &amp; Send to Kitchen');
});
it('pending recovery stays visible during a feed outage but waits for verified create permissions', () => {
    fixture.feedError = true; fixture.capabilityError = true;
    savedOrders.set(staffOrderStorageKey(orderScope), JSON.stringify(pendingDraft));
    const html = renderToStaticMarkup(createElement(RestaurantOrdersPage));
    expect(html).toContain('Order awaiting confirmation');
    expect(matchingButton(html, 'Retry same order')).toContain('disabled=""');
    expect(matchingButton(html, 'Cancel pending request')).toContain('disabled=""');
    expect(html).toContain('Orders or permissions could not be verified');
});
it.each(['corrupt', 'unavailable'])('%s saved storage blocks creation and offers rechecking without discarding the record', kind => {
    fixture.canCreate = true;
    if (kind === 'corrupt') savedOrders.set(staffOrderStorageKey(orderScope), '{');
    else vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('Storage denied'); } });
    const html = renderToStaticMarkup(createElement(RestaurantOrdersPage));
    expect(html).toContain('The saved order request could not be verified');
    expect(html).toContain('Recheck saved request');
    expect(matchingButton(html, 'New Order')).toContain('disabled=""');
    expect(html).not.toContain('Retry same order');
    if (kind === 'corrupt') expect(savedOrders.get(staffOrderStorageKey(orderScope))).toBe('{');
});
it('another actor draft is absent from the current workspace and cannot block its independent order', () => {
    fixture.canCreate = true;
    savedOrders.set(staffOrderStorageKey({ ...orderScope, userId: 'other-actor' }), JSON.stringify(pendingDraft));
    const html = renderToStaticMarkup(createElement(RestaurantOrdersPage));
    expect(html).not.toContain('Example customer');
    expect(html).not.toContain(pendingDraft.requestId);
    expect(matchingButton(html, 'New Order')).not.toContain('disabled=""');
});
it('an in-flight recovery disables both retry and cancellation controls', () => {
    const html = renderToStaticMarkup(createElement(PendingStaffOrderPanel, {
        pending: { draft: pendingDraft, error: null }, busy: true, allowed: true, retry: () => {}, cancel: () => {}, recheck: () => {},
    }));
    expect(matchingButton(html, 'Checking order')).toContain('disabled=""');
    expect(matchingButton(html, 'Cancel pending request')).toContain('disabled=""');
});
