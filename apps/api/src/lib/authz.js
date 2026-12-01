import supabaseAdmin from '../platform/data/supabase.js';
import { locationAuthority, permitsLocation } from '../platform/security/locationAuthority.js';

export async function getOrgMessIds(orgId) {
    const { data, error } = await supabaseAdmin
        .from('messes')
        .select('id')
        .eq('org_id', orgId);

    if (error) throw error;
    return (data || []).map(m => m.id);
}

export async function requireMessAccess(req, res, messId, allowedRoles) {
    if (!messId) {
        res.status(400).json({ error: 'messId is required' });
        return null;
    }

    const { data: mess, error } = await supabaseAdmin
        .from('messes')
        .select('id, org_id, name, timezone')
        .eq('id', messId)
        .eq('org_id', req.user.org_id)
        .maybeSingle();

    if (error) throw error;
    if (!mess) {
        res.status(403).json({ error: 'Access denied: Mess does not belong to your organization.' });
        return null;
    }

    const authority = await locationAuthority(req);
    if (!permitsLocation(authority, messId, allowedRoles ?? req.requiredLocationRoles, req.requiredLocationPolicy)) {
        res.status(403).json({ error: 'This action is not permitted at this location.', code: 'LOCATION_ACCESS_DENIED' });
        return null;
    }

    if (req.requiredLocationPolicy) {
        const grant = authority.grants.find(entry => entry.mess_id === messId &&
            permitsLocation({ owner: false, grants: [entry] }, messId, allowedRoles ?? req.requiredLocationRoles, req.requiredLocationPolicy));
        req.userRole = authority.owner ? 'owner' : grant.roles.name;
        req.userPermissions = authority.owner ? { '*': true } : Object.fromEntries(
            Object.entries(grant.roles.permissions ?? {}).filter(([, value]) => value === true));
    }
    return mess;
}

export async function getScopedMessIds(req, res, messId) {
    if (messId) {
        const mess = await requireMessAccess(req, res, messId);
        return mess ? [mess.id] : null;
    }
    const authority = await locationAuthority(req);
    const locations = await getOrgMessIds(req.user.org_id);
    return locations.filter(id => permitsLocation(authority, id, req.requiredLocationRoles, req.requiredLocationPolicy));
}

export async function requireOrderAccess(req, res, orderId, columns = 'id, mess_id') {
    const { data: order, error } = await supabaseAdmin
        .from('restaurant_orders')
        .select(columns)
        .eq('id', orderId)
        .maybeSingle();

    if (error) throw error;
    if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return null;
    }

    const mess = await requireMessAccess(req, res, order.mess_id);
    return mess ? order : null;
}

export async function requireTableAccess(req, res, tableId, expectedMessId = null) {
    const { data: table, error } = await supabaseAdmin
        .from('restaurant_tables')
        .select('id, mess_id, status')
        .eq('id', tableId)
        .maybeSingle();

    if (error) throw error;
    if (!table) {
        res.status(404).json({ error: 'Table not found' });
        return null;
    }
    if (expectedMessId && table.mess_id !== expectedMessId) {
        res.status(400).json({ error: 'Table does not belong to the selected outlet' });
        return null;
    }

    const mess = await requireMessAccess(req, res, table.mess_id);
    return mess ? table : null;
}

export async function requireKotAccess(req, res, kotId, columns = 'id, mess_id, order_id, kot_number, items') {
    const { data: kot, error } = await supabaseAdmin
        .from('kitchen_order_tickets')
        .select(columns)
        .eq('id', kotId)
        .maybeSingle();

    if (error) throw error;
    if (!kot) {
        res.status(404).json({ error: 'KOT not found' });
        return null;
    }

    const mess = await requireMessAccess(req, res, kot.mess_id);
    return mess ? kot : null;
}

export async function requireDishAccess(req, res, dishId) {
    if (!dishId) {
        res.status(400).json({ error: 'dishId is required' });
        return null;
    }
    const { data: dish, error } = await supabaseAdmin
        .from('dishes')
        .select('id, org_id')
        .eq('id', dishId)
        .eq('org_id', req.user.org_id)
        .maybeSingle();

    if (error) throw error;
    if (!dish) {
        res.status(403).json({ error: 'Access denied: Dish does not belong to your organization.' });
        return null;
    }
    return dish;
}
