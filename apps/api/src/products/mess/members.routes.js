import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { parsePagination, buildPaginationMeta, parseSearch } from '../../platform/security/pagination.js';
import { z } from 'zod';
import {rupeesToPaise} from '@hospitalityos/contracts/collections';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';
import { requireMessAccess } from '../../lib/authz.js';
import { locationWriteFailure } from '../../platform/locations/locationWriteFailure.js';
import {fixedContractSelection,fixedSummary} from './fixedEntitlement.js';

const router = express.Router();

// ============================================================
// SUBSCRIPTION PLANS
// ============================================================

const getPlansSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
    }),
};

// GET /api/subscribers/plans?messId
router.get('/plans', validate(getPlansSchema), async (req, res) => {
    try {
        const { messId } = req.query;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('subscription_plans')
            .select('*')
            .eq('mess_id', messId)
            .order('name');

        if (error) throw error;
        res.json({ data: data || [], error: null });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'Fetch plans error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const createPlanSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        name: z.string().trim().min(1, 'Name is required').max(255),
        meals_included: z.array(z.enum(['breakfast','lunch','snacks','dinner'])).min(1).max(4)
            .refine(meals=>new Set(meals).size===meals.length,'Duplicate meal windows'),
        price_monthly: z.number().positive().max(10000000).refine(value=>{try{rupeesToPaise(value);return true}catch{return false}},'Use at most two decimal places'),
        price_per_meal: z.literal(0).optional(),
        absence_credit: z.literal(false).optional(),
    }),
};

