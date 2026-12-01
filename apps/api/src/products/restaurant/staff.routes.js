import { businessDate } from '@hospitalityos/contracts/business-date';
/** Authenticated restaurant resources and persisted location/action guards. Codex, 2026-10-08. */
import { Router } from 'express';
import { z } from 'zod';
import supabaseAdmin from '../../platform/data/supabase.js';
import { locationWriteFailure } from '../../platform/locations/locationWriteFailure.js';
import { updateOrderStatus, syncOrderFromKOTs } from '../../lib/orderStateMachine.js';
import { logger, events, trackEvent } from '../../platform/observability/logger.js';
import { fetchBillData, generateBillPDF } from '../../lib/billGenerator.js';
import { getOrgMessIds, requireMessAccess, getScopedMessIds, requireOrderAccess, requireTableAccess, requireKotAccess } from '../../lib/authz.js';

import { ORDER_MANAGE_POLICY, ORDER_KITCHEN_POLICY, ORDER_BILLING_POLICY, ORDER_VOID_POLICY, restaurantLocationQuery, ACTIVE_ORDER_STATUSES, ADD_ITEMS_STATUSES, KITCHEN_ORDER_STATUSES, KOT_TRANSITIONS, restaurantPaymentInput, restaurantStaffOrderResultSchema } from '@hospitalityos/contracts/restaurant-actions';
import { validate } from '../../platform/security/validate.js';
import { locationAuthority } from '../../platform/security/locationAuthority.js';
import { requireRestaurantAction, requireRestaurantTransition, orderActionHints, kotActionHints, restaurantCapabilities } from './actionAuthority.js';

const router = Router();



/** Translate only known transaction errors; never leak database details to clients. */
function acceptanceFailure(error, res) {
    if (locationWriteFailure(error, res)) return true;
    if (error?.message === 'RESTAURANT_ACTION_DENIED') {
        res.status(403).json({ error: 'This action is no longer permitted' }); return true;
    }
    const conflicts = ['TABLE_HAS_ORDER', 'TABLE_UNAVAILABLE', 'TABLE_MISMATCH', 'ORDER_CONFIRM_CLOSED', 'ORDER_DISPATCH_INCOMPLETE',
        'STAFF_ORDER_REQUEST_CONFLICT', 'STAFF_ORDER_REQUEST_REVIEW_REQUIRED', 'STAFF_ORDER_REQUEST_CANCELED'];
    if (conflicts.includes(error?.message)) {
        res.status(409).json({ error: error.message === 'TABLE_HAS_ORDER' ? 'This table already has an order. Open that order to add items.' : 'Order or table changed. Refresh before trying again.', code: error.message }); return true;
    }
    if (error?.message === 'ORDER_NOT_FOUND') { res.status(404).json({ error: 'Order not found' }); return true; }
    if (error?.message?.startsWith('INVALID_') || ['22P02', '22003'].includes(error?.code)) {
        res.status(400).json({ error: 'Invalid order details' }); return true;
    }
    if (['PGRST202', '42883'].includes(error?.code)) {
        res.status(503).json({ error: 'Order acceptance is temporarily unavailable' }); return true;
    }
    return false;
}

/** An incomplete transaction response cannot be represented as accepted food. */
function acceptedOrderResult(data) {
    return z.uuid().safeParse(data?.order_id).success && typeof data.order_number === 'string' && data.order_number.length > 0
        && Number.isSafeInteger(data.kot_number) && data.kot_number > 0;
}

const staffRequestIdentity = z.object({ messId: z.uuid(), requestId: z.uuid().transform(value => value.toLowerCase()) });

/** Refuse ambiguous or mismatched acceptance replies; never manufacture a new request key. */
function staffAcceptanceReceipt(data, requestId) {
    const receipt = restaurantStaffOrderResultSchema.safeParse({ requestId: data?.request_id, deduplicated: data?.deduplicated,
        order: { id: data?.order_id, orderNumber: data?.order_number }, kotNumber: data?.kot_number });
    return receipt.success && receipt.data.requestId === requestId ? receipt.data : null;
}

// ============================================================
// RESTAURANT ORDERS — Full lifecycle management
// ============================================================

// GET /api/restaurant/capabilities?messId=... — verified selected-location UI hints.
router.get('/capabilities', validate({ query: restaurantLocationQuery }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const mess = await requireMessAccess(req, res, req.query.messId);
        if (!mess) return;
        res.json(restaurantCapabilities(await locationAuthority(req), mess.id));
    } catch {
        logger.error({ event: events.DB_ERROR }, 'Restaurant capability verification unavailable');
        res.status(503).json({ error: 'Restaurant permissions could not be verified' });
    }
});

