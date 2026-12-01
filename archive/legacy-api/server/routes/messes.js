import { Router } from 'express';
import pool from '../db.js';

const router = Router();

// GET /api/messes
router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`
      SELECT m.*,
        (SELECT COUNT(*)::int FROM subscribers s WHERE s.mess_id = m.id AND s.status = 'active') as subscriber_count,
        (SELECT COUNT(*)::int FROM workers w WHERE w.mess_id = m.id AND w.status = 'active') as worker_count
      FROM messes m
      WHERE m.is_active = true
      ORDER BY m.name
    `);
        res.json(result.rows);
    } catch (err) {
        console.error('Messes list error:', err);
        res.status(500).json({ error: 'Failed to fetch messes' });
    }
});

// GET /api/messes/:id
router.get('/:id', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM messes WHERE id = $1', [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Mess not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Mess detail error:', err);
        res.status(500).json({ error: 'Failed to fetch mess' });
    }
});

// POST /api/messes
router.post('/', async (req, res) => {
    try {
        const { org_id, name, address, capacity, timezone } = req.body;
        const result = await pool.query(
            `INSERT INTO messes (org_id, name, address, capacity, timezone)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
            [org_id, name, address, capacity || 100, timezone || 'Asia/Kolkata']
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Mess create error:', err);
        res.status(500).json({ error: 'Failed to create mess' });
    }
});

// PUT /api/messes/:id
router.put('/:id', async (req, res) => {
    try {
        const { name, address, capacity, timezone, is_active } = req.body;
        const result = await pool.query(
            `UPDATE messes SET name = COALESCE($1, name), address = COALESCE($2, address),
       capacity = COALESCE($3, capacity), timezone = COALESCE($4, timezone),
       is_active = COALESCE($5, is_active)
       WHERE id = $6 RETURNING *`,
            [name, address, capacity, timezone, is_active, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Mess not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Mess update error:', err);
        res.status(500).json({ error: 'Failed to update mess' });
    }
});

export default router;