// POST /api/subscribers/plans
router.post('/plans', validate(createPlanSchema), async (req, res) => {
    try {
        const { messId, name, meals_included, price_monthly, price_per_meal, absence_credit } = req.body;

        const mess = await requireMessAccess(req, res, messId,['admin','manager']);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('subscription_plans')
            .insert({
                mess_id: messId, name,
                meals_included: meals_included || ['breakfast', 'lunch', 'dinner'],
                price_monthly: price_monthly || 0,
                price_per_meal: price_per_meal || 0,
                absence_credit: absence_credit || false,
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json({ data, error: null });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'Create plan error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const updatePlanSchema = {
    params: z.object({
        id: z.string().uuid('Invalid plan ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required').optional(),
        meals_included: z.array(z.string()).optional(),
        price_monthly: z.number().nonnegative().optional(),
        price_per_meal: z.number().nonnegative().optional(),
        absence_credit: z.boolean().optional(),
    }),
};

// PUT /api/subscribers/plans/:id
router.put('/plans/:id', validate(updatePlanSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;
        const { name, meals_included, price_monthly, price_per_meal, absence_credit } = req.body;

        // Verify plan belongs to user's org
        const { data: plan } = await supabaseAdmin
            .from('subscription_plans')
            .select('id, mess_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!plan || plan.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req,res,plan.mess_id,['admin','manager'])) return;

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (meals_included !== undefined) updateData.meals_included = meals_included;
        if (price_monthly !== undefined) updateData.price_monthly = price_monthly;
        if (price_per_meal !== undefined) updateData.price_per_meal = price_per_meal;
        if (absence_credit !== undefined) updateData.absence_credit = absence_credit;

        const { data, error } = await supabaseAdmin
            .from('subscription_plans')
            .update(updateData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        res.json({ data, error: null });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'Update plan error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const deletePlanSchema = {
    params: z.object({
        id: z.string().uuid('Invalid plan ID format'),
    }),
};

// DELETE /api/subscribers/plans/:id
router.delete('/plans/:id', validate(deletePlanSchema), async (req, res) => {
    return res.status(409).json({ error: 'Plan deletion is disabled to retain member contract history.', code: 'PLAN_DELETION_DISABLED', data: null });
});

// ============================================================
// SUBSCRIBERS
// ============================================================

const getSubscribersSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
        page: z.string().optional(),
        pageSize: z.string().optional(),
        search: z.string().optional(),
    }),
};

// GET /api/subscribers?messId&page=1&pageSize=50&search=
router.get('/', validate(getSubscribersSchema), async (req, res) => {
    try {
        const { messId } = req.query;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { limit, offset, page, pageSize } = parsePagination(req.query);
        const search = parseSearch(req.query);

        // Get all subscribers for count and pagination
        let query = supabaseAdmin
            .from('subscribers')
            .select(`*, profiles!profile_id(name, phone, email), subscription_plans(name, meals_included, price_monthly, price_per_meal), ${fixedContractSelection}`, { count: 'exact' })
            .eq('mess_id', messId);

        if (search) {
            query = query.or(`name.ilike.${search},phone.ilike.${search}`, { foreignTable: 'profiles' });
        }

        const { data: allSubs, count: totalCount, error } = await query
            .order('name', { foreignTable: 'profiles' })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        const today=new Intl.DateTimeFormat('en-CA',{timeZone:mess.timezone || 'Asia/Kolkata'}).format(new Date());
        const result = (allSubs || []).map(s => {
            const fixed=s.billing_mode==='fixed_period_v1'?fixedSummary(s,today):null;
            return ({
            ...s,
            name: s.profiles?.name, phone: s.profiles?.phone, email: s.profiles?.email,
            status:fixed?.status??s.status, contracts:fixed?.contracts, last_contract_end:fixed?.last_contract_end,
            member_fixed_contracts:undefined,
            plan_name: fixed?.selected?.plan_name ?? s.subscription_plans?.name,
            meals_included: fixed?.selected?.meals ?? s.subscription_plans?.meals_included,
            price_monthly: s.billing_mode==='fixed_period_v1' ? null : s.subscription_plans?.price_monthly,
            price_per_meal: s.subscription_plans?.price_per_meal,
            profiles: undefined, subscription_plans: undefined,
        });});

        res.json({
            data: result,
            pagination: buildPaginationMeta(totalCount || 0, page, pageSize),
            error: null
        });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'Fetch subscribers error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// New memberships require an atomic, snapshotted contract; existing records are not converted.
router.post('/', (_req,res)=>res.status(409).json({data:null,error:'Create a fixed-period contract to enroll a new member.',code:'FIXED_CONTRACT_REQUIRED'}));

const updateSubscriberSchema = {
    params: z.object({
        id: z.string().uuid('Invalid subscriber ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required').optional(),
        phone: z.string().optional(),
        planId: z.string().uuid('Invalid planId format').optional(),
        status: z.enum(['active', 'paused', 'cancelled']).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid end date').optional(),
    }),
};

// PUT /api/subscribers/:id
router.put('/:id', validate(updateSubscriberSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;
        const { name, phone, planId, status, endDate } = req.body;

        const { data: sub } = await supabaseAdmin
            .from('subscribers')
            .select('id, mess_id, profile_id, billing_mode, messes!inner(org_id)')
            .eq('id', id)
            .single();
        if (!sub || sub.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req,res,sub.mess_id,['admin','manager'])) return;

        if(sub.billing_mode==='fixed_period_v1' && (planId!==undefined || status!==undefined || endDate!==undefined))
            return res.status(409).json({data:null,error:'Purchased terms cannot be edited. Renewal and cancellation require a separate audited workflow.',code:'FIXED_TERMS_IMMUTABLE'});

        // Update profile
        if (name || phone) {
            const profileUpdate = {};
            if (name) profileUpdate.name = name;
            if (phone) profileUpdate.phone = phone;
            await supabaseAdmin.from('profiles').update(profileUpdate).eq('id', sub.profile_id);
        }

        // Update subscriber
        const subUpdate = {};
        if (planId !== undefined) subUpdate.plan_id = planId;
        if (status !== undefined) subUpdate.status = status;
        if (endDate !== undefined) subUpdate.end_date = endDate;

        if (Object.keys(subUpdate).length > 0) {
            const { error: updateError } = await supabaseAdmin.from('subscribers').update(subUpdate).eq('id', id);
            if (updateError) throw updateError;
        }

        // Return full record
        const { data: full } = await supabaseAdmin
            .from('subscribers')
            .select('*, profiles!profile_id(name, phone, email), subscription_plans(name, meals_included, price_monthly, price_per_meal)')
            .eq('id', id)
            .single();

        res.json({
            data: {
                ...full, name: full?.profiles?.name, phone: full?.profiles?.phone, email: full?.profiles?.email,
                plan_name: full?.subscription_plans?.name,
                profiles: undefined, subscription_plans: undefined,
            },
            error: null
        });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'Update subscriber error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const deleteSubscriberSchema = {
    params: z.object({
        id: z.string().uuid('Invalid subscriber ID format'),
    }),
};

// Permanent deletion cannot erase credits, attendance or issued financial history.
router.delete("/:id", validate(deleteSubscriberSchema), (_req, res) => res.status(409).json({
    error: "Member deletion is disabled. Cancel membership while retaining credits, dues and history.",
    code: "MEMBER_DELETION_DISABLED", data: null,
}));

export default router;
