import express from 'express';
import pool from '../db.js';

const router = express.Router();

// Get all ingredients for the organization
router.get('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;

        const result = await pool.query(`
            SELECT * FROM ingredients 
            WHERE org_id = $1 
            ORDER BY name ASC
        `, [orgId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch ingredients error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Create a new ingredient
router.post('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, unit, category, is_central } = req.body;

        const result = await pool.query(`
            INSERT INTO ingredients (org_id, name, unit, category, is_central)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
        `, [orgId, name, unit, category, is_central]);

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Create ingredient error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update an ingredient
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, unit, category, is_central } = req.body;

        const result = await pool.query(`
            UPDATE ingredients
            SET name = COALESCE($1, name),
                unit = COALESCE($2, unit),
                category = COALESCE($3, category),
                is_central = COALESCE($4, is_central)
            WHERE id = $5
            RETURNING *
        `, [name, unit, category, is_central, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ingredient not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update ingredient error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete an ingredient
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;

        await pool.query('BEGIN');
        await pool.query('DELETE FROM dish_ingredients WHERE ingredient_id = $1', [id]);
        await pool.query('DELETE FROM mess_inventory WHERE ingredient_id = $1', [id]);
        await pool.query('DELETE FROM inventory_txns WHERE ingredient_id = $1', [id]);
        const result = await pool.query('DELETE FROM ingredients WHERE id = $1 RETURNING name', [id]);
        await pool.query('COMMIT');

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ingredient not found' });
        }
        res.json({ message: `Ingredient "${result.rows[0].name}" deleted` });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Delete ingredient error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