// GET /api/restaurant/orders?messId=...&status=...&date=...
router.get('/orders', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { messId, status, date, orderType } = req.query;
        const orgId = req.user.org_id;
        let scopedMessIds = [];

        let query = supabaseAdmin
            .from('restaurant_orders')
            .select(`
                *,
                restaurant_tables(table_number, capacity),
                waiter:profiles!restaurant_orders_waiter_id_fkey(name),
                items:restaurant_order_items(
                    id, dish_id, variant_name, quantity, unit_price, subtotal,
                    modifiers, cooking_notes, status, kot_number,
                    dish:dishes(name, category, is_veg, image_url)
                )
            `)
            .order('created_at', { ascending: false });

        if (messId) {
            const mess = await requireMessAccess(req, res, messId);
            if (!mess) return;
            query = query.eq('mess_id', messId);
        } else {
            scopedMessIds = await getScopedMessIds(req, res);
            if (scopedMessIds.length === 0) return res.json([]);
            query = query.in('mess_id', scopedMessIds);
        }

        if (status === 'active') query = query.in('status', ACTIVE_ORDER_STATUSES);
        else if (status) query = query.eq('status', status);
        if (orderType) query = query.eq('order_type', orderType);
        if (date) {
            query = query.gte('created_at', `${date}T00:00:00`)
                         .lte('created_at', `${date}T23:59:59`);
        }

        const { data, error } = await query.limit(100);
        if (error) throw error;

        // Attach allowed_transitions so frontend can render dynamic action buttons
        const authority = await locationAuthority(req);
        const enriched = (data || []).map(order => orderActionHints(authority, order));

        res.json(enriched);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant order feed verification unavailable');
        res.status(500).json({ error: 'Failed to fetch orders' });
    }
});

// GET /api/restaurant/orders/:id — Single order detail
router.get('/orders/:id', async (req, res) => {
    try {
        const ownedOrder = await requireOrderAccess(req, res, req.params.id);
        if (!ownedOrder) return;

        const { data, error } = await supabaseAdmin
            .from('restaurant_orders')
            .select(`
                *,
                restaurant_tables(table_number, capacity),
                waiter:profiles!restaurant_orders_waiter_id_fkey(name),
                items:restaurant_order_items(
                    id, dish_id, variant_name, quantity, unit_price, subtotal,
                    modifiers, cooking_notes, status, kot_number,
                    is_complimentary, is_returned, return_reason,
                    dish:dishes(name, category, is_veg, image_url)
                )
            `)
            .eq('id', req.params.id)
            .single();

        if (error) throw error;
        res.set('Cache-Control', 'no-store').json(orderActionHints(await locationAuthority(req), data));
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('GET /restaurant/orders/:id error:', err);
        res.status(500).json({ error: 'Failed to fetch order' });
    }
});

// GET /api/restaurant/orders/:id/bill — Generate PDF receipt
router.get('/orders/:id/bill', async (req, res) => {
    try {
        const ownedOrder = await requireOrderAccess(req, res, req.params.id);
        if (!ownedOrder) return;

        const result = await fetchBillData(req.params.id, ownedOrder.mess_id);

        if (result.error) {
            return res.status(result.status || 500).json({
                error: result.error,
                message: result.message || result.error,
            });
        }

        generateBillPDF(result, res);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR, err, orderId: req.params.id }, 'Bill generation error');
        res.status(500).json({ error: 'Failed to generate bill' });
    }
});

// GET /api/restaurant/orders/:id/audit-log — Per-order status history
router.get('/orders/:id/audit-log', async (req, res) => {
    try {
        const ownedOrder = await requireOrderAccess(req, res, req.params.id);
        if (!ownedOrder) return;

        const { data, error } = await supabaseAdmin
            .from('order_status_log')
            .select('id, from_status, to_status, changed_by_name, reason, created_at')
            .eq('order_id', req.params.id)
            .order('created_at', { ascending: true });

        if (error) throw error;

        res.json(data.map(r => ({
            id: r.id,
            fromStatus: r.from_status,
            toStatus: r.to_status,
            changedBy: r.changed_by_name || 'System',
            reason: r.reason || null,
            createdAt: r.created_at,
        })));
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR, err }, 'Audit log fetch error');
        res.status(500).json({ error: 'Failed to fetch audit log' });
    }
});

