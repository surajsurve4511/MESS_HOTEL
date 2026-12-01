/** Bounded, ticket-backed support access and append-only audit. Antigravity, 2026-11-23.
 * IMP-03 / ADM-04 / ADM-05 / ACC-29: Support access must be tied to an authorized ticket,
 * tenant, explicit purpose, allowed actions and bounded expiry. No silent impersonation;
 * default-deny for exports and financial mutations.
 */
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';

export const SUPPORT_ERRORS = {
    SUPPORT_GRANT_NOT_FOUND: 'Support access grant not found or invalid.',
    SUPPORT_ACTOR_MISMATCH: 'Support grant belongs to a different operator.',
    SUPPORT_TENANT_MISMATCH: 'Support grant does not authorize access to this business.',
    SUPPORT_GRANT_REVOKED: 'Support access grant has been revoked.',
    SUPPORT_GRANT_EXPIRED: 'Support access grant has expired.',
    SUPPORT_EXPORT_DENIED: 'Data export is not permitted under this support grant.',
    SUPPORT_FINANCIAL_DENIED: 'Financial mutations are not permitted under this support grant.',
    SUPPORT_ACTION_UNAUTHORIZED: 'This action is not authorized by the active support grant.',
    SUPPORT_TICKET_INVALID: 'A valid ticket reference (3-64 chars) is required.',
    SUPPORT_PURPOSE_INVALID: 'A specific support purpose (10-500 chars) is required.',
    SUPPORT_DURATION_INVALID: 'Support duration must be between 5 and 240 minutes.',
    PLATFORM_ADMIN_REQUIRED: 'Only platform administrators can create support grants.',
    REVOKE_DENIED: 'You do not have permission to revoke this support grant.',
};

/** Verify a support grant against the database RPC and log audit event. */
export async function verifySupportAccess({ grantId, actorId, targetOrgId, action, path, isExport = false, isFinancial = false }) {
    if (!grantId) throw new Error('SUPPORT_GRANT_NOT_FOUND');

    const { data, error } = await supabaseAdmin.rpc('verify_support_access', {
        p_grant: grantId,
        p_actor: actorId,
        p_target_org: targetOrgId,
        p_action: action,
        p_path: path,
        p_is_export: isExport,
        p_is_financial: isFinancial,
    });

    if (error) {
        const mapped = Object.keys(SUPPORT_ERRORS).find(code => error.message?.includes(code));
        const err = new Error(mapped ? SUPPORT_ERRORS[mapped] : 'Support access verification failed');
        err.code = mapped || 'SUPPORT_ACCESS_DENIED';
        err.status = 403;
        throw err;
    }

    if (data && data.authorized === false) {
        const mapped = Object.keys(SUPPORT_ERRORS).find(code => code === data.code);
        const err = new Error(mapped ? SUPPORT_ERRORS[mapped] : (data.reason || 'Support access denied'));
        err.code = data.code || 'SUPPORT_ACCESS_DENIED';
        err.status = 403;
        throw err;
    }

    return data;
}

/** Express middleware for routes that accept support access or enforce default-deny. */
export function requireSupportScope({ action, isExport = false, isFinancial = false }) {
    return async (req, res, next) => {
        const supportGrantId = req.headers['x-support-grant-id'];
        if (!supportGrantId) {
            // Not a support request; proceed to normal tenant RBAC
            return next();
        }

        try {
            const targetOrgId = req.user?.org_id || req.params?.orgId || req.body?.orgId;
            const actorId = req.user?.id;

            if (!targetOrgId || !actorId) {
                return res.status(403).json({ error: 'Context required for support access verification', code: 'SUPPORT_CONTEXT_MISSING' });
            }

            const verification = await verifySupportAccess({
                grantId: supportGrantId,
                actorId,
                targetOrgId,
                action: action || `${req.method.toLowerCase()}:${req.baseUrl}${req.path}`,
                path: req.originalUrl || req.url,
                isExport,
                isFinancial,
            });

            req.supportGrant = verification;
            res.set?.('Cache-Control', 'no-store');
            next();
        } catch (err) {
            logger.warn({ event: 'SUPPORT_ACCESS_DENIED', error: err.code || err.message, path: req.originalUrl }, 'Support access rejected');
            return res.status(err.status || 403).json({ error: err.message, code: err.code || 'SUPPORT_ACCESS_DENIED' });
        }
    };
}
