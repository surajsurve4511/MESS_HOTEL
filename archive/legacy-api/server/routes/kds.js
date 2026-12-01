import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/kds
// Fetch all active preparing or ready tickets for the Kitchen Display System
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        // Get POS orders that are 'preparing' or 'ready'
        const result = await pool.query(`
            SELECT 
                po.id, po.customer_name, po.status, po.created_at,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', poi.id,
                            'dish_name', d.name,
                            'qty', poi.qty,
                            'image_url', d.image_url
                        )
                    ) FILTER (WHERE poi.id IS NOT NULL), 
                    '[]'
                ) as items
            FROM pos_orders po
            LEFT JOIN pos_order_items poi ON po.id = poi.order_id
            LEFT JOIN dishes d ON poi.dish_id = d.id
            WHERE po.mess_id = $1 AND po.status IN ('preparing', 'ready') AND DATE(po.created_at) = CURRENT_DATE
            GROUP BY po.id
            ORDER BY po.created_at ASC
        `, [messId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch KDS tickets error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/kds/:id/status
// Update ticket status (preparing -> ready -> completed)
router.put('/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const profileId = req.user.id;

        if (!['preparing', 'ready', 'completed'].includes(status)) {
            return res.status(400).json({ error: 'Invalid sort status' });
        }

        const result = await pool.query(`
            UPDATE pos_orders
            SET status = $1
            WHERE id = $2
            RETURNING id, status
        `, [status, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Order not found' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update KDS ticket error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