// GET /api/restaurant/audit-log — Mess-level audit log with filters
router.get('/audit-log', async (req, res) => {
    try {
        const { mess_id, date, status_filter, limit = '50' } = req.query;
        if (!mess_id) return res.status(400).json({ error: 'mess_id required' });
        const mess = await requireMessAccess(req, res, mess_id);
        if (!mess) return;

        // Default to today (UTC date boundaries)
        const targetDate = date || new Date().toISOString().slice(0, 10);
        const dayStart = `${targetDate}T00:00:00.000Z`;
        const dayEnd = `${targetDate}T23:59:59.999Z`;

        let query = supabaseAdmin
            .from('order_status_log')
            .select(`
                id, from_status, to_status, changed_by_name, reason, created_at,
                restaurant_orders!inner ( id, order_number, mess_id,
                    restaurant_tables ( table_number )
                )
            `)
            .eq('restaurant_orders.mess_id', mess_id)
            .gte('created_at', dayStart)
            .lte('created_at', dayEnd)
            .order('created_at', { ascending: false })
            .limit(parseInt(limit));

        if (status_filter) {
            query = query.eq('to_status', status_filter);
        }

        const { data, error } = await query;
        if (error) throw error;

        res.json(data.map(r => ({
            id: r.id,
            fromStatus: r.from_status,
            toStatus: r.to_status,
            changedBy: r.changed_by_name || 'System',
            reason: r.reason || null,
            createdAt: r.created_at,
            orderId: r.restaurant_orders?.id,
            orderNumber: r.restaurant_orders?.order_number || '—',
            tableNumber: r.restaurant_orders?.restaurant_tables?.table_number || '—',
        })));
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR, err }, 'Mess audit log fetch error');
        res.status(500).json({ error: 'Failed to fetch audit log' });
    }
});

