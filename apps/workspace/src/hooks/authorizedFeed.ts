/** Serial API refresh with authority binding and late-response rejection. Codex, 2026-10-08. */
import { z } from 'zod';
export const FEED_POLL_MS = 10000;
export interface ScopedFeedRow { id: string; mess_id: string; status: string; created_at: string }
export interface FeedState<T> { key: string; data: T[]; loading: boolean; unavailable: boolean; lastRefresh: Date | null }
/** Never attach the next authority key to a previous authority's private rows. */
export function pendingFeedState<T>(previous: FeedState<T>, key: string): FeedState<T> {
    return previous.key === key ? { ...previous, loading: previous.lastRefresh === null } : { key, data: [], loading: true, unavailable: false, lastRefresh: null };
}
const rowSchema = z.object({
    id: z.uuid(), mess_id: z.uuid(), status: z.string().min(1), created_at: z.string().min(1),
    allowed_transitions: z.array(z.string()).optional(), can_update_status: z.boolean().optional(),
}).passthrough();

/** Validate row identities and location; other legacy display fields retain their existing contracts. */
export function locationFeedRows<T extends ScopedFeedRow>(input: unknown, locationId: string): T[] {
    const rows = z.array(rowSchema).parse(input);
    if (rows.some(row => row.mess_id !== locationId) || new Set(rows.map(row => row.id)).size !== rows.length) throw Error('Feed scope mismatch');
    return rows as T[];
}
export interface FeedObserver<T> {
    current: () => boolean;
    pending: () => void;
    receive: (value: T) => void;
    failure: () => void;
}
/** Permission/not-found/product denial stops retries until an explicit refresh. */
function retryable(error: unknown) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
    return ![400, 401, 402, 403, 404, 410].includes(status as number);
}

/** One in-flight read; manual clicks coalesce, disposal aborts and invalid authority clears state. */
export function watchAuthorizedFeed<T>(load: (signal: AbortSignal) => Promise<T>, observer: FeedObserver<T>) {
    let disposed = false, running = false, queued = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const active = () => !disposed && observer.current();
    async function read() {
        if (disposed) return;
        if (!active()) { observer.failure(); return; }
        running = true; controller = new AbortController(); observer.pending();
        let retry = true;
        try { const data = await load(controller.signal); if (active()) observer.receive(data); else if (!disposed) observer.failure(); }
        catch (error) { if (!disposed) observer.failure(); retry = retryable(error); }
        finally { running = false; }
        if (!active()) return;
        if (queued) { queued = false; void read(); }
        else if (retry) timer = setTimeout(() => { timer = undefined; void read(); }, FEED_POLL_MS);
    }
    function refresh() {
        if (disposed) return;
        if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
        if (running) queued = true; else void read();
    }
    refresh();
    return { refresh, dispose() { disposed = true; queued = false; controller?.abort(); if (timer !== undefined) clearTimeout(timer); } };
}
