/** Product catalogue, subscription access, entitlements and owner authorization. Codex, 2026-10-01. */
import { hasProductAccess } from '@hospitalityos/product-catalogue';
import { evaluateProductEntitlement } from '@hospitalityos/contracts/entitlements';
import supabaseAdmin from '../data/supabase.js';

export { products, productIds, getProduct, getPlan, hasProductAccess } from '@hospitalityos/product-catalogue';
export { evaluateProductEntitlement };

/** Customer billing/team changes require the persisted merchant owner, independently of platform status. */
export async function requireProductOwner(req, res, next) {
    try {
        const { data, error } = await supabaseAdmin.from('organizations').select('owner_id').eq('id', req.user.org_id).single();
        if (error || !data) return res.status(503).json({ error: 'Account access could not be verified' });
        if (data.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the organization owner can manage products and billing' });
        return next();
    } catch {
        return res.status(503).json({ error: 'Account access could not be verified' });
    }
}

/** Enforce subscriptions on the server; stored data remains readable after expiration.
 * Expiry permits defined existing-obligation closeout and history access while denying new commitments.
 * Security suspension strictly denies all operational access.
 */
export const requireProduct = (product, { isCloseout = false } = {}) => async (req, res, next) => {
    try {
        const approvalStatus = req.user?.approval_status;
        if (approvalStatus === 'suspended') {
            return res.status(403).json({
                error: 'Business access suspended. Operational access is denied; contact the platform operator.',
                code: 'BUSINESS_SUSPENDED',
            });
        }
        if (approvalStatus === 'rejected') {
            return res.status(403).json({
                error: 'Business application not approved. Contact the platform operator.',
                code: 'BUSINESS_REJECTED',
            });
        }
        if (approvalStatus && !['active'].includes(approvalStatus)) {
            return res.status(403).json({
                error: 'Business approval required before operational access is available.',
                code: 'BUSINESS_PENDING_APPROVAL',
            });
        }

        const { data, error } = await supabaseAdmin.from('product_subscriptions').select('*')
            .eq('org_id', req.user.org_id).eq('product_id', product).maybeSingle();
        if (error) return res.status(503).json({ error: 'Product access is unavailable. Verify the platform migration.' });
        if (!data) return res.status(402).json({ error: 'An active trial or subscription is required', code: 'PRODUCT_INACTIVE', product });

        req.productSubscription = data;
        const entitlement = evaluateProductEntitlement({
            productId: product,
            orgApprovalStatus: approvalStatus || 'active',
            subscription: data,
            now: Date.now(),
        });
        req.productEntitlement = entitlement;

        // History access (GET / HEAD)
        if (req.method === 'GET' || req.method === 'HEAD') {
            if (entitlement.canReadHistory) return next();
        }

        // Closeout action (e.g. paying existing bill, completing refund, settling folio)
        if (isCloseout) {
            if (entitlement.canCloseoutObligations) return next();
        }

        // New commitment creation
        if (entitlement.canCreateCommitments) return next();

        if (entitlement.state === 'trial_expired') {
            return res.status(402).json({
                error: 'Your 14-day trial has ended. Subscribe to a plan to continue creating new commitments.',
                code: 'TRIAL_EXPIRED',
                product,
                nextAction: entitlement.nextAction,
            });
        }
        if (entitlement.state === 'renewal_failed') {
            return res.status(402).json({
                error: 'Subscription renewal payment failed. Update your payment method in billing to reactivate.',
                code: 'RENEWAL_FAILED',
                product,
                nextAction: entitlement.nextAction,
            });
        }
        return res.status(402).json({
            error: 'Subscription expired. Settle existing obligations or renew your subscription to create new commitments.',
            code: 'PRODUCT_EXPIRED',
            product,
            nextAction: entitlement.nextAction,
        });
    } catch {
        res.status(503).json({ error: 'Product access could not be checked' });
    }
};

/** Shared recipe resources require at least one owning product, not an arbitrary paid plan. */
export const requireAnyProduct = (products, { isCloseout = false } = {}) => async (req, res, next) => {
    try {
        const approvalStatus = req.user?.approval_status;
        if (approvalStatus === 'suspended') {
            return res.status(403).json({
                error: 'Business access suspended. Operational access is denied; contact the platform operator.',
                code: 'BUSINESS_SUSPENDED',
            });
        }
        if (approvalStatus === 'rejected') {
            return res.status(403).json({
                error: 'Business application not approved. Contact the platform operator.',
                code: 'BUSINESS_REJECTED',
            });
        }
        if (approvalStatus && !['active'].includes(approvalStatus)) {
            return res.status(403).json({
                error: 'Business approval required before operational access is available.',
                code: 'BUSINESS_PENDING_APPROVAL',
            });
        }

        const { data, error } = await supabaseAdmin.from('product_subscriptions').select('*')
            .eq('org_id', req.user.org_id).in('product_id', products);
        if (error) throw error;
        if (!data || data.length === 0) {
            return res.status(402).json({ error: 'An owning product subscription is required', code: 'PRODUCT_INACTIVE' });
        }

        if (req.method === 'GET' || req.method === 'HEAD' || isCloseout) {
            if (data.some(subscription => evaluateProductEntitlement({
                productId: subscription.product_id,
                orgApprovalStatus: approvalStatus || 'active',
                subscription,
                now: Date.now(),
            }).canReadHistory)) {
                return next();
            }
        }

        if (data.some(subscription => hasProductAccess(subscription))) return next();
        return res.status(402).json({ error: 'An active trial or subscription is required', code: 'PRODUCT_EXPIRED' });
    } catch {
        return res.status(503).json({ error: 'Product access could not be checked' });
    }
};

/** Resolve a public location on the server; neither a QR nor a supplied ID grants a product. */
export async function verifyPublicLocationProduct(locationId, product) {
    const { data, error } = await supabaseAdmin.from('messes').select('org_id, organizations!inner(approval_status)')
        .eq('id', locationId).maybeSingle();
    if (error) throw error;
    return data?.organizations?.approval_status === 'active' && await verifyPublicProduct(data.org_id, product);
}

/** Public ordering must have active entitlement; a public menu never grants free writes. */
export async function verifyPublicProduct(orgId, product) {
    const { data, error } = await supabaseAdmin.from('product_subscriptions').select('*')
        .eq('org_id', orgId).eq('product_id', product).maybeSingle();
    if (error) throw error;
    return hasProductAccess(data);
}
