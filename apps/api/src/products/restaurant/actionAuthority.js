/** Resource-bound existing restaurant policies and honest action hints. Codex, 2026-10-08. */
import { z } from 'zod';
import { orderStatusPolicy, orderTransitionInput, ORDER_MANAGE_POLICY, ORDER_KITCHEN_POLICY } from '@hospitalityos/contracts/restaurant-actions';
import { requirePolicy } from '../../platform/security/security.js';
import { permitsLocation } from '../../platform/security/locationAuthority.js';
import { TRANSITIONS } from '../../lib/orderStateMachine.js';

/** Preflight an action; the handler must still check the actual resource's persisted location. */
export const requireRestaurantAction = policy => (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const resourceId = req.params.id === undefined ? req.body?.messId : req.params.id;
    if (!z.uuid().safeParse(resourceId).success) {
        return res.status(400).json({ error: 'Invalid restaurant resource ID' });
    }
    return requirePolicy(policy)(req, res, next);
};
/** Validate target/reason before policy lookup; body-supplied actor/location evidence is discarded. */
export function requireRestaurantTransition(req, res, next) {
    const parsed = orderTransitionInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid order status or reason' });
    req.body = parsed.data;
    return requireRestaurantAction(orderStatusPolicy(parsed.data.status))(req, res, next);
}
/** Intersect current lifecycle actions with one current permission at the row's own location. */
export function orderActionHints(authority, order) {
    const transitions = Object.hasOwn(TRANSITIONS, order.status) ? TRANSITIONS[order.status] : [];
    return { ...order, allowed_transitions: transitions.filter(status =>
        permitsLocation(authority, order.mess_id, undefined, orderStatusPolicy(status))) };
}
/** Kitchen action hints never imply authority at another ticket location. */
export function kotActionHints(authority, ticket) {
    return { ...ticket, can_update_status: permitsLocation(authority, ticket.mess_id, undefined, ORDER_KITCHEN_POLICY) };
}
/** A selected-location capability is a UI hint; mutations recheck authority independently. */
export function restaurantCapabilities(authority, locationId) {
    return { locationId, canCreateOrder: permitsLocation(authority, locationId, undefined, ORDER_MANAGE_POLICY) };
}
