/** Serial polling, late-response rejection and capability-safe transport; no browser. Codex, 2026-10-08. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchGuestStatus, GuestRequestError, watchGuestStatus } from './guestOrderClient';
const value = { orderId: 'order-a', status: 'preparing', etaMins: 5 };
const tick = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('transmits capability only as a header with no caching or database call', async () => {
    const transport = vi.fn().mockResolvedValue({ ok: true, json: async () => value }); vi.stubGlobal('fetch', transport);
    const signal = new AbortController().signal;
    expect(await fetchGuestStatus('order-a', 'capability', signal)).toEqual(value);
    expect(transport.mock.calls[0][0]).toMatch(/\/order\/order-a\/status$/);
    expect(transport.mock.calls[0][0]).not.toContain('capability');
    expect(transport.mock.calls[0][1]).toEqual({ headers: { Authorization: 'Bearer capability' }, cache: 'no-store', credentials: 'omit', signal });
});
it.each([{ orderId: 'order-b' }, { status: 'unexpected' }, { etaMins: -1 }, { etaMins: 1.2 }, { etaMins: '5' }, { etaMins: undefined }])('rejects mismatched/malformed response %j', async patch => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...value, ...patch }) }));
    await expect(fetchGuestStatus('order-a', 'capability', new AbortController().signal)).rejects.toThrow('Invalid order');
});
it('HTTP denial never adopts a success-looking response', async () => {
    const json = vi.fn().mockResolvedValue(value); vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json }));
    await expect(fetchGuestStatus('order-a', 'capability', new AbortController().signal)).rejects.toMatchObject({ status: 401 });
    expect(json).not.toHaveBeenCalled();
});
it('does not overlap polls and schedules the next read after completion', async () => {
    let resolve!: (data: typeof value) => void;
    const load = vi.fn(() => new Promise<typeof value>(done => { resolve = done; })); const receive = vi.fn();
    const stop = watchGuestStatus(load, receive, vi.fn()); await vi.advanceTimersByTimeAsync(20000);
    expect(load).toHaveBeenCalledOnce(); resolve(value); await tick(); expect(receive).toHaveBeenCalledWith(value);
    await vi.advanceTimersByTimeAsync(4999); expect(load).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1); expect(load).toHaveBeenCalledTimes(2); stop();
});
it('cleanup aborts and suppresses a response even if the transport ignores abort', async () => {
    let resolve!: (data: typeof value) => void; let signal!: AbortSignal;
    const receive = vi.fn(), failure = vi.fn();
    const stop = watchGuestStatus(current => { signal = current; return new Promise(done => { resolve = done; }); }, receive, failure);
    stop(); expect(signal.aborted).toBe(true); resolve(value); await tick(); await vi.advanceTimersByTimeAsync(10000);
    expect(receive).not.toHaveBeenCalled(); expect(failure).not.toHaveBeenCalled();
});
it('an old session response cannot overwrite the replacement watcher', async () => {
    let old!: (data: typeof value) => void; const receive = vi.fn();
    const dispose = watchGuestStatus(() => new Promise(done => { old = done; }), receive, vi.fn()); dispose();
    const stop = watchGuestStatus(async () => ({ ...value, orderId: 'order-b' }), receive, vi.fn()); await tick();
    old(value); await tick(); expect(receive).toHaveBeenCalledOnce(); expect(receive).toHaveBeenCalledWith({ ...value, orderId: 'order-b' }); stop();
});
it.each([400, 401, 402, 403, 404])('denial %s clears current state and stops polling', async status => {
    const load = vi.fn().mockRejectedValue(new GuestRequestError(status)), receive = vi.fn(), failure = vi.fn();
    const stop = watchGuestStatus(load, receive, failure); await tick(); await vi.advanceTimersByTimeAsync(20000);
    expect(load).toHaveBeenCalledOnce(); expect(failure).toHaveBeenCalledOnce(); expect(receive).not.toHaveBeenCalled(); stop();
});
it('temporary outage exposes failure and can recover on the next serial read', async () => {
    const load = vi.fn().mockRejectedValueOnce(new GuestRequestError(503)).mockResolvedValue(value); const receive = vi.fn(), failure = vi.fn();
    const stop = watchGuestStatus(load, receive, failure); await tick(); expect(failure).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000); expect(receive).toHaveBeenCalledWith(value); stop();
});
it('disposal clears scheduled retries and suppresses late failures', async () => {
    const load = vi.fn().mockResolvedValue(value); const stop = watchGuestStatus(load, vi.fn(), vi.fn()); await tick(); stop();
    await vi.advanceTimersByTimeAsync(20000); expect(load).toHaveBeenCalledOnce();
    let reject!: (error: Error) => void; const failure = vi.fn();
    const dispose = watchGuestStatus(() => new Promise((_resolve, fail) => { reject = fail; }), vi.fn(), failure);
    dispose(); reject(new GuestRequestError(503)); await tick(); expect(failure).not.toHaveBeenCalled();
});
