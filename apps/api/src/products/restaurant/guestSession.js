/** Current persisted QR capability checks, independent of order quota. Codex, 2026-10-08. */
import { verifySessionToken } from '../../lib/session.js';

export const guestUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const deny = (res, status, error) => res.status(status).json({ error });

/** Every request rechecks session/table/location binding and current closure/expiry. */
export function requireGuestSession(database, { ordering = false, settledAccess = false, enforceQuota = true } = {}) {
    return async (req, res, next) => {
        const header = req.headers.authorization;
        if (typeof header !== 'string' || !header.startsWith('Bearer ') || !header.slice(7)) return deny(res, 401, 'SESSION_REQUIRED');
        let decoded;
        try { decoded = verifySessionToken(header.slice(7)); }
        catch (error) { return deny(res, 401, error.message === 'SESSION_EXPIRED' ? 'SESSION_EXPIRED' : 'SESSION_INVALID'); }
        if (!decoded || ![decoded.sessionId, decoded.tableId, decoded.messId].every(guestUuid)) return deny(res, 401, 'SESSION_INVALID');
        try {
            const { data: session, error } = await database.from('table_sessions')
                .select('id, table_id, mess_id, is_active, expires_at, order_count, max_orders, closed_at, closure_reason').eq('id', decoded.sessionId).maybeSingle();
            if (error) return deny(res, 503, 'SESSION_UNAVAILABLE');
            if (!session || session.id !== decoded.sessionId || session.table_id !== decoded.tableId || session.mess_id !== decoded.messId) return deny(res, 401, 'SESSION_INVALID');
            // Closed capabilities permit only their own settled order reads/feedback until original expiry.
            if (session.is_active !== true && !(settledAccess && !ordering && session.is_active === false && session.closure_reason === 'settled' && Number.isFinite(Date.parse(session.closed_at)))) return deny(res, 401, 'SESSION_CLOSED');
            const expiry = Date.parse(session.expires_at);
            if (!Number.isFinite(expiry) || expiry <= Date.now()) return deny(res, 401, 'SESSION_EXPIRED');
            if (ordering && (!Number.isInteger(session.order_count) || !Number.isInteger(session.max_orders) || session.order_count < 0 || session.max_orders <= 0)) return deny(res, 503, 'SESSION_UNAVAILABLE');
            if (ordering && enforceQuota && session.order_count >= session.max_orders) return deny(res, 403, 'SESSION_ORDER_LIMIT');
            req.session = session;
            return next();
        } catch { return deny(res, 503, 'SESSION_UNAVAILABLE'); }
    };
}

/** Order IDs locate resources; the persisted capability supplies all authority predicates. */
export function guestOrderQuery(database, session, orderId, columns) {
    let query = database.from('restaurant_orders').select(columns).eq('id', orderId)
        .eq('session_id', session.id).eq('table_id', session.table_id).eq('mess_id', session.mess_id);
    if (session.is_active !== true) query = query.in('status', ['paid', 'completed']);
    return query.maybeSingle();
}
