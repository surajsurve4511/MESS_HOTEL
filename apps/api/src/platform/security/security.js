/** Verified business and location/action guards. Codex, 2026-10-08. */
import supabaseAdmin from '../data/supabase.js';
import { requireMessAccess } from '../../lib/authz.js';
import { locationAuthority, permitsLocation } from './locationAuthority.js';
import { businessAccessView } from '@hospitalityos/contracts/business-access';

/**
 * Middleware: Verify that a mess (from req.body.messId or req.query.messId) belongs to the user's org.
 * Attaches the verified mess to req.mess for downstream use.
 */
export const verifyMessOwnership = async (req, res, next) => {
    try {
        const messId = req.body.messId || req.query.messId || req.params.messId;
        if (!messId) return res.status(400).json({ error: 'messId is required' });

        const orgId = req.user.org_id;
        const { data: mess, error } = await supabaseAdmin
            .from('messes')
            .select('id, org_id, name')
            .eq('id', messId)
            .single();

        if (error || !mess) {
            return res.status(404).json({ error: 'Mess not found' });
        }

        if (mess.org_id !== orgId) {
            return res.status(403).json({ error: 'Access denied: mess does not belong to your organization' });
        }

        req.mess = mess;
        if (!await requireMessAccess(req,res,messId)) return;
        next();
    } catch (err) {
        console.error('verifyMessOwnership error:', err);
        res.status(500).json({ error: 'Server error' });
    }
};

/**
 * Middleware: Verify a resource (by table and ID) belongs to the user's org.
 * Used for org-scoped tables like dishes, ingredients, suppliers.
 * 
 * Usage: verifyOrgResource('dishes')
 * Reads :id from req.params
 */
export const verifyOrgResource = (tableName) => {
    return async (req, res, next) => {
        try {
            const resourceId = req.params.id;
            if (!resourceId) return res.status(400).json({ error: 'Resource ID is required' });

            const orgId = req.user.org_id;
            const { data: resource, error } = await supabaseAdmin
                .from(tableName)
                .select('id, org_id')
                .eq('id', resourceId)
                .single();

            if (error || !resource) {
                return res.status(404).json({ error: `${tableName} record not found` });
            }

            if (resource.org_id !== orgId) {
                return res.status(403).json({ error: 'Access denied: resource does not belong to your organization' });
            }

            next();
        } catch (err) {
            console.error(`verifyOrgResource(${tableName}) error:`, err);
            res.status(500).json({ error: 'Server error' });
        }
    };
};

/**
 * Middleware: Verify a mess-scoped resource (subscriber, worker, task, etc.)
 * belongs to a mess that's in the user's org.
 * 
 * Usage: verifyMessResource('subscribers')
 * Reads :id from req.params, checks mess_id → messes.org_id
 */
export const verifyMessResource = (tableName) => {
    return async (req, res, next) => {
        try {
            const resourceId = req.params.id;
            if (!resourceId) return res.status(400).json({ error: 'Resource ID is required' });

            const orgId = req.user.org_id;
            const { data: resource, error } = await supabaseAdmin
                .from(tableName)
                .select('id, mess_id')
                .eq('id', resourceId)
                .single();

            if (error || !resource) {
                return res.status(404).json({ error: `${tableName} record not found` });
            }

            // Verify the mess belongs to the user's org
            const { data: mess } = await supabaseAdmin
                .from('messes')
                .select('org_id')
                .eq('id', resource.mess_id)
                .single();

            if (!mess || mess.org_id !== orgId) {
                return res.status(403).json({ error: 'Access denied: resource does not belong to your organization' });
            }

            if (!await requireMessAccess(req,res,resource.mess_id)) return;

            next();
        } catch (err) {
            console.error(`verifyMessResource(${tableName}) error:`, err);
            res.status(500).json({ error: 'Server error' });
        }
    };
};

/** Preflight requires one current operating grant; handlers must still authorize the actual resource location. */
async function requireOperatingAuthority(req, res, next) {
    delete req.userRole;
    delete req.userPermissions;
    try {
        const authority = await locationAuthority(req);
        if (authority.owner || authority.grants.some(grant => permitsLocation(authority, grant.mess_id,
            req.requiredLocationRoles, req.requiredLocationPolicy))) return next();
        return res.status(403).json({ error: 'Insufficient location permissions', code: 'LOCATION_ACCESS_DENIED' });
    } catch {
        return res.status(503).json({ error: 'Access verification unavailable', code: 'LOCATION_AUTHORITY_UNAVAILABLE' });
    }
}

/** Require a persisted action permission without merging roles or permissions across locations. */
export const requirePolicy = policyAction => async (req, res, next) => {
    req.requiredLocationPolicy = policyAction;
    return requireOperatingAuthority(req, res, next);
};

/** Require a persisted operating role; platform administration never supplies merchant authority. */
export const requireRole = (...allowedRoles) => async (req, res, next) => {
    req.requiredLocationRoles = allowedRoles;
    return requireOperatingAuthority(req, res, next);
};

/**
 * Middleware: Verify user is a super admin
 */
export const requireSuperAdmin = (req, res, next) => {
    if (req.user?.is_super_admin === true) {
        return next();
    }
    return res.status(403).json({ error: 'Super Admin privileges required.' });
};

/**
 * Middleware: Verify user's organization is active (not pending approval)
 */
export const requireActiveOrg = (req, res, next) => {
    const status = req.user?.approval_status;
    const view = businessAccessView(status);
    if (req.user && view.operational) return next();
    return res.status(403).json({ 
        error: view.message, code: view.code, status: status ?? 'unknown',
    });
};
