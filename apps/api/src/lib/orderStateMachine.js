/** Restaurant lifecycle and related-entity synchronization. Codex, 2026-10-08. */
import { hasOrderPermission, orderStatusPolicy, restaurantPaymentInput } from '@hospitalityos/contracts/restaurant-actions';
import supabaseAdmin from '../platform/data/supabase.js';
import { logger, events, trackEvent } from '../platform/observability/logger.js';

// ================================================================
// ORDER STATE MACHINE
//
// Centralized state management for restaurant orders.
// All order status changes MUST go through this module.
//
// Enforces:
//   - Valid state transitions only
//   - Cross-entity sync (order ↔ items ↔ KOT ↔ table ↔ session)
//   - Audit logging of every transition
//   - Optimistic locking to prevent race conditions
// ================================================================

// ────────────────── VALID TRANSITIONS ──────────────────
// Key = current status, Value = array of allowed next statuses
const TRANSITIONS = {
    pending:          ['confirmed', 'rejected', 'cancelled'],
    confirmed:        ['preparing', 'cancelled', 'voided'],
    preparing:        ['partially_ready', 'ready', 'cancelled', 'voided'],
    partially_ready:  ['ready', 'cancelled', 'voided'],
    ready:            ['served', 'cancelled', 'voided'],
    served:           ['bill_requested', 'billed', 'paid', 'voided'],
    bill_requested:   ['billed', 'voided'],
    billed:           ['paid', 'voided'],
    paid:             ['completed'],
    completed:        [],  // terminal
    cancelled:        [],  // terminal
    rejected:         [],  // terminal
    voided:           [],  // terminal
};

/**
 * Central order status update function.
 *
 * @param {string} orderId - UUID of the order
 * @param {string} newStatus - Target status
 * @param {object} options
 * @param {string} options.changedBy - UUID of the user making the change (null for system)
 * @param {string} options.source - 'staff' | 'kitchen' | 'system' | 'customer'
 * @param {string} options.reason - Optional reason (for reject/void/cancel)
 * @param {object} options.metadata - Optional extra data for the audit log
 * @returns {{ success: boolean, order: object, error?: string }}
 */
