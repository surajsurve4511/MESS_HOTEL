/** Real API adapter headers, cancellation and no-store transport; synthetic fetch only. Codex, 2026-10-08. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { restaurantApi } from '../lib/api';
const transport = vi.fn();
beforeEach(() => { transport.mockReset().mockResolvedValue({ ok: true, json: async () => [] }); vi.stubGlobal('fetch', transport); vi.stubGlobal('localStorage', { getItem: () => 'synthetic-token' }); });
afterEach(() => vi.unstubAllGlobals());
it.each(['orders','kitchen'])('%s adapter sends current credential, abort signal and no-store cache', async kind => {
    const signal = new AbortController().signal;
    if (kind === 'orders') await restaurantApi.getOrders({ messId: 'site-a', status: 'pending' }, signal);
    else await restaurantApi.getKOTs('site-a', signal);
    const [url, options] = transport.mock.calls[0];
    expect(url).toContain('messId=site-a'); expect(url).not.toContain('synthetic-token');
    expect(options).toMatchObject({ signal, cache: 'no-store', headers: { Authorization: 'Bearer synthetic-token' } });
});
it('kitchen locator cannot inject a second query parameter', async () => {
    await restaurantApi.getKOTs('site-a&messId=site-b'); expect(transport.mock.calls[0][0]).toContain('messId=site-a%26messId%3Dsite-b');
});
it('server denial remains an error with status for stopped feed retries', async () => {
    transport.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: 'Denied', code: 'LOCATION_ACCESS_DENIED' }) });
    await expect(restaurantApi.getOrders({ messId: 'site-a' })).rejects.toMatchObject({ status: 403, code: 'LOCATION_ACCESS_DENIED' });
});
it('an aborted transport never manufactures a successful empty response', async () => {
    transport.mockRejectedValue(new DOMException('Aborted','AbortError'));
    await expect(restaurantApi.getKOTs('site-a', new AbortController().signal)).rejects.toMatchObject({ name: 'AbortError' });
});