// POST /api/restaurant/orders — Commit the order, item snapshot, seating and KOT together.
router.post('/orders', validate({ body: staffRequestIdentity.passthrough() }), requireRestaurantAction(ORDER_MANAGE_POLICY), async (req, res) => {
    try {
        const { messId, requestId, orderType, tableId, customerName, customerPhone, covers, specialInstructions, items } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;
        const { data, error } = await supabaseAdmin.rpc('restaurant_create_staff_order', {
            p_mess: mess.id, p_actor: req.user.id,
            p_request: { requestId, orderType, tableId, customerName, customerPhone, covers, specialInstructions, items },
        });
        if (error) throw error;
        const receipt = staffAcceptanceReceipt(data, requestId);
        if (!receipt) return res.status(503).json({ error: 'Order acceptance result unavailable. Retry the saved request.' });
        res.status(receipt.deduplicated ? 200 : 201).json({ ...receipt, message: receipt.deduplicated ? 'Existing order recovered' : 'Order created' });
    } catch (err) {
        if (acceptanceFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant order acceptance unavailable');
        res.status(500).json({ error: 'Failed to create order' });
    }
});

// Cancel the request identity, never an accepted order; the database serializes delayed creation.
router.post('/orders/request/cancel', validate({ body: staffRequestIdentity.strict() }), requireRestaurantAction(ORDER_MANAGE_POLICY), async (req, res) => {
    try {
        const { messId, requestId } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;
        const { data, error } = await supabaseAdmin.rpc('restaurant_cancel_staff_order_request', {
            p_mess: mess.id, p_actor: req.user.id, p_request: requestId,
        });
        if (error) throw error;
        if (data?.request_id !== requestId) return res.status(503).json({ error: 'Request outcome could not be verified' });
        if (data.canceled === true) return res.json({ requestId, canceled: true });
        const receipt = staffAcceptanceReceipt(data, requestId);
        if (data.canceled !== false || !receipt?.deduplicated) return res.status(503).json({ error: 'Request outcome could not be verified' });
        res.json({ requestId, canceled: false, receipt });
    } catch (err) {
        if (acceptanceFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Staff order request cancellation unavailable');
        res.status(503).json({ error: 'Request outcome could not be verified. Keep the saved request.' });
    }
});

// PUT /api/restaurant/orders/:id/confirm — Persist dispatch, confirmation and audit atomically.
router.put('/orders/:id/confirm', requireRestaurantAction(ORDER_MANAGE_POLICY), async (req, res) => {
    try {
        const ownedOrder = await requireOrderAccess(req, res, req.params.id, 'id, mess_id');
        if (!ownedOrder) return;
        const { data, error } = await supabaseAdmin.rpc('restaurant_confirm_order', {
            p_order: ownedOrder.id, p_mess: ownedOrder.mess_id, p_actor: req.user.id,
        });
        if (error) throw error;
        if (!acceptedOrderResult(data) || data.order_id !== ownedOrder.id || typeof data.deduplicated !== 'boolean') {
            return res.status(503).json({ error: 'Order confirmation result unavailable' });
        }
        if (!data.deduplicated) {
            logger.info({ event: events.KOT_CREATED, orderId: data.order_id, kotNumber: data.kot_number }, 'Order confirmed and sent to kitchen');
            trackEvent(events.KOT_CREATED);
        }
        res.json({ message: data.deduplicated ? 'Order is already confirmed' : 'Order confirmed and sent to kitchen',
            orderId: data.order_id, orderNumber: data.order_number, kotNumber: data.kot_number, alreadyConfirmed: data.deduplicated });
    } catch (err) {
        if (acceptanceFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant order confirmation unavailable');
        res.status(500).json({ error: 'Failed to confirm order' });
    }
});

// ============================================================
// PUT /api/restaurant/orders/:id/reject — Staff rejects a pending QR order
//
// Rejected orders never reach the kitchen. No KOT is created.
// The customer sees a "rejected" message on their phone.
// ============================================================
router.put('/orders/:id/reject', requireRestaurantAction(ORDER_VOID_POLICY), async (req, res) => {
    try {
        const orderId = req.params.id;
        const { reason } = req.body;
        const ownedOrder = await requireOrderAccess(req, res, orderId, 'id, mess_id');
        if (!ownedOrder) return;

        const result = await updateOrderStatus(orderId, 'rejected', {
            changedBy: req.user?.id || null,
            source: 'staff',
            reason: typeof reason === 'string' ? reason.trim().slice(0, 500) : null,
            permissions: req.userPermissions,
            expectedMessId: ownedOrder.mess_id,
        });

        if (!result.success) {
            if (result.error?.includes('INVALID_TRANSITION') && result.currentStatus === 'rejected') {
                return res.status(200).json({
                    message: 'Order is already rejected',
                    orderId,
                    alreadyRejected: true,
                });
            }
            const statusCode = result.error === 'ORDER_NOT_FOUND' ? 404 : 409;
            return res.status(statusCode).json({ error: result.error });
        }

        res.json({
            message: 'Order rejected',
            orderId,
        });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant action unavailable');
        res.status(500).json({ error: 'Failed to reject order' });
    }
});

// PUT /api/restaurant/orders/:id/add-items — Add items to existing order
router.put('/orders/:id/add-items', requireRestaurantAction(ORDER_MANAGE_POLICY), async (req, res) => {
    try {
        const orderId = req.params.id;
        const { items } = req.body;

        if (!items || items.length === 0) {
            return res.status(400).json({ error: 'At least one item is required' });
        }

        const order = await requireOrderAccess(req, res, orderId, 'id, mess_id, status, payment_status');
        if (!order) return;
        if (!ADD_ITEMS_STATUSES.includes(order.status) || order.payment_status === 'paid') {
            return res.status(409).json({ error: 'This order no longer accepts items', code: 'ORDER_ITEMS_CLOSED' });
        }
        // The RPC locks the parent and commits lines, ticket and total together.
        const { data, error } = await supabaseAdmin.rpc('restaurant_add_items', {
            p_order: orderId, p_mess: order.mess_id, p_actor: req.user.id, p_items: items,
        });
        if (error) {
            if (error.message?.includes('ORDER_ITEMS_CLOSED')) return res.status(409).json({ error: 'This order no longer accepts items', code: 'ORDER_ITEMS_CLOSED' });
            if (error.message?.includes('INVALID_')) return res.status(400).json({ error: 'Invalid order items' });
            if (error.code === 'PGRST202' || error.code === '42883') return res.status(503).json({ error: 'Order changes are temporarily unavailable' });
            throw error;
        }
        if (!Number.isInteger(data?.kot_number)) return res.status(503).json({ error: 'Order result unavailable' });
        const kotNumber = data.kot_number;
        res.json({ message: 'Items added', kotNumber });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant action unavailable');
        res.status(500).json({ error: 'Failed to add items' });
    }
});

// PUT /api/restaurant/orders/:id/status — Centralized state machine
router.put('/orders/:id/status', requireRestaurantTransition, async (req, res) => {
    try {
        const { status, reason } = req.body;

        if (!status || typeof status !== 'string') {
            return res.status(400).json({ error: 'Status is required' });
        }
        if (status === 'paid') return res.status(400).json({ error: 'Use the payment action with verified payment details', code: 'PAYMENT_REQUIRED' });
        if (status === 'confirmed') return res.status(400).json({ error: 'Use the confirmation action to send the order to the kitchen', code: 'CONFIRMATION_REQUIRED' });
        const ownedOrder = await requireOrderAccess(req, res, req.params.id, 'id, mess_id');
        if (!ownedOrder) return;

        const result = await updateOrderStatus(req.params.id, status, {
            changedBy: req.user?.id || null,
            source: 'staff',
            reason: reason || null,
            permissions: req.userPermissions,
            expectedMessId: ownedOrder.mess_id,
        });

        if (!result.success) {
            const statusCode = result.error === 'ORDER_NOT_FOUND' ? 404
                : result.error === 'RACE_CONDITION' ? 409
                : result.error?.startsWith('INVALID_TRANSITION') ? 422
                : 400;
            return res.status(statusCode).json({
                error: result.error,
                message: result.message || `Cannot transition to '${status}'`,
                currentStatus: result.currentStatus,
                allowedTransitions: result.allowedTransitions,
            });
        }

        res.json({ message: 'Order status updated', order: result.order });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant action unavailable');
        res.status(500).json({ error: 'Failed to update order status' });
    }
});

// PUT /api/restaurant/orders/:id/payment — Record payment (uses state machine)
router.put('/orders/:id/payment', requireRestaurantAction(ORDER_BILLING_POLICY), async (req, res) => {
    try {
        const parsed = restaurantPaymentInput.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Invalid payment details' });
        const { method } = parsed.data;
        const ownedOrder = await requireOrderAccess(req, res, req.params.id, 'id, mess_id');
        if (!ownedOrder) return;

        // Then use state machine for status transition → handles table + session cleanup
        const result = await updateOrderStatus(req.params.id, 'paid', {
            changedBy: req.user?.id || null,
            source: 'staff',
            permissions: req.userPermissions,
            expectedMessId: ownedOrder.mess_id,
            metadata: { payment_method: method },
            payment: parsed.data,
        });

        if (!result.success) {
            return res.status(422).json({
                error: result.error,
                message: result.message || 'Cannot record payment in current state',
            });
        }

        res.json({ message: 'Payment recorded' });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant action unavailable');
        res.status(500).json({ error: 'Failed to record payment' });
    }
});

// ============================================================
// KOT — Kitchen Order Tickets
// ============================================================

// GET /api/restaurant/kot?messId=...
router.get('/kot', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { messId } = req.query;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('kitchen_order_tickets')
            .select(`
                *,
                order:restaurant_orders(order_number, order_type, table_id,
                    restaurant_tables(table_number)
                )
            `)
            .eq('mess_id', messId)
            .in('status', ['new', 'acknowledged', 'preparing'])
            .order('created_at', { ascending: true });

        if (error) throw error;
        const authority = await locationAuthority(req);
        res.json((data || []).map(ticket => kotActionHints(authority, ticket)));
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Kitchen feed verification unavailable');
        res.status(500).json({ error: 'Failed to fetch KOTs' });
    }
});

// PUT /api/restaurant/kot/:id/status
router.put('/kot/:id/status', requireRestaurantAction(ORDER_KITCHEN_POLICY), async (req, res) => {
    try {
        const { status } = req.body;
        if (!['new', 'acknowledged', 'preparing', 'ready'].includes(status)) {
            return res.status(400).json({ error: 'Invalid KOT status' });
        }
        const existingKot = await requireKotAccess(req, res, req.params.id, 'id, mess_id, order_id, status');
        if (!existingKot) return;
        
        // Fetch parent order status to prevent updates on cancelled orders
        const { data: parentOrder, error: parentError } = await supabaseAdmin
            .from('restaurant_orders')
            .select('id, mess_id, status')
            .eq('id', existingKot.order_id).eq('mess_id', existingKot.mess_id)
            .maybeSingle();
        if (parentError) throw parentError;
        if (!parentOrder || parentOrder.mess_id !== existingKot.mess_id) {
            return res.status(409).json({ error: 'Kitchen ticket parent could not be verified', code: 'KOT_PARENT_UNAVAILABLE' });
        }
            
        if (!KITCHEN_ORDER_STATUSES.includes(parentOrder.status)) {
            return res.status(409).json({ error: 'Order is closed to kitchen changes', code: 'KOT_PARENT_CLOSED' });
        }
        if (!Object.hasOwn(KOT_TRANSITIONS, existingKot.status) || !KOT_TRANSITIONS[existingKot.status].includes(status)) {
            if (status === existingKot.status) {
                await syncOrderFromKOTs(existingKot.order_id, {expectedMessId:existingKot.mess_id,permissions:req.userPermissions,changedBy:req.user.id});
                return res.json({ message: 'KOT status unchanged' });
            }
            return res.status(409).json({ error: 'Invalid kitchen transition', code: 'KOT_TRANSITION_INVALID' });
        }
        
        const { data, error } = await supabaseAdmin.rpc('restaurant_update_kot', {
            p_ticket: req.params.id, p_mess: existingKot.mess_id, p_actor: req.user.id,
            p_expected: existingKot.status, p_status: status,
        });
        if (error) {
            if (/KOT_(PARENT_CLOSED|CHANGED|TRANSITION_INVALID)/.test(error.message || '')) return res.status(409).json({ error: 'Kitchen ticket changed. Refresh before retrying.', code: 'KOT_CHANGED' });
            if (error.code === 'PGRST202' || error.code === '42883') return res.status(503).json({ error: 'Kitchen changes are temporarily unavailable' });
            throw error;
        }
        if (!data || data.mess_id !== existingKot.mess_id || data.order_id !== existingKot.order_id) {
            return res.status(409).json({ error: 'Kitchen ticket changed. Refresh before retrying.', code: 'KOT_CHANGED' });
        }

        // Sync order status from KOT states (auto-promotes order to ready/partially_ready)
        if (data?.order_id) {
            await syncOrderFromKOTs(data.order_id, { expectedMessId: existingKot.mess_id, permissions: req.userPermissions, changedBy: req.user.id });
        }

        res.json({ message: 'KOT status updated' });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: events.DB_ERROR }, 'Restaurant action unavailable');
        res.status(500).json({ error: 'Failed to update KOT' });
    }
});