export async function updateOrderStatus(orderId, newStatus, options = {}) {
    const {
        changedBy = null,
        source = 'staff',
        reason = null,
        metadata = null,
        permissions = null,
        expectedMessId = null,
    } = options;

    // Staff/kitchen cannot bypass permission checks by omitting evidence; internal source exemptions are server-only.
    if (source !== 'system' && source !== 'customer' &&
        !hasOrderPermission(permissions, orderStatusPolicy(newStatus))) {
        return { success: false, error: 'UNAUTHORIZED_TRANSITION' };
    }

    // 1. Fetch current order (with table info)
    let orderQuery = supabaseAdmin.from('restaurant_orders')
        .select('id, status, table_id, session_id, mess_id, total_amount').eq('id', orderId);
    if (expectedMessId) orderQuery = orderQuery.eq('mess_id', expectedMessId);
    const { data: order, error: fetchErr } = await orderQuery.single();

    if (fetchErr || !order || (expectedMessId && order.mess_id !== expectedMessId)) {
        return { success: false, error: 'ORDER_NOT_FOUND' };
    }

    const currentStatus = order.status;

    // 2. Validate transition
    const allowed = Object.hasOwn(TRANSITIONS, currentStatus) ? TRANSITIONS[currentStatus] : null;
    if (!allowed) {
        return { success: false, error: `INVALID_CURRENT_STATUS: ${currentStatus}` };
    }
    if (!allowed.includes(newStatus)) {
        logger.warn({ event: events.INVALID_TRANSITION, orderId, from: currentStatus, to: newStatus, source }, 'Invalid state transition attempted');
        trackEvent(events.INVALID_TRANSITION);
        return {
            success: false,
            error: `INVALID_TRANSITION: ${currentStatus} → ${newStatus}`,
            currentStatus,
            allowedTransitions: allowed,
        };
    }

    // 3. Build update payload
    const updates = { status: newStatus };
    if (newStatus === 'paid' || options.payment !== undefined) {
        const parsed = restaurantPaymentInput.safeParse(options.payment);
        if (newStatus !== 'paid' || !parsed.success) return { success: false, error: 'INVALID_PAYMENT' };
        if (Math.round(Number(order.total_amount) * 100) !== Math.round(parsed.data.expectedTotal * 100)) return {success:false,error:'ORDER_TOTAL_CHANGED'};
        Object.assign(updates, { payment_method: parsed.data.method, payment_splits: parsed.data.splits, tip_amount: parsed.data.tipAmount });
    }
    const now = new Date().toISOString();

    switch (newStatus) {
        case 'billed':
            updates.billed_at = now;
            break;
        case 'paid':
            updates.paid_at = now;
            updates.payment_status = 'paid';
            break;
        case 'voided':
            if (changedBy) updates.voided_by = changedBy;
            if (reason) updates.void_reason = reason;
            break;
    }

    // 4. Optimistic lock: only update if status hasn't changed since we read it
    let updateQuery = supabaseAdmin
        .from('restaurant_orders')
        .update(updates)
        .eq('id', orderId)
        .eq('status', currentStatus).eq('mess_id', order.mess_id);
    if (options.payment?.expectedTotal !== undefined) updateQuery = updateQuery.eq('total_amount', options.payment.expectedTotal);
    const { data: updated, error: updateErr } = await updateQuery.select('id, status, table_id, order_number')
        .single();

    if (updateErr || !updated) {
        if (updateErr && updateErr.code !== 'PGRST116') {
            logger.error({ err: updateErr, event: 'DB_ERROR' }, 'Order status update DB error');
        } else {
            logger.warn({ event: 'RACE_CONDITION', orderId, from: currentStatus, to: newStatus }, 'Optimistic lock failed');
        }
        return {
            success: false,
            error: updateErr?.code !== 'PGRST116' && updateErr ? 'DB_ERROR' : 'RACE_CONDITION',
            message: updateErr?.code !== 'PGRST116' && updateErr ? 'Order update is unavailable. Please retry.' : 'Order was modified by another request. Please try again.',
        };
    }

    // 5. Write audit log (fire-and-forget, don't block response)
    supabaseAdmin
        .from('order_status_log')
        .insert({
            order_id: orderId,
            from_status: currentStatus,
            to_status: newStatus,
            changed_by: changedBy,
            change_source: source,
            metadata: metadata || (reason ? { reason } : null),
        })
        .then(({ error }) => {
            if (error) logger.error({ err: error, orderId }, 'Audit log write failed');
        });

    // 6. Log the successful transition
    const eventName = newStatus === 'confirmed' ? events.ORDER_CONFIRMED
        : newStatus === 'rejected' ? events.ORDER_REJECTED
        : newStatus === 'paid' ? events.ORDER_PAID
        : events.ORDER_STATUS;
    logger.info({ event: eventName, orderId, from: currentStatus, to: newStatus, source }, `Order ${orderId.slice(0,8)} ${currentStatus}→${newStatus}`);
    trackEvent(eventName);

    // 7. Cross-entity sync
    await syncRelatedEntities(order, currentStatus, newStatus, changedBy);

    return { success: true, order: updated };
}


