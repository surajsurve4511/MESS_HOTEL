/** Independently subscribed hospitality products and one-time product trials. Codex, 2026-10-01. */
import { Router } from 'express';
import { z } from 'zod';
import { evaluateProductEntitlement } from '@hospitalityos/contracts/entitlements';
import supabaseAdmin from '../data/supabase.js';
import { products, productIds, getProduct, requireProductOwner } from './products.js';
import { validate } from '../security/validate.js';
import { logger } from '../observability/logger.js';

const router = Router();
router.get('/', async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin.from('product_subscriptions').select('*').eq('org_id', req.user.org_id);
        if (error) throw error;
        const orgApprovalStatus = req.user?.approval_status || 'active';
        const now = Date.now();
        const subscriptions = (data || []).map(sub => {
            const entitlement = evaluateProductEntitlement({
                productId: sub.product_id,
                orgApprovalStatus,
                subscription: sub,
                now,
            });
            return {
                ...sub,
                entitlement,
            };
        });
        res.json({ products, subscriptions, pricingStatus: 'pilot' });
    } catch (error) {
        logger.error({ err: error }, 'Product workspace unavailable');
        res.status(503).json({ error: 'Product workspace unavailable. Apply the platform migration first.' });
    }
});

router.post('/trial', requireProductOwner, validate({ body: z.object({ product: z.enum(productIds) }).strict() }), async (req, res) => {
    try {
        const approvalStatus = req.user?.approval_status;
        if (approvalStatus === 'suspended') {
            return res.status(403).json({
                error: 'Business access suspended. Operational access is denied.',
                code: 'BUSINESS_SUSPENDED',
            });
        }
        if (approvalStatus === 'rejected') {
            return res.status(403).json({
                error: 'Business application not approved.',
                code: 'BUSINESS_REJECTED',
            });
        }
        if (approvalStatus && !['active'].includes(approvalStatus)) {
            return res.status(403).json({
                error: 'Business approval required before starting a product trial.',
                code: 'BUSINESS_PENDING_APPROVAL',
            });
        }

        const product = getProduct(req.body.product);
        const { data, error } = await supabaseAdmin.rpc('start_product_trial', {
            p_org_id: req.user.org_id, p_product_id: product.id, p_trial_days: product.trialDays,
        });
        if (error) {
            if (error.message?.includes('BUSINESS_SUSPENDED')) {
                return res.status(403).json({
                    error: 'Business access suspended. Operational access is denied.',
                    code: 'BUSINESS_SUSPENDED',
                });
            }
            if (error.message?.includes('ORG_NOT_ACTIVE')) {
                return res.status(403).json({
                    error: 'Business approval required before starting a product trial.',
                    code: 'BUSINESS_PENDING_APPROVAL',
                });
            }
            if (error.message?.includes('TRIAL_ALREADY_USED')) {
                return res.status(409).json({
                    error: 'This product trial has already been used. Choose a subscription to continue.',
                    code: 'TRIAL_ALREADY_USED',
                });
            }
            throw error;
        }
        res.status(201).json(data);
    } catch (error) {
        logger.error({ err: error }, 'Product trial failed');
        res.status(503).json({ error: 'Could not start the trial' });
    }
});

export default router;
