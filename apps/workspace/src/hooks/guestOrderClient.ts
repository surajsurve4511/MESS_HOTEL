import { API_BASE } from '../lib/apiBase';
/** Session-authorized guest polling with cancellation, no direct database subscription. Codex, 2026-10-08. */
export const GUEST_API_BASE = API_BASE;
export type GuestStatus = { orderId: string; status: string; etaMins: number | null };
export class GuestRequestError extends Error {
    readonly status: number;
    constructor(status: number) { super('Order tracking unavailable'); this.status = status; }
}
const statuses = new Set(['pending', 'confirmed', 'preparing', 'partially_ready', 'ready', 'served', 'completed', 'cancelled', 'rejected', 'paid', 'billed', 'bill_requested', 'voided']);

/** Only the minimal matching status response is adopted; capability stays in the header. */
export async function fetchGuestStatus(orderId: string, token: string, signal: AbortSignal): Promise<GuestStatus> {
    const response = await fetch(`${GUEST_API_BASE}/public/restaurant/order/${encodeURIComponent(orderId)}/status`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', credentials: 'omit', signal,
    });
    if (!response.ok) throw new GuestRequestError(response.status);
    const value: unknown = await response.json();
    const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    if (data.orderId !== orderId || typeof data.status !== 'string' || !statuses.has(data.status) ||
        (data.etaMins !== null && (typeof data.etaMins !== 'number' || !Number.isInteger(data.etaMins) || data.etaMins < 0))) throw new Error('Invalid order status response');
    return { orderId, status: data.status, etaMins: data.etaMins as number | null };
}

/** Serial polls start after completion; disposal suppresses even transports that ignore abort. */
export function watchGuestStatus(load: (signal: AbortSignal) => Promise<GuestStatus>, receive: (value: GuestStatus) => void, failure: () => void) {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    async function poll() {
        let retry = true;
        try { const value = await load(controller.signal); if (!disposed) receive(value); }
        catch (error) {
            if (disposed) return;
            failure();
            if (error instanceof GuestRequestError && [400, 401, 402, 403, 404].includes(error.status)) retry = false;
        }
        if (!disposed && retry) timer = setTimeout(() => { void poll(); }, 5000);
    }
    void poll();
    return () => { disposed = true; controller.abort(); if (timer !== undefined) clearTimeout(timer); };
}
