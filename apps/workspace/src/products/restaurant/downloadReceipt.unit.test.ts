/** Receipt binary-response behavior without a browser, files or network. */
import { afterEach, expect, it, vi } from 'vitest';
import { downloadRestaurantReceipt, downloadThermalJob } from './downloadReceipt';
const id = '10000000-0000-4000-8000-000000000001';
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function setup(response: Response, token: string | null = 'synthetic-token') {
    const transport = vi.fn().mockResolvedValue(response), anchor = { href: '', download: '', click: vi.fn() };
    vi.stubGlobal('fetch', transport); vi.stubGlobal('localStorage', { getItem: () => token });
    vi.stubGlobal('document', { createElement: () => anchor });
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:synthetic');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    return { transport, anchor, create, revoke };
}
it('downloads actual PDF bytes and revokes the temporary object URL', async () => {
    const state = setup(new Response('%PDF-1.7 synthetic', { headers: { 'content-type': 'application/pdf' } }));
    await downloadRestaurantReceipt(id, 'ORD-0001');
    expect(state.transport.mock.calls[0][1].headers.Authorization).toBe('Bearer synthetic-token');
    expect(state.transport.mock.calls[0][0]).not.toContain('synthetic-token');
    expect(state.anchor.download).toBe('HospitalityOS-ORD-0001.pdf'); expect(state.anchor.click).toHaveBeenCalledOnce();
    expect(state.revoke).toHaveBeenCalledWith('blob:synthetic');
});
it('uses an identity-based filename instead of allowing arbitrary filename content', async () => {
    const state = setup(new Response('pdf', { headers: { 'content-type': 'application/pdf' } }));
    await downloadRestaurantReceipt(id, '../../unsafe'); expect(state.anchor.download).toBe(`HospitalityOS-${id}.pdf`);
});
it.each([['application/json', 200], ['text/html', 200], ['application/pdf', 403]])('rejects %s status %s without saving a file', async (type, status) => {
    const state = setup(new Response('not a receipt', { status, headers: { 'content-type': type } }));
    await expect(downloadRestaurantReceipt(id)).rejects.toThrow(); expect(state.create).not.toHaveBeenCalled();
});
it('does not fetch without an authenticated session', async () => {
    const state = setup(new Response(), null); await expect(downloadRestaurantReceipt(id)).rejects.toThrow('Sign in'); expect(state.transport).not.toHaveBeenCalled();
});
it('rejects path injection before any request', async () => {
    const state = setup(new Response()); await expect(downloadRestaurantReceipt('../other')).rejects.toThrow(); expect(state.transport).not.toHaveBeenCalled();
});

it('downloads raw printer bytes only through the authenticated fixed-kind endpoint', async () => {
    const state = setup(new Response(new Uint8Array([27, 64]), { headers: { 'content-type': 'application/octet-stream' } }));
    await downloadThermalJob(id, 'kot'); expect(state.transport.mock.calls[0][0]).toContain(`/orders/${id}/print/kot`);
    expect(state.anchor.download).toBe(`kot-${id}.escpos`);
});
