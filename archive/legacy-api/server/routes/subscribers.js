import express from 'express';
import pool from '../db.js';

const router = express.Router();

// ============================================================
// SUBSCRIPTION PLANS
// ============================================================

// GET /api/subscribers/plans?messId
router.get('/plans', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        const result = await pool.query(
            'SELECT * FROM subscription_plans WHERE mess_id = $1 ORDER BY name',
            [messId]
        );
        res.json(result.rows);
    } catch (err) {
        console.error('Fetch plans error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/subscribers/plans
router.post('/plans', async (req, res) => {
    try {
        const { messId, name, meals_included, price_monthly, price_per_meal, absence_credit } = req.body;
        if (!messId || !name) return res.status(400).json({ error: 'messId and name required' });

        const result = await pool.query(`
            INSERT INTO subscription_plans (mess_id, name, meals_included, price_monthly, price_per_meal, absence_credit)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
        `, [messId, name, JSON.stringify(meals_included || ['breakfast', 'lunch', 'dinner']),
            price_monthly || 0, price_per_meal || 0, absence_credit || false]);

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Create plan error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/subscribers/plans/:id
router.put('/plans/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, meals_included, price_monthly, price_per_meal, absence_credit } = req.body;

        const result = await pool.query(`
            UPDATE subscription_plans
            SET name = COALESCE($1, name),
                meals_included = COALESCE($2, meals_included),
                price_monthly = COALESCE($3, price_monthly),
                price_per_meal = COALESCE($4, price_per_meal),
                absence_credit = COALESCE($5, absence_credit)
            WHERE id = $6 RETURNING *
        `, [name, meals_included ? JSON.stringify(meals_included) : null,
            price_monthly, price_per_meal, absence_credit, id]);

        if (result.rows.length === 0) return res.status(404).json({ error: 'Plan not found' });
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update plan error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/subscribers/plans/:id
router.delete('/plans/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query('DELETE FROM subscription_plans WHERE id = $1 RETURNING name', [id]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Plan not found' });
        res.json({ message: `Plan "${result.rows[0].name}" deleted` });
    } catch (err) {
        console.error('Delete plan error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// ============================================================
// SUBSCRIBERS
// ============================================================

// GET /api/subscribers?messId
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        const result = await pool.query(`
            SELECT s.*, p.name, p.phone, p.email,
                   sp.name AS plan_name, sp.meals_included, sp.price_monthly, sp.price_per_meal
            FROM subscribers s
            JOIN profiles p ON s.profile_id = p.id
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE s.mess_id = $1
            ORDER BY p.name ASC
        `, [messId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch subscribers error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/subscribers — Auto-create profile + enroll
router.post('/', async (req, res) => {
    try {
        const { messId, name, phone, email, planId, startDate } = req.body;
        const orgId = req.user.org_id;

        if (!messId || !name) return res.status(400).json({ error: 'messId and name required' });

        await pool.query('BEGIN');

        // Create a profile for the subscriber
        const profileResult = await pool.query(`
            INSERT INTO profiles (org_id, name, phone, email)
            VALUES ($1, $2, $3, $4)
            RETURNING id
        `, [orgId, name, phone || null, email || null]);

        const profileId = profileResult.rows[0].id;

        // Create subscriber record
        const subResult = await pool.query(`
            INSERT INTO subscribers (mess_id, profile_id, plan_id, start_date, status)
            VALUES ($1, $2, $3, $4, 'active')
            RETURNING *
        `, [messId, profileId, planId || null, startDate || new Date().toISOString().split('T')[0]]);

        await pool.query('COMMIT');

        // Return with profile info
        const full = await pool.query(`
            SELECT s.*, p.name, p.phone, p.email,
                   sp.name AS plan_name, sp.meals_included, sp.price_monthly, sp.price_per_meal
            FROM subscribers s
            JOIN profiles p ON s.profile_id = p.id
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE s.id = $1
        `, [subResult.rows[0].id]);

        res.status(201).json(full.rows[0]);
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Create subscriber error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/subscribers/:id
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, phone, planId, status, endDate } = req.body;

        // Get subscriber's profile_id
        const sub = await pool.query('SELECT profile_id FROM subscribers WHERE id = $1', [id]);
        if (sub.rows.length === 0) return res.status(404).json({ error: 'Subscriber not found' });

        await pool.query('BEGIN');

        // Update profile
        if (name || phone) {
            await pool.query(`
                UPDATE profiles SET name = COALESCE($1, name), phone = COALESCE($2, phone)
                WHERE id = $3
            `, [name, phone, sub.rows[0].profile_id]);
        }

        // Update subscriber
        await pool.query(`
            UPDATE subscribers
            SET plan_id = COALESCE($1, plan_id),
                status = COALESCE($2, status),
                end_date = COALESCE($3, end_date)
            WHERE id = $4
        `, [planId, status, endDate, id]);

        await pool.query('COMMIT');

        const full = await pool.query(`
            SELECT s.*, p.name, p.phone, p.email,
                   sp.name AS plan_name, sp.meals_included, sp.price_monthly, sp.price_per_meal
            FROM subscribers s
            JOIN profiles p ON s.profile_id = p.id
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE s.id = $1
        `, [id]);

        res.json(full.rows[0]);
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Update subscriber error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/subscribers/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query('BEGIN');
        await pool.query('DELETE FROM subscriber_attendance WHERE subscriber_id = $1', [id]);
        const result = await pool.query('DELETE FROM subscribers WHERE id = $1 RETURNING profile_id', [id]);
        if (result.rows.length === 0) {
            await pool.query('ROLLBACK');
            return res.status(404).json({ error: 'Subscriber not found' });
        }
        await pool.query('COMMIT');
        res.json({ message: 'Subscriber removed' });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Delete subscriber error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
