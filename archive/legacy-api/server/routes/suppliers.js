import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/suppliers — List all suppliers for the org
router.get('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;

        const result = await pool.query(`
            SELECT * FROM suppliers WHERE org_id = $1 ORDER BY name ASC
        `, [orgId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch suppliers error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/suppliers — Create a supplier
router.post('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, phone, type, items_supplied, payment_terms } = req.body;

        if (!name) return res.status(400).json({ error: 'Supplier name is required' });

        const result = await pool.query(`
            INSERT INTO suppliers (org_id, name, phone, type, items_supplied, payment_terms)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
        `, [orgId, name, phone || null, type || 'local', items_supplied || '', payment_terms || '']);

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Create supplier error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/suppliers/:id — Update a supplier
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, phone, type, items_supplied, payment_terms } = req.body;

        const result = await pool.query(`
            UPDATE suppliers
            SET name = COALESCE($1, name),
                phone = COALESCE($2, phone),
                type = COALESCE($3, type),
                items_supplied = COALESCE($4, items_supplied),
                payment_terms = COALESCE($5, payment_terms)
            WHERE id = $6
            RETURNING *
        `, [name, phone, type, items_supplied, payment_terms, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Supplier not found' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update supplier error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/suppliers/:id — Delete a supplier
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query('DELETE FROM suppliers WHERE id = $1 RETURNING name', [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Supplier not found' });
        }

        res.json({ message: `Supplier "${result.rows[0].name}" deleted` });
    } catch (err) {
        console.error('Delete supplier error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
