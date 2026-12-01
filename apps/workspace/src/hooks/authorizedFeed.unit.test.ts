/** Actor-bound serial refresh and row-scope tests, no browser/provider. Codex, 2026-10-08. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { locationFeedRows, pendingFeedState, watchAuthorizedFeed, FEED_POLL_MS } from './authorizedFeed';
const locationId = '10000000-0000-4000-8000-000000000001';
const row = { id: '20000000-0000-4000-8000-000000000001', mess_id: locationId, status: 'pending', created_at: '2026-10-08T10:00:00Z' };
const tick = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
it('an authority/filter change clears old rows and timestamp before a pending request', () => {
    const previous = { key: 'old scope', data: [row], loading: false, unavailable: false, lastRefresh: new Date() };
    expect(pendingFeedState(previous, 'new scope')).toEqual({ key: 'new scope', data: [], loading: true, unavailable: false, lastRefresh: null });
});
it('background refresh retains a successful same-scope snapshot without relabeling it', () => {
    const previous = { key: 'same scope', data: [row], loading: false, unavailable: false, lastRefresh: new Date() };
    expect(pendingFeedState(previous, 'same scope')).toEqual(previous);
});
it('accepts matching rows without inventing empty data or discarding legacy display fields', () => {
    expect(locationFeedRows([{ ...row, customer_name: 'TEST ONLY' }], locationId)).toEqual([{ ...row, customer_name: 'TEST ONLY' }]);
    expect(locationFeedRows([], locationId)).toEqual([]);
});
it.each([null, {}, { data: [] }, 'bad', [null], [{ ...row, id: 'bad' }], [{ ...row, mess_id: '30000000-0000-4000-8000-000000000001' }], [{ ...row, status: '' }], [{ ...row, created_at: undefined }], [row, row]])('rejects malformed, duplicate or foreign feed %j', value => {
    expect(() => locationFeedRows(value, locationId)).toThrow();
});
function hooks() { return { current: vi.fn(() => true), pending: vi.fn(), receive: vi.fn(), failure: vi.fn() }; }
it('reads immediately then waits after completion, with no overlapping requests', async () => {
    let resolve!: (value: string) => void; const load = vi.fn(() => new Promise<string>(done => { resolve = done; })); const observer = hooks();
    const watcher = watchAuthorizedFeed(load, observer); await vi.advanceTimersByTimeAsync(FEED_POLL_MS * 3);
    expect(load).toHaveBeenCalledOnce(); resolve('current'); await tick(); expect(observer.receive).toHaveBeenCalledWith('current');
    await vi.advanceTimersByTimeAsync(FEED_POLL_MS); expect(load).toHaveBeenCalledTimes(2); watcher.dispose();
});
it('manual refresh clicks coalesce into one following request', async () => {
    let resolve!: (value: string) => void; const load = vi.fn().mockImplementationOnce(() => new Promise<string>(done => { resolve = done; })).mockResolvedValue('next');
    const watcher = watchAuthorizedFeed(load, hooks()); watcher.refresh(); watcher.refresh(); watcher.refresh(); expect(load).toHaveBeenCalledOnce();
    resolve('first'); await tick(); expect(load).toHaveBeenCalledTimes(2); watcher.dispose();
});
it('manual refresh replaces a scheduled poll rather than doubling reads', async () => {
    const load = vi.fn().mockResolvedValue('current'); const watcher = watchAuthorizedFeed(load, hooks()); await tick();
    await vi.advanceTimersByTimeAsync(1000); watcher.refresh(); await tick(); expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(FEED_POLL_MS - 1000); expect(load).toHaveBeenCalledTimes(2); watcher.dispose();
});
it.each(['actor', 'business', 'location', 'permission revision', 'token'])('a delayed read after %s change clears data and never adopts', async () => {
    let resolve!: (value: string) => void; const observer = hooks(); const load = vi.fn(() => new Promise<string>(done => { resolve = done; }));
    const watcher = watchAuthorizedFeed(load, observer); observer.current.mockReturnValue(false); resolve('old private data'); await tick();
    expect(observer.receive).not.toHaveBeenCalled(); expect(observer.failure).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(FEED_POLL_MS * 2); expect(load).toHaveBeenCalledOnce(); watcher.dispose();
});
it('authority change before a scheduled poll blocks the request and clears prior data', async () => {
    const observer = hooks(), load = vi.fn().mockResolvedValue('current'); const watcher = watchAuthorizedFeed(load, observer); await tick();
    observer.current.mockReturnValue(false); await vi.advanceTimersByTimeAsync(FEED_POLL_MS);
    expect(load).toHaveBeenCalledOnce(); expect(observer.failure).toHaveBeenCalledOnce(); watcher.dispose();
});
it('disposal aborts an in-flight read and ignores transports that disregard abort', async () => {
    let resolve!: (value: string) => void; let signal!: AbortSignal; const observer = hooks();
    const watcher = watchAuthorizedFeed(current => { signal = current; return new Promise<string>(done => { resolve = done; }); }, observer);
    watcher.dispose(); expect(signal.aborted).toBe(true); resolve('old'); await tick(); expect(observer.receive).not.toHaveBeenCalled(); expect(observer.failure).not.toHaveBeenCalled();
});
it('disposal clears the timer and suppresses late failures', async () => {
    const load = vi.fn().mockResolvedValue('current'); const watcher = watchAuthorizedFeed(load, hooks()); await tick(); watcher.dispose();
    await vi.advanceTimersByTimeAsync(FEED_POLL_MS * 2); expect(load).toHaveBeenCalledOnce();
    let reject!: (error: Error) => void; const observer = hooks();
    const pending = watchAuthorizedFeed(() => new Promise<string>((_done, fail) => { reject = fail; }), observer); pending.dispose(); reject(Error('old failure')); await tick();
    expect(observer.failure).not.toHaveBeenCalled();
});
it.each([400, 401, 402, 403, 404, 410])('denial %s clears data and stops automatic polling; explicit Retry is allowed', async status => {
    const observer = hooks(), load = vi.fn().mockRejectedValue({ status }); const watcher = watchAuthorizedFeed(load, observer); await tick();
    await vi.advanceTimersByTimeAsync(FEED_POLL_MS * 2); expect(load).toHaveBeenCalledOnce(); expect(observer.failure).toHaveBeenCalledOnce();
    load.mockResolvedValue('allowed'); watcher.refresh(); await tick(); expect(observer.receive).toHaveBeenCalledWith('allowed'); watcher.dispose();
});
it('transient outage clears data, retains an honest error, and can recover', async () => {
    const observer = hooks(), load = vi.fn().mockRejectedValueOnce({ status: 503 }).mockResolvedValue('recovered');
    const watcher = watchAuthorizedFeed(load, observer); await tick(); expect(observer.failure).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(FEED_POLL_MS); expect(observer.receive).toHaveBeenCalledWith('recovered'); watcher.dispose();
});

it.each([{allowed_transitions:'paid'},{allowed_transitions:[1]},{can_update_status:'true'}])('malformed action hints %j cannot be adopted',patch=>{
    expect(()=>locationFeedRows([{...row,...patch}],locationId)).toThrow();
});
it('explicit read-only and authorized action hints survive validation',()=>{
    const value={...row,allowed_transitions:[],can_update_status:false};
    expect(locationFeedRows([value],locationId)).toEqual([value]);
});
