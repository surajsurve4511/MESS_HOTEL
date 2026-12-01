import express from 'express';
import pool from '../db.js';

const router = express.Router();

// Get all dishes for the organization
router.get('/', async (req, res) => {
    try {
        // user object is attached by auth middleware
        const orgId = req.user.org_id;

        // Fetch dishes and their associated ingredients
        const result = await pool.query(`
            SELECT 
                d.*,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', di.id,
                            'ingredient_id', di.ingredient_id,
                            'name', i.name,
                            'qty_per_portion', di.qty_per_portion,
                            'unit', di.unit
                        )
                    ) FILTER (WHERE di.id IS NOT NULL), 
                    '[]'
                ) as recipe
            FROM dishes d
            LEFT JOIN dish_ingredients di ON d.id = di.dish_id
            LEFT JOIN ingredients i ON di.ingredient_id = i.id
            WHERE d.org_id = $1
            GROUP BY d.id
            ORDER BY d.name ASC
        `, [orgId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch dishes error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Create a new dish
router.post('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, category, is_veg, prep_time_mins, est_cost_per_portion, notes, image_url, recipe } = req.body;

        await pool.query('BEGIN');

        // Insert the dish
        const dishResult = await pool.query(`
            INSERT INTO dishes (org_id, name, category, is_veg, prep_time_mins, est_cost_per_portion, notes, image_url)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *
        `, [orgId, name, category, is_veg, prep_time_mins, est_cost_per_portion, notes, image_url || null]);

        const dish = dishResult.rows[0];

        // Insert ingredients if provided
        if (recipe && Array.isArray(recipe) && recipe.length > 0) {
            for (const item of recipe) {
                await pool.query(`
                    INSERT INTO dish_ingredients (dish_id, ingredient_id, qty_per_portion, unit)
                    VALUES ($1, $2, $3, $4)
                `, [dish.id, item.ingredient_id, item.qty_per_portion, item.unit]);
            }
        }

        await pool.query('COMMIT');

        // Fetch the complete created dish format
        const finalDish = await pool.query(`
            SELECT 
                d.*,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', di.id,
                            'ingredient_id', di.ingredient_id,
                            'qty_per_portion', di.qty_per_portion,
                            'unit', di.unit
                        )
                    ) FILTER (WHERE di.id IS NOT NULL), 
                    '[]'
                ) as recipe
            FROM dishes d
            LEFT JOIN dish_ingredients di ON d.id = di.dish_id
            WHERE d.id = $1
            GROUP BY d.id
        `, [dish.id]);

        res.status(201).json(finalDish.rows[0]);
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Create dish error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update a dish
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, category, prep_time_mins, est_cost_per_portion, notes, image_url, recipe } = req.body;

        await pool.query('BEGIN');

        await pool.query(`
            UPDATE dishes 
            SET name = COALESCE($1, name),
                category = COALESCE($2, category),
                prep_time_mins = COALESCE($3, prep_time_mins),
                est_cost_per_portion = COALESCE($4, est_cost_per_portion),
                notes = COALESCE($5, notes),
                image_url = $6
            WHERE id = $7
        `, [name, category, prep_time_mins, est_cost_per_portion, notes, image_url || null, id]);

        // Sync recipe if provided
        if (recipe && Array.isArray(recipe)) {
            await pool.query('DELETE FROM dish_ingredients WHERE dish_id = $1', [id]);
            for (const item of recipe) {
                if (item.ingredient_id && item.qty_per_portion > 0) {
                    await pool.query(`
                        INSERT INTO dish_ingredients (dish_id, ingredient_id, qty_per_portion, unit)
                        VALUES ($1, $2, $3, $4)
                    `, [id, item.ingredient_id, item.qty_per_portion, item.unit || 'kg']);
                }
            }
        }

        await pool.query('COMMIT');

        // Fetch updated dish with recipe
        const result = await pool.query(`
            SELECT d.*,
                COALESCE(json_agg(json_build_object(
                    'id', di.id, 'ingredient_id', di.ingredient_id,
                    'name', i.name, 'qty_per_portion', di.qty_per_portion, 'unit', di.unit
                )) FILTER (WHERE di.id IS NOT NULL), '[]') as recipe
            FROM dishes d
            LEFT JOIN dish_ingredients di ON d.id = di.dish_id
            LEFT JOIN ingredients i ON di.ingredient_id = i.id
            WHERE d.id = $1
            GROUP BY d.id
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Dish not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Update dish error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete a dish
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;

        await pool.query('BEGIN');
        await pool.query('DELETE FROM dish_ingredients WHERE dish_id = $1', [id]);
        const result = await pool.query('DELETE FROM dishes WHERE id = $1 RETURNING id, name', [id]);
        await pool.query('COMMIT');

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Dish not found' });
        }

        res.json({ message: `Dish "${result.rows[0].name}" deleted` });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Delete dish error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