// ============================================================
// TABLES — Floor plan & table management
// ============================================================

// GET /api/restaurant/tables?messId=...
router.get('/tables', async (req, res) => {
    try {
        const { messId } = req.query;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: floors, error: floorErr } = await supabaseAdmin
            .from('restaurant_floors')
            .select('*')
            .eq('mess_id', messId)
            .order('sort_order');

        const { data: tables, error: tableErr } = await supabaseAdmin
            .from('restaurant_tables')
            .select(`
                *,
                current_order:restaurant_orders(id, order_number, total_amount, created_at, covers)
            `)
            .eq('mess_id', messId)
            .order('table_number');

        if (floorErr || tableErr) throw floorErr || tableErr;
        res.json({ floors: floors || [], tables: tables || [] });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('GET /restaurant/tables error:', err);
        res.status(500).json({ error: 'Failed to fetch tables' });
    }
});

// POST /api/restaurant/tables/floors — Create floor/section
router.post('/tables/floors', async (req, res) => {
    try {
        const { messId, name, sortOrder } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('restaurant_floors')
            .insert({ mess_id: messId, name, sort_order: sortOrder || 0 })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('POST /restaurant/tables/floors error:', err);
        res.status(500).json({ error: 'Failed to create floor' });
    }
});

// POST /api/restaurant/tables — Create table
router.post('/tables', async (req, res) => {
    try {
        const { messId, floorId, tableNumber, capacity, shape } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        if (floorId) {
            const { data: floor, error: floorError } = await supabaseAdmin
                .from('restaurant_floors')
                .select('id, mess_id')
                .eq('id', floorId)
                .eq('mess_id', messId)
                .maybeSingle();
            if (floorError) throw floorError;
            if (!floor) return res.status(400).json({ error: 'Floor does not belong to the selected outlet' });
        }

        const { data, error } = await supabaseAdmin
            .rpc('restaurant_add_table', {
                p_org: req.user.org_id,
                p_mess: messId,
                p_table_number: tableNumber,
                p_capacity: capacity || 4,
                p_shape: shape || 'square',
                p_floor_id: floorId || null
            });

        if (error) {
            if (error.message?.includes('TABLE_CAPACITY_EXCEEDED')) {
                return res.status(409).json({ error: 'Table capacity limit reached for this subscription plan. Upgrade to Growth to add more tables.', code: 'TABLE_CAPACITY_EXCEEDED' });
            }
            throw error;
        }
        res.status(201).json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('POST /restaurant/tables error:', err);
        res.status(500).json({ error: 'Failed to create table' });
    }
});

