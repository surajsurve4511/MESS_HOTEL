import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/tabs
// Fetch all active room tabs (unpaid pos_orders where payment_method = 'tab')
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        const result = await pool.query(`
            SELECT 
                customer_name as room_number,
                COUNT(id) as total_orders,
                SUM(total_amount) as total_due,
                MAX(created_at) as last_order_time,
                json_agg(
                    json_build_object(
                        'id', id,
                        'amount', total_amount,
                        'time', created_at,
                        'status', status
                    )
                ) as orders
            FROM pos_orders
            WHERE mess_id = $1 AND payment_method = 'tab'
            GROUP BY customer_name
            ORDER BY total_due DESC
        `, [messId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch tabs error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/tabs/settle
// Settle all tabs for a specific room/customer
router.put('/settle', async (req, res) => {
    try {
        const { messId, roomNumber, paymentMethod } = req.body;

        if (!messId || !roomNumber || !['cash', 'upi', 'card'].includes(paymentMethod)) {
            return res.status(400).json({ error: 'Invalid settlement request' });
        }

        // Change all 'tab' orders for this room to the actual payment method
        const result = await pool.query(`
            UPDATE pos_orders
            SET payment_method = $1
            WHERE mess_id = $2 AND customer_name = $3 AND payment_method = 'tab'
            RETURNING id, total_amount
        `, [paymentMethod, messId, roomNumber]);

        const settledAmount = result.rows.reduce((sum, row) => sum + parseFloat(row.total_amount), 0);

        res.json({ message: 'Tab settled successfully', ordersCleared: result.rowCount, settledAmount });
    } catch (err) {
        console.error('Settle tab error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
