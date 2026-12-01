/** Capability schema, scope and transport verification; no browser/provider. Codex, 2026-10-08. */
import { afterEach, expect, it, vi } from 'vitest';
import { capabilitiesForLocation } from './useRestaurantCapabilities';
import { restaurantApi } from '../lib/api';
const siteA = '30000000-0000-4000-8000-000000000001', siteB = '30000000-0000-4000-8000-000000000002';
afterEach(() => vi.unstubAllGlobals());
it.each([true, false])('current-location capability preserves explicit boolean %j', canCreateOrder => {
    expect(capabilitiesForLocation({ locationId: siteA, canCreateOrder }, siteA)).toEqual({ locationId: siteA, canCreateOrder });
});
it.each([null, {}, { locationId: siteB, canCreateOrder: true }, { locationId: siteA, canCreateOrder: 'true' }, { locationId: 'bad', canCreateOrder: true }, { locationId: siteA, canCreateOrder: true, actor: 'attacker' }])('unverified capability %# cannot unlock order creation', value => {
    expect(() => capabilitiesForLocation(value, siteA)).toThrow();
});
it('capability transport uses bearer, abort and no-store without query credential or locator injection', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ locationId: siteA, canCreateOrder: true }) });
    vi.stubGlobal('fetch', fetcher); vi.stubGlobal('localStorage', { getItem: () => 'synthetic-token' });
    const signal = new AbortController().signal; await restaurantApi.getCapabilities(`${siteA}&actor=attacker`, signal);
    expect(fetcher.mock.calls[0][0]).toContain('%26actor%3Dattacker'); expect(fetcher.mock.calls[0][0]).not.toContain('synthetic-token');
    expect(fetcher.mock.calls[0][1]).toMatchObject({ signal, cache: 'no-store', headers: { Authorization: 'Bearer synthetic-token' } });
});