// PUT /api/restaurant/tables/:id — Update table
router.put('/tables/:id', async (req, res) => {
    try {
        const table = await requireTableAccess(req, res, req.params.id);
        if (!table) return;
        const { tableNumber, capacity, shape, status, floorId } = req.body;
        const updates = {};
        if (tableNumber !== undefined) updates.table_number = tableNumber;
        if (capacity !== undefined) updates.capacity = capacity;
        if (shape !== undefined) updates.shape = shape;
        if (status !== undefined) updates.status = status;
        if (floorId !== undefined) {
            if (floorId) {
                const { data: floor, error: floorError } = await supabaseAdmin
                    .from('restaurant_floors')
                    .select('id, mess_id')
                    .eq('id', floorId)
                    .eq('mess_id', table.mess_id)
                    .maybeSingle();
                if (floorError) throw floorError;
                if (!floor) return res.status(400).json({ error: 'Floor does not belong to this table outlet' });
            }
            updates.floor_id = floorId || null;
        }

        const { data, error } = await supabaseAdmin
            .from('restaurant_tables')
            .update(updates)
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) throw error;
        res.json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('PUT /restaurant/tables/:id error:', err);
        res.status(500).json({ error: 'Failed to update table' });
    }
});

// DELETE /api/restaurant/tables/:id
router.delete('/tables/:id', async (req, res) => {
    try {
        const table = await requireTableAccess(req, res, req.params.id);
        if (!table) return;

        const { error } = await supabaseAdmin
            .from('restaurant_tables')
            .delete()
            .eq('id', req.params.id);

        if (error) throw error;
        res.json({ message: 'Table deleted' });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('DELETE /restaurant/tables/:id error:', err);
        res.status(500).json({ error: 'Failed to delete table' });
    }
});