// ────────────────── CROSS-ENTITY SYNC ──────────────────
async function syncRelatedEntities(order, fromStatus, toStatus, changedBy) {
    const { id: orderId, table_id: tableId } = order;

    try {
        switch (toStatus) {
            // ── CONFIRMED: update items from pending → sent_to_kitchen ──
            case 'confirmed':
                await supabaseAdmin
                    .from('restaurant_order_items')
                    .update({ status: 'sent_to_kitchen' })
                    .eq('order_id', orderId)
                    .eq('status', 'pending');
                break;

            // ── PREPARING: update KOTs to 'preparing' and calculate ETA ──
            case 'preparing':
                await supabaseAdmin
                    .from('kitchen_order_tickets')
                    .update({ status: 'preparing' })
                    .eq('mess_id', order.mess_id)
                    .eq('order_id', orderId)
                    .in('status', ['new', 'acknowledged']);

                // Dynamic Smart ETA Calculation
                try {
                    // Get max prep time for this order
                    const { data: items } = await supabaseAdmin
                        .from('restaurant_order_items')
                        .select('dishes(prep_time_mins)')
                        .eq('order_id', orderId)
                        .neq('status', 'cancelled');
                    
                    let maxPrep = 15; // default 15 mins
                    if (items && items.length > 0) {
                        const times = items.map(i => i.dishes?.prep_time_mins || 15);
                        maxPrep = Math.max(...times);
                    }

                    // Get active kitchen load (orders currently preparing in the same mess)
                    const { count: activeLoad } = await supabaseAdmin
                        .from('restaurant_orders')
                        .select('id', { count: 'exact', head: true })
                        .eq('mess_id', order.mess_id)
                        .eq('status', 'preparing');
                    
                    // Load factor: add 2 mins for every active order currently being prepared
                    const loadFactorMins = (activeLoad || 0) * 2;
                    const totalEtaMins = maxPrep + loadFactorMins;
                    const estimatedReadyAt = new Date(Date.now() + totalEtaMins * 60000).toISOString();

                    await supabaseAdmin
                        .from('restaurant_orders')
                        .update({ eta_mins: totalEtaMins, estimated_ready_at: estimatedReadyAt })
                        .eq('id', orderId).eq('mess_id', order.mess_id);
                    
                    logger.info({ event: 'ETA_CALCULATED', orderId, etaMins: totalEtaMins }, `Calculated ETA: ${totalEtaMins} mins`);
                } catch (etaErr) {
                    logger.error({ err: etaErr, orderId }, 'Failed to calculate Smart ETA');
                }

                // Inventory Deduction (Recipe-Level Costing)
                try {
                    const { data: orderItems } = await supabaseAdmin
                        .from('restaurant_order_items')
                        .select('dish_id, quantity')
                        .eq('order_id', orderId)
                        .neq('status', 'cancelled');
                    
                    if (orderItems && orderItems.length > 0) {
                        for (const item of orderItems) {
                            const { data: recipe } = await supabaseAdmin
                                .from('dish_ingredients')
                                .select('ingredient_id, quantity_required')
                                .eq('dish_id', item.dish_id);
                            
                            if (recipe && recipe.length > 0) {
                                for (const ing of recipe) {
                                    const totalDeduct = ing.quantity_required * item.quantity;
                                    await supabaseAdmin.rpc('deduct_inventory', {
                                        p_mess_id: order.mess_id,
                                        p_ingredient_id: ing.ingredient_id,
                                        p_quantity: totalDeduct
                                    });
                                    await supabaseAdmin.from('inventory_txns').insert({
                                        location_id: order.mess_id,
                                        source: 'mess',
                                        ingredient_id: ing.ingredient_id,
                                        type: 'consume',
                                        qty: totalDeduct,
                                        done_by: changedBy,
                                        notes: `Order ${orderId.split('-')[0]}`
                                    });
                                }
                            }
                        }
                    }
                } catch (invErr) {
                    logger.error({ err: invErr, orderId }, 'Failed to deduct inventory');
                }
                break;

            // ── READY: mark all items ready ──
            case 'ready':
                await supabaseAdmin
                    .from('restaurant_order_items')
                    .update({ status: 'ready', ready_at: new Date().toISOString() })
                    .eq('order_id', orderId)
                    .in('status', ['pending', 'sent_to_kitchen', 'preparing']);

                await supabaseAdmin
                    .from('kitchen_order_tickets')
                    .update({ status: 'ready', ready_at: new Date().toISOString() })
                    .eq('mess_id', order.mess_id)
                    .eq('order_id', orderId)
                    .in('status', ['new', 'acknowledged', 'preparing']);
                break;

            // ── SERVED: mark all items served ──
            case 'served':
                await supabaseAdmin
                    .from('restaurant_order_items')
                    .update({ status: 'served', served_at: new Date().toISOString() })
                    .eq('order_id', orderId)
                    .neq('status', 'cancelled');

                await supabaseAdmin
                    .from('kitchen_order_tickets')
                    .update({ status: 'served' })
                    .eq('mess_id', order.mess_id)
                    .eq('order_id', orderId)
                    .in('status', ['new', 'acknowledged', 'preparing', 'ready']);
                break;

            // ── PAID / COMPLETED: free table + close session ──
            case 'paid':
            case 'completed':
                if (tableId) {
                    await supabaseAdmin
                        .from('restaurant_tables')
                        .update({ status: 'dirty', current_order_id: null })
                        .eq('mess_id', order.mess_id)
                        .eq('id', tableId).eq('current_order_id', orderId);

                    if (order.session_id) await supabaseAdmin
                        .from('table_sessions')
                        .update({ is_active: false, closed_at: new Date().toISOString(), closure_reason: 'settled' })
                        .eq('mess_id', order.mess_id)
                        .eq('table_id', tableId).eq('id', order.session_id)
                        .eq('is_active', true);
                }
                break;

            // ── CANCELLED / REJECTED / VOIDED: cancel items + free table ──
            case 'cancelled':
            case 'rejected':
            case 'voided':
                await supabaseAdmin
                    .from('restaurant_order_items')
                    .update({ status: 'cancelled' })
                    .eq('order_id', orderId)
                    .neq('status', 'cancelled');

                await supabaseAdmin
                    .from('kitchen_order_tickets')
                    .update({ status: 'cancelled' })
                    .eq('mess_id', order.mess_id)
                    .eq('order_id', orderId)
                    .in('status', ['new', 'acknowledged', 'preparing']);

                if (tableId) {
                    // Only release table if this is the current order
                    const { data: table } = await supabaseAdmin
                        .from('restaurant_tables')
                        .select('current_order_id')
                        .eq('mess_id', order.mess_id)
                        .eq('id', tableId)
                        .single();

                    if (table?.current_order_id === orderId) {
                        await supabaseAdmin
                            .from('restaurant_tables')
                            .update({ status: 'dirty', current_order_id: null })
                            .eq('mess_id', order.mess_id)
                            .eq('id', tableId).eq('current_order_id', orderId);
                    }
                }
                break;
        }
    } catch (err) {
        // Log but don't fail the status update — the order status IS updated
        logger.error({ event: events.DB_ERROR, err, orderId, toStatus }, `syncRelatedEntities error for ${toStatus}`);
    }
}


