/** Dispatch endpoints with persisted destination/assignee authority. Codex, 2026-10-08. */
import { Router } from 'express';
import { z } from 'zod';
import supabaseAdmin from '../../platform/data/supabase.js';
import { getScopedMessIds, requireMessAccess } from '../../lib/authz.js';
import { locationAuthority } from '../../platform/security/locationAuthority.js';
import { requireTaskAssignee } from '../staff/staffScope.js';
import { logger } from '../../platform/observability/logger.js';
import { locationWriteFailure } from '../../platform/locations/locationWriteFailure.js';
import { validate } from '../../platform/security/validate.js';

const router = Router();
const statusInput = { params: z.object({ id: z.string().uuid() }),
    body: z.object({ status: z.enum(['pending', 'in_transit', 'completed', 'cancelled']) }).passthrough() };

// GET /api/transport/dispatches
router.get('/dispatches', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const authority = await locationAuthority(req);
        const messIds = await getScopedMessIds(req, res);
        if (!messIds) return;
        if (!authority.owner && !messIds.length) return res.json([]);
        let query = supabaseAdmin
            .from('dispatch_orders')
            .select('*, messes!to_mess_id(name), profiles!assigned_to(name)')
            .eq('org_id', orgId)
            .order('scheduled_at', { ascending: false, nullsFirst: false });
        if (!authority.owner) query = query.in('to_mess_id', messIds);
        const { data, error } = await query;

        if (error) throw error;

        // Flatten the joined data
        const result = (data || []).map(d => ({
            ...d,
            dest_mess_name: d.messes?.name || null,
            driver_name: d.profiles?.name || null,
            messes: undefined,
            profiles: undefined,
        }));

        res.json(result);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: 'DISPATCH_UNAVAILABLE' }, 'Fetch dispatches unavailable');
        res.status(500).json({ error: 'Failed to fetch dispatches' });
    }
});

// POST /api/transport/dispatches
router.post('/dispatches', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { to_mess_id, items, assigned_to, scheduled_at } = req.body;

        if (!await requireMessAccess(req, res, to_mess_id)) return;
        if (!await requireTaskAssignee(req, res, to_mess_id, assigned_to)) return;

        const { data, error } = await supabaseAdmin
            .from('dispatch_orders')
            .insert({
                org_id: orgId, to_mess_id, items,
                assigned_to: assigned_to || null,
                scheduled_at: scheduled_at || null,
                status: 'pending',
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: 'DISPATCH_UNAVAILABLE' }, 'Create dispatch unavailable');
        res.status(500).json({ error: 'Failed to create dispatch order' });
    }
});

// PUT /api/transport/dispatches/:id/status
router.put('/dispatches/:id/status', validate(statusInput), async (req, res) => {
    try {
        const { status } = req.body;
        const orgId = req.user.org_id;

        const { data: dispatch, error: readError } = await supabaseAdmin.from('dispatch_orders')
            .select('*').eq('id', req.params.id).eq('org_id', orgId).maybeSingle();
        if (readError) throw readError;
        if (!dispatch) return res.status(404).json({ error: 'Dispatch order not found' });
        if (!dispatch.to_mess_id) return res.status(409).json({ error: 'Dispatch destination requires operator review.', code: 'DISPATCH_LOCATION_REQUIRED' });
        if (!await requireMessAccess(req, res, dispatch.to_mess_id)) return;
        if (dispatch.status === status) return res.json(dispatch);

        const updateData = { status };
        if (status === 'completed') {
            updateData.completed_at = new Date().toISOString();
        }

        const { data, error } = await supabaseAdmin
            .from('dispatch_orders')
            .update(updateData)
            .eq('id', req.params.id)
            .eq('org_id', orgId)
            .eq('to_mess_id', dispatch.to_mess_id).eq('status', dispatch.status)
            .select()
            .maybeSingle();

        if (error) throw error;
        if (!data) return res.status(409).json({ error: 'Dispatch changed. Refresh before retrying.', code: 'DISPATCH_CHANGED' });
        res.json(data);
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ event: 'DISPATCH_UNAVAILABLE' }, 'Update dispatch status unavailable');
        res.status(500).json({ error: 'Failed to update status' });
    }
});

export default router;