// ============================================================
// DASHBOARD — Restaurant-specific stats
// ============================================================

// GET /api/restaurant/dashboard?messId=...
router.get('/dashboard', async (req, res) => {
    try {
        const { messId, date } = req.query;
        const scopedMessIds = await getScopedMessIds(req, res, messId);
        if (!scopedMessIds) return;
        if (scopedMessIds.length === 0) {
            return res.json({
                totalOrders: 0,
                todayRevenue: 0,
                activeOrders: 0,
                avgOrderValue: 0,
                occupiedTables: 0,
                totalTables: 0,
                staffOnDuty: 0,
                tipsCollected: 0,
                totalExpenses: 0,
                netProfit: 0,
                breakdown: { dineIn: 0, takeaway: 0, delivery: 0 },
                recentFeedbacks: [],
            });
        }
        // Support date param for historical P&L; default to today
        const targetDate = date || new Date().toISOString().split('T')[0];

        // Orders for the target date
        let ordersQuery = supabaseAdmin
            .from('restaurant_orders')
            .select('id, total_amount, order_type, status, tip_amount', { count: 'exact' })
            .gte('created_at', `${targetDate}T00:00:00`)
            .lte('created_at', `${targetDate}T23:59:59`)
            .in('mess_id', scopedMessIds);

        const { data: dayOrders, count: totalOrders } = await ordersQuery;

        // Revenue = served + billed + paid (food was delivered)
        const REVENUE_STATUSES = ['served', 'billed', 'paid', 'completed'];
        const revenueOrders = (dayOrders || []).filter(o => REVENUE_STATUSES.includes(o.status));
        const todayRevenue = revenueOrders.reduce((sum, o) => sum + (o.total_amount || 0), 0);
        const activeOrders = (dayOrders || []).filter(o => ['active', 'bill_requested', 'billed', 'confirmed', 'preparing', 'ready'].includes(o.status)).length;
        const avgOrderValue = revenueOrders.length > 0 ? todayRevenue / revenueOrders.length : 0;
        const tipsCollected = revenueOrders.reduce((sum, o) => sum + (o.tip_amount || 0), 0);

        // Order type breakdown
        const dineIn = (dayOrders || []).filter(o => o.order_type === 'dine_in').length;
        const takeaway = (dayOrders || []).filter(o => o.order_type === 'takeaway').length;
        const delivery = (dayOrders || []).filter(o => o.order_type === 'delivery').length;

        // Tables
        let tablesQuery = supabaseAdmin
            .from('restaurant_tables')
            .select('id, status', { count: 'exact' })
            .in('mess_id', scopedMessIds);
        const { data: tables, count: totalTables } = await tablesQuery;

        const occupiedTables = (tables || []).filter(t => t.status === 'occupied').length;

        // Staff on duty
        const { count: staffOnDuty } = await supabaseAdmin
            .from('worker_attendance')
            .select('id', { count: 'exact', head: true })
            .in('mess_id', scopedMessIds)
            .eq('date', targetDate)
            .eq('status', 'present');

        // Expenses for target date
        let expQuery = supabaseAdmin
            .from('daily_expenses')
            .select('amount')
            .eq('date', targetDate)
            .in('mess_id', scopedMessIds);
        const { data: expenses } = await expQuery;
        const totalExpenses = (expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);

        // Recent Feedbacks
        const orderIds = (dayOrders || []).map(o => o.id);
        let recentFeedbacks = [];
        if (orderIds.length > 0) {
            const { data: feedbacks } = await supabaseAdmin
                .from('customer_feedback')
                .select('rating, comments, created_at, restaurant_orders(order_number)')
                .in('order_id', orderIds)
                .order('created_at', { ascending: false })
                .limit(5);
            
            recentFeedbacks = (feedbacks || []).map(f => ({
                rating: f.rating,
                comments: f.comments,
                createdAt: f.created_at,
                orderNumber: f.restaurant_orders?.order_number
            }));
        }

        res.json({
            totalOrders: totalOrders || 0,
            todayRevenue: Math.round(todayRevenue * 100) / 100,
            activeOrders,
            avgOrderValue: Math.round(avgOrderValue * 100) / 100,
            occupiedTables,
            totalTables: totalTables || 0,
            staffOnDuty: staffOnDuty || 0,
            tipsCollected: Math.round(tipsCollected * 100) / 100,
            totalExpenses: Math.round(totalExpenses * 100) / 100,
            netProfit: Math.round((todayRevenue - totalExpenses) * 100) / 100,
            breakdown: { dineIn, takeaway, delivery },
            recentFeedbacks,
        });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('GET /restaurant/dashboard error:', err);
        res.status(500).json({ error: 'Failed to fetch dashboard' });
    }
});