// ────────────────── KOT → ORDER SYNC ──────────────────
/**
 * Called when a KOT status is updated by the kitchen.
 * Checks if all/some KOTs are ready and propagates to order status.
 */
export async function syncOrderFromKOTs(orderId, options = {}) {
    try {
        let ticketQuery = supabaseAdmin.from('kitchen_order_tickets').select('id, status').eq('order_id', orderId);
        if (options.expectedMessId) ticketQuery = ticketQuery.eq('mess_id', options.expectedMessId);
        const { data: kots } = await ticketQuery;

        if (!kots || kots.length === 0) return;

        const allReady = kots.every(k => ['ready', 'served', 'cancelled'].includes(k.status)) && kots.some(k => k.status === 'ready');
        const someReady = kots.some(k => k.status === 'ready');
        const allServed = kots.every(k => ['served', 'cancelled'].includes(k.status));

        // Get current order status
        let orderQuery = supabaseAdmin.from('restaurant_orders').select('status').eq('id', orderId);
        if (options.expectedMessId) orderQuery = orderQuery.eq('mess_id', options.expectedMessId);
        const { data: order } = await orderQuery.single();

        if (!order) return;

        if (allServed && ['ready', 'served'].includes(order.status)) {
            // Don't auto-transition to served — that's a waiter action
            return;
        }

        const somePreparing = kots.some(k => k.status === 'preparing');

        if (allReady && ['preparing', 'partially_ready', 'confirmed'].includes(order.status)) {
            await updateOrderStatus(orderId, 'ready', {
                ...options, source: 'kitchen',
                metadata: { trigger: 'all_kots_ready' },
            });
        } else if (someReady && ['preparing', 'confirmed'].includes(order.status)) {
            await updateOrderStatus(orderId, 'partially_ready', {
                ...options, source: 'kitchen',
                metadata: { trigger: 'some_kots_ready' },
            });
        } else if (somePreparing && order.status === 'confirmed') {
            await updateOrderStatus(orderId, 'preparing', {
                ...options, source: 'kitchen',
                metadata: { trigger: 'kot_preparing' },
            });
        }
    } catch (err) {
        logger.error({ event: events.DB_ERROR, err, orderId }, 'syncOrderFromKOTs error');
    }
}


// ────────────────── EXPORTS ──────────────────
export { TRANSITIONS };
