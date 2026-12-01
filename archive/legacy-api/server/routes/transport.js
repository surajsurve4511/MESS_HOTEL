import { Router } from 'express';
import pool from '../db.js';

const router = Router();

// GET /api/transport/dispatches
router.get('/dispatches', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const result = await pool.query(`
            SELECT d.*, m.name as dest_mess_name, p.name as driver_name
            FROM dispatch_orders d
            LEFT JOIN messes m ON d.to_mess_id = m.id
            LEFT JOIN profiles p ON d.assigned_to = p.id
            WHERE d.org_id = $1
            ORDER BY d.scheduled_at DESC NULLS LAST, d.created_at DESC
        `, [orgId]);
        res.json(result.rows);
    } catch (err) {
        console.error('Fetch dispatches error:', err);
        res.status(500).json({ error: 'Failed to fetch dispatches' });
    }
});

// POST /api/transport/dispatches
router.post('/dispatches', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { to_mess_id, items, assigned_to, scheduled_at } = req.body;
        
        const result = await pool.query(`
            INSERT INTO dispatch_orders (org_id, to_mess_id, items, assigned_to, scheduled_at, status)
            VALUES ($1, $2, $3, $4, $5, 'pending')
            RETURNING *
        `, [orgId, to_mess_id, JSON.stringify(items), assigned_to || null, scheduled_at || null]);
        
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Create dispatch error:', err);
        res.status(500).json({ error: 'Failed to create dispatch order' });
    }
});

// PUT /api/transport/dispatches/:id/status
router.put('/dispatches/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        const orgId = req.user.org_id;
        
        let query = 'UPDATE dispatch_orders SET status = $1';
        let params = [status, req.params.id, orgId];
        
        if (status === 'completed') {
            query += ', completed_at = NOW()';
        }
        
        query += ' WHERE id = $2 AND org_id = $3 RETURNING *';
        
        const result = await pool.query(query, params);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Dispatch order not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update dispatch status error:', err);
        res.status(500).json({ error: 'Failed to update status' });
    }
});

export default router;
