/** Location-scoped bills with canonical periods and verified legacy amounts. Codex, 2026-10-10. */
import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { parsePagination, buildPaginationMeta } from '../../platform/security/pagination.js';

const router = express.Router();

import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { requireMessAccess } from '../../lib/authz.js';
import { collectionInput,recordCollection,invoiceBalance } from './collections.js';
import { logger } from '../../platform/observability/logger.js';
import { billingMonthSchema, legacySubscriberIds } from './legacyBilling.js';
import { refundInputSchema } from '@hospitalityos/contracts/member-refunds';
import { readRefunds,transitionRefund,refundBalances } from './refunds.js';
import { requireProductOwner } from '../../platform/subscriptions/products.js';
import { requireRecentMfa } from '../../platform/security/recentMfa.js';

router.get('/refunds/:invoiceId',validate({params:z.object({invoiceId:z.uuid()}).strict(),query:z.object({page:z.coerce.number().int().min(1).max(1000000).default(1)}).strict()}),readRefunds);
router.post('/refunds/actions',validate({body:refundInputSchema}),(req,res,next)=>{
    if(req.body.action==='request')return next();
    return requireProductOwner(req,res,()=>requireRecentMfa(req,res,next));
},transitionRefund);

const generateInvoiceSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        month: billingMonthSchema,
    }),
};

// Each member invoice is one scoped database transaction; retries preserve already-issued bills.
router.post('/generate', validate(generateInvoiceSchema), async (req, res) => {
    let generated = 0, skipped = 0;
    try {
        const { messId, month } = req.body;
        if (!await requireMessAccess(req,res,messId,['admin','manager'])) return;
        const ids = await legacySubscriberIds(supabaseAdmin, messId);
        for (const subscriber of ids) {
            const { data, error } = await supabaseAdmin.rpc('generate_legacy_member_invoice', {
                p_org: req.user.org_id, p_actor: req.user.id, p_mess: messId, p_subscriber: subscriber, p_month: month,
            });
            if (error) throw error;
            if (!data || typeof data.created !== 'boolean' || !z.string().uuid().safeParse(data.invoiceId).success)
                throw Error('LEGACY_INVOICE_RESULT_UNAVAILABLE');
            if (data.created) generated++; else skipped++;
        }
        res.json({ data: { message: `Generated ${generated} invoices for ${month}`, generated, skipped }, error: null });
    } catch (error) {
        const review = typeof error?.message === 'string' && /LEGACY_(?:INVOICE|PLAN|ATTENDANCE|AMOUNT)_REVIEW_REQUIRED/.test(error.message);
        logger.warn({ event: 'LEGACY_INVOICE_GENERATION_UNVERIFIED', generated, skipped }, 'Monthly invoice generation did not complete');
        res.status(review ? 409 : 503).json({ error: review ? 'Existing billing data requires review.' : 'Invoice generation could not be verified. Retry the same month.',
            code: review ? 'BILLING_REVIEW_REQUIRED' : 'BILLING_UNAVAILABLE', data: { generated, skipped } });
    }
});

const getInvoicesSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
        month: billingMonthSchema.optional(),
        page: z.string().optional(),
        pageSize: z.string().optional(),
        search: z.string().optional(),
    }),
};

// GET /api/billing/invoices?messId&month&page&pageSize&search
router.get('/invoices', validate(getInvoicesSchema), async (req, res) => {
    try {
        const { messId, month } = req.query;

        if (!await requireMessAccess(req,res,messId,['admin','manager'])) return;

        const { limit, offset, page, pageSize } = parsePagination(req.query);

        let query = supabaseAdmin
            .from('invoices')
            .select('*, payments(amount), member_invoice_credit_notes(id,amount_paise,reason,actor_id,created_at), member_fixed_contracts(id,plan_name,starts_on,ends_on,member_contract_cancellations(effective_on)), subscribers!inner(profile_id, plan_id, profiles!profile_id(name, phone), subscription_plans(name))', { count: 'exact' })
            .eq('mess_id', messId);

        if (month) query = query.eq('month', month);

        const { data: invoices, count, error } = await query
            .order('generated_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        const balances=await refundBalances(req,invoices||[]);
        const result = (invoices || []).map(i => ({
            ...i, ...balances.get(i.id),balanceReviewRequired:false, payments: undefined,
            subscriber_name: i.subscribers?.profiles?.name,
            subscriber_phone: i.subscribers?.profiles?.phone,
            plan_name: i.member_fixed_contracts?.plan_name ?? i.subscribers?.subscription_plans?.name,
            subscribers: undefined,
        }));

        res.json({
            data: result,
            pagination: buildPaginationMeta(count || 0, page, pageSize),
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Fetch invoices error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// Identity, location role, entitlement, balance and retry are verified again inside the database.
router.post('/pay', validate(collectionInput), recordCollection);

// GET /api/billing/reconciliation (OPS-05 / OPS-06 / ACC-26)
router.get('/reconciliation',
    validate({
        query: z.object({ messId: z.string().uuid().optional() }).strict()
    }),
    async (req, res) => {
        try {
            if (req.query.messId && !await requireMessAccess(req, res, req.query.messId, ['admin', 'manager'])) return;
            const { data, error } = await supabaseAdmin.rpc('get_payment_reconciliation_queue', {
                p_org: req.user.org_id,
                p_mess: req.query.messId || null
            });
            if (error) throw error;
            res.json({ data, error: null });
        } catch (err) {
            logger.error({ err }, 'Payment reconciliation error');
            res.status(503).json({ error: 'Reconciliation queue unavailable', code: 'RECONCILIATION_UNAVAILABLE' });
        }
    }
);

// POST /api/billing/payments/:id/reversal (OPS-05 / DEC-07 / ACC-20)
router.post('/payments/:id/reversal',
    validate({
        params: z.object({ id: z.string().uuid() }).strict(),
        body: z.object({
            key: z.string().uuid(),
            reason: z.string().trim().min(5).max(500),
            evidence: z.string().trim().min(5).max(500).nullable().default(null)
        }).strict()
    }),
    requireProductOwner,
    requireRecentMfa,
    async (req, res) => {
        try {
            const { data, error } = await supabaseAdmin.rpc('record_payment_reversal', {
                p_org: req.user.org_id,
                p_actor: req.user.id,
                p_payment_id: req.params.id,
                p_key: req.body.key,
                p_reason: req.body.reason,
                p_evidence: req.body.evidence ? { note: req.body.evidence } : null
            });
            if (error) {
                if (error.message.includes('PAYMENT_ALREADY_REVERSED')) {
                    return res.status(409).json({ error: 'This payment has already been reversed.', code: 'PAYMENT_ALREADY_REVERSED' });
                }
                if (error.message.includes('IDEMPOTENCY_CONFLICT')) {
                    return res.status(409).json({ error: 'Retry identity belongs to a different decision.', code: 'IDEMPOTENCY_CONFLICT' });
                }
                if (error.message.includes('PAYMENT_NOT_FOUND')) {
                    return res.status(404).json({ error: 'Payment not found.', code: 'PAYMENT_NOT_FOUND' });
                }
                return res.status(400).json({ error: error.message, code: 'REVERSAL_FAILED' });
            }
            res.json({ data, error: null });
        } catch (err) {
            logger.error({ err }, 'Payment reversal error');
            res.status(503).json({ error: 'Reversal outcome could not be verified.', code: 'REVERSAL_UNAVAILABLE' });
        }
    }
);

export default router;