// ============================================================
// CUSTOMERS — CRM & Loyalty
// ============================================================

// GET /api/restaurant/customers
router.get('/customers', async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('restaurant_customers')
            .select('*')
            .eq('org_id', req.user.org_id)
            .order('last_visit_at', { ascending: false, nullsFirst: false });

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('GET /restaurant/customers error:', err);
        res.status(500).json({ error: 'Failed to fetch customers' });
    }
});

// POST /api/restaurant/customers
router.post('/customers', async (req, res) => {
    try {
        const { name, phone, email, dateOfBirth, anniversary, dietaryPref, tags } = req.body;
        const { data, error } = await supabaseAdmin
            .from('restaurant_customers')
            .insert({
                org_id: req.user.org_id,
                name, phone, email,
                date_of_birth: dateOfBirth || null,
                anniversary: anniversary || null,
                dietary_pref: dietaryPref || [],
                tags: tags || [],
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('POST /restaurant/customers error:', err);
        res.status(500).json({ error: 'Failed to create customer' });
    }
});

// ============================================================
// EXPENSES — Daily expense tracking
// ============================================================

// GET /api/restaurant/expenses?messId=...&date=...
router.get('/expenses', async (req, res) => {
    try {
        const { messId, date } = req.query;
        const scopedMessIds = await getScopedMessIds(req, res, messId);
        if (!scopedMessIds) return;
        if (scopedMessIds.length === 0) return res.json([]);

        let query = supabaseAdmin
            .from('daily_expenses')
            .select('*, recorder:profiles!daily_expenses_recorded_by_fkey(name)')
            .in('mess_id', scopedMessIds)
            .order('created_at', { ascending: false });

        if (date) query = query.eq('date', date);

        const { data, error } = await query;
        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('GET /restaurant/expenses error:', err);
        res.status(500).json({ error: 'Failed to fetch expenses' });
    }
});

// POST /api/restaurant/expenses
router.post('/expenses', async (req, res) => {
    try {
        const { messId, category, description, amount, paymentMethod, vendorName } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('daily_expenses')
            .insert({
                mess_id: messId,
                category,
                description,
                amount,
                payment_method: paymentMethod || 'cash',
                vendor_name: vendorName || null,
                recorded_by: req.user.id,
                date: businessDate(mess.timezone || 'Asia/Kolkata'),
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('POST /restaurant/expenses error:', err);
        res.status(500).json({ error: 'Failed to create expense' });
    }
});
// ============================================================
// RESERVATIONS — Table booking management
// ============================================================

// GET /api/restaurant/reservations?messId=...&date=...
router.get('/reservations', async (req, res) => {
    try {
        const { messId, date, status } = req.query;
        const scopedMessIds = await getScopedMessIds(req, res, messId);
        if (!scopedMessIds) return;
        if (scopedMessIds.length === 0) return res.json([]);

        let query = supabaseAdmin
            .from('table_reservations')
            .select('*')
            .in('mess_id', scopedMessIds)
            .order('time_slot', { ascending: true });

        if (date) query = query.eq('date', date);
        if (status) query = query.eq('status', status);

        const { data, error } = await query;
        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('GET /restaurant/reservations error:', err);
        res.status(500).json({ error: 'Failed to fetch reservations' });
    }
});

// POST /api/restaurant/reservations
router.post('/reservations', async (req, res) => {
    try {
        const { messId, customerName, customerPhone, partySize, date, timeSlot, durationMins, tableId, specialRequests, source } = req.body;
        if (!customerName || !customerPhone) return res.status(400).json({ error: 'Name and phone are required' });
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;
        if (tableId) {
            const table = await requireTableAccess(req, res, tableId, messId);
            if (!table) return;
        }

        const { data, error } = await supabaseAdmin
            .from('table_reservations')
            .insert({
                mess_id: messId,
                customer_name: customerName,
                customer_phone: customerPhone,
                party_size: partySize || 2,
                date: date || new Date().toISOString().split('T')[0],
                time_slot: timeSlot || '19:00',
                duration_mins: durationMins || 90,
                table_id: tableId || null,
                special_requests: specialRequests || null,
                source: source || 'phone',
                status: 'confirmed',
                created_by: req.user.id,
            })
            .select()
            .single();

        if (error) throw error;

        // If table assigned, mark as reserved
        if (tableId) {
            await supabaseAdmin.from('restaurant_tables').update({ status: 'reserved' }).eq('id', tableId).eq('mess_id', messId);
        }

        res.status(201).json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('POST /restaurant/reservations error:', err);
        res.status(500).json({ error: 'Failed to create reservation' });
    }
});

export default router;
