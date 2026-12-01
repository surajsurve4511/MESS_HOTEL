/** Minimal session-scoped guest status and feedback. Codex, 2026-10-08. */
import express from 'express';
import database from '../../platform/data/supabase.js';
import { verifyPublicLocationProduct } from '../../platform/subscriptions/products.js';
import { guestOrderQuery, guestUuid, requireGuestSession } from './guestSession.js';

const router = express.Router();
const failure = (res, status, error) => res.status(status).json({ error });
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

/** Product suspension/expiry is checked for each read/write, including an already issued session. */
async function requireGuestProduct(req, res, next) {
    try {
        if (!await verifyPublicLocationProduct(req.session.mess_id, 'restaurant')) return failure(res, 402, 'PRODUCT_INACTIVE');
        return next();
    } catch { return failure(res, 503, 'PRODUCT_UNAVAILABLE'); }
}

router.get('/order/:orderId/status', requireGuestSession(database, { settledAccess: true }), requireGuestProduct, async (req, res) => {
    if (!guestUuid(req.params.orderId)) return failure(res, 400, 'INVALID_ORDER');
    try {
        const { data, error } = await guestOrderQuery(database, req.session, req.params.orderId, 'id, status, eta_mins');
        if (error) return failure(res, 503, 'ORDER_UNAVAILABLE');
        if (!data) return failure(res, 404, 'ORDER_NOT_FOUND');
        return res.json({ orderId: data.id, status: data.status, etaMins: data.eta_mins ?? null });
    } catch { return failure(res, 503, 'ORDER_UNAVAILABLE'); }
});

router.post('/feedback', requireGuestSession(database, { settledAccess: true }), requireGuestProduct, async (req, res) => {
    const { orderId, rating, comments } = req.body || {};
    if (!guestUuid(orderId) || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        (comments !== undefined && comments !== null && (typeof comments !== 'string' || comments.length > 2000))) return failure(res, 400, 'INVALID_FEEDBACK');
    try {
        const { data, error } = await guestOrderQuery(database, req.session, orderId, 'id');
        if (error) return failure(res, 503, 'ORDER_UNAVAILABLE');
        if (!data) return failure(res, 404, 'ORDER_NOT_FOUND');
        const saved = await database.from('customer_feedback').insert({ order_id: data.id, rating, comments: comments || null });
        if (saved.error) return failure(res, 503, 'FEEDBACK_UNAVAILABLE');
        return res.json({ success: true });
    } catch { return failure(res, 503, 'FEEDBACK_UNAVAILABLE'); }
});

export default router;
