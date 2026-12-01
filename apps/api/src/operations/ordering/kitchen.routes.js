/** Legacy kitchen endpoints with resource-bound action authority. Codex, 2026-10-08. */
import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { requirePolicy } from '../../platform/security/security.js';
import { requireMessAccess } from '../../lib/authz.js';
import { logger } from '../../platform/observability/logger.js';

const router = express.Router();

// GET /api/kds — Kitchen Display System tickets
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        // Verify mess belongs to user's org
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        // Get POS orders that are 'preparing' or 'ready' for today
        const today = new Date().toISOString().split('T')[0];
        const { data: orders, error } = await supabaseAdmin
            .from('pos_orders')
            .select('id, customer_name, status, created_at, pos_order_items(id, qty, dishes(name, image_url))')
            .eq('mess_id', messId)
            .in('status', ['preparing', 'ready'])
            .gte('created_at', today)
            .order('created_at');

        if (error) throw error;

        const result = (orders || []).map(o => ({
            id: o.id,
            customer_name: o.customer_name,
            status: o.status,
            created_at: o.created_at,
            items: (o.pos_order_items || []).map(i => ({
                id: i.id,
                dish_name: i.dishes?.name,
                qty: i.qty,
                image_url: i.dishes?.image_url,
            })),
        }));

        res.json(result);
    } catch (err) {
        logger.error({ event: 'KITCHEN_UNAVAILABLE' }, 'Kitchen tickets unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/kds/:id/status
router.put('/:id/status', requirePolicy('orders:TransitionKitchen'), async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const orgId = req.user.org_id;

        if (!['preparing', 'ready', 'completed'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }

        // Verify order belongs to user's org
        const { data: order, error: orderError } = await supabaseAdmin
            .from('pos_orders')
            .select('id, mess_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (orderError) throw orderError;

        if (!order || order.messes?.org_id !== orgId) {
            return res.status(403).json({ error: 'Access denied' });
        }

        if (!await requireMessAccess(req, res, order.mess_id)) return;

        const { data, error } = await supabaseAdmin
            .from('pos_orders')
            .update({ status })
            .eq('id', id).eq('mess_id', order.mess_id)
            .select('id, status')
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Order not found' });
        res.json(data);
    } catch (err) {
        logger.error({ event: 'KITCHEN_UNAVAILABLE' }, 'Kitchen update unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
