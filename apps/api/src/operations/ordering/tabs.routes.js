import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';

import { requireMessAccess } from '../../lib/authz.js';

const router = express.Router();

// GET /api/tabs — Fetch running tabs (unpaid orders where payment_method = 'tab')
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: orders, error } = await supabaseAdmin
            .from('pos_orders')
            .select('id, customer_name, total_amount, created_at, status')
            .eq('mess_id', messId)
            .eq('payment_method', 'tab');

        if (error) throw error;

        // Group by customer_name
        const tabMap = {};
        for (const order of (orders || [])) {
            const room = order.customer_name;
            if (!tabMap[room]) {
                tabMap[room] = {
                    room_number: room,
                    total_orders: 0,
                    total_due: 0,
                    last_order_time: order.created_at,
                    orders: [],
                };
            }
            tabMap[room].total_orders++;
            tabMap[room].total_due += parseFloat(order.total_amount || 0);
            if (order.created_at > tabMap[room].last_order_time) {
                tabMap[room].last_order_time = order.created_at;
            }
            tabMap[room].orders.push({
                id: order.id,
                amount: order.total_amount,
                time: order.created_at,
                status: order.status,
            });
        }

        const result = Object.values(tabMap).sort((a, b) => b.total_due - a.total_due);
        res.json(result);
    } catch (err) {
        console.error('Fetch tabs error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/tabs/settle
router.put('/settle', async (req, res) => {
    try {
        const { messId, roomNumber, paymentMethod } = req.body;

        if (!messId || !roomNumber || !['cash', 'upi', 'card'].includes(paymentMethod)) {
            return res.status(400).json({ error: 'Invalid settlement request' });
        }

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('pos_orders')
            .update({ payment_method: paymentMethod })
            .eq('mess_id', messId)
            .eq('customer_name', roomNumber)
            .eq('payment_method', 'tab')
            .select('id, total_amount');

        if (error) throw error;

        const settledAmount = (data || []).reduce((sum, row) => sum + parseFloat(row.total_amount || 0), 0);
        res.json({ message: 'Tab settled successfully', ordersCleared: data?.length || 0, settledAmount });
    } catch (err) {
        console.error('Settle tab error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
