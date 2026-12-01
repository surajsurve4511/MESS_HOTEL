/** Scope legacy RPC replay receipts before returning private order identifiers. Codex, 2026-10-08. */
import { isDeepStrictEqual } from 'node:util';
import { guestUuid } from './guestSession.js';

/** Optional legacy keys remain compatible; malformed/oversized keys never reach the RPC. */
export function validGuestRetryKey(value) {
    return value === undefined || value === null || (typeof value === 'string' && value.length > 0 && value.length <= 200);
}

/** A service RPC result is a locator, not guest authorization for a replay. */
export function validGuestRpcResult(value) {
    return value && typeof value === 'object' && guestUuid(value.order_id) && typeof value.deduplicated === 'boolean';
}

/** Both success-replay and unique-key recovery use the same current-session predicates. */
export async function respondGuestReplay(database, req, res, { orderId, key }) {
    try {
        const session = req.session;
        let query = database.from('restaurant_orders').select('id, order_number, status, total_amount, guest_request')
            .eq('session_id', session.id).eq('table_id', session.table_id).eq('mess_id', session.mess_id);
        query = orderId ? query.eq('id', orderId) : query.eq('idempotency_key', key);
        const { data, error } = await query.maybeSingle();
        if (error) return res.status(503).json({ error: 'ORDER_REPLAY_UNAVAILABLE' });
        if (!data) return res.status(409).json({ error: 'ORDER_REPLAY_SCOPE_CONFLICT' });
        if (!req.guestRequest || !isDeepStrictEqual(data.guest_request, req.guestRequest)) return res.status(409).json({ error: 'ORDER_REPLAY_CONFLICT' });
        return res.status(200).json({ orderId: data.id, orderNumber: data.order_number, status: data.status, totalAmount: data.total_amount, deduplicated: true });
    } catch { return res.status(503).json({ error: 'ORDER_REPLAY_UNAVAILABLE' }); }
}
