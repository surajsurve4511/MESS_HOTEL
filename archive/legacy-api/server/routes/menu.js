import express from 'express';
import pool from '../db.js';

const router = express.Router();

// Get the menu for a specific mess and week
router.get('/', async (req, res) => {
    try {
        const { messId, startDate } = req.query;

        if (!messId || !startDate) {
            return res.status(400).json({ error: 'messId and startDate are required' });
        }

        // Fetch the week record
        const weekResult = await pool.query(
            'SELECT * FROM menu_weeks WHERE mess_id = $1 AND week_start_date = $2',
            [messId, startDate]
        );

        if (weekResult.rows.length === 0) {
            return res.json({ id: null, status: 'draft', slots: [] });
        }

        const week = weekResult.rows[0];

        // Fetch the slots
        const slotsResult = await pool.query(
            'SELECT * FROM menu_slots WHERE menu_week_id = $1 ORDER BY day_of_week, meal_type',
            [week.id]
        );

        res.json({
            ...week,
            slots: slotsResult.rows
        });
    } catch (err) {
        console.error('Fetch menu error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update or create a menu slot
router.post('/slots', async (req, res) => {
    try {
        const { messId, weekStartDate, dayOfWeek, mealType, dishes, portions, notes } = req.body;
        const userId = req.user.id; // From auth middleware

        if (!messId || !weekStartDate || !dayOfWeek || !mealType) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        await pool.query('BEGIN');

        // Find or create the menu_week
        let weekId;
        const weekResult = await pool.query(
            'SELECT id, status FROM menu_weeks WHERE mess_id = $1 AND week_start_date = $2',
            [messId, weekStartDate]
        );

        if (weekResult.rows.length === 0) {
            const insertWeek = await pool.query(`
                INSERT INTO menu_weeks (mess_id, week_start_date, status, created_by)
                VALUES ($1, $2, 'draft', $3)
                RETURNING id
            `, [messId, weekStartDate, userId]);
            weekId = insertWeek.rows[0].id;
        } else {
            weekId = weekResult.rows[0].id;
            // Prevent edits if already published
            if (weekResult.rows[0].status === 'published') {
                await pool.query('ROLLBACK');
                return res.status(400).json({ error: 'Cannot edit a published menu. Please unpublish first or make an ad-hoc day edit.' });
            }
        }

        // Find or create the menu_slot
        const slotResult = await pool.query(
            'SELECT id FROM menu_slots WHERE menu_week_id = $1 AND day_of_week = $2 AND meal_type = $3',
            [weekId, dayOfWeek, mealType]
        );

        let finalSlot;
        if (slotResult.rows.length === 0) {
            const insertSlot = await pool.query(`
                INSERT INTO menu_slots (menu_week_id, day_of_week, meal_type, dishes, portions, notes)
                VALUES ($1, $2, $3, $4, $5, $6)
                RETURNING *
            `, [weekId, dayOfWeek, mealType, JSON.stringify(dishes || []), portions || 50, notes || '']);
            finalSlot = insertSlot.rows[0];
        } else {
            const updateSlot = await pool.query(`
                UPDATE menu_slots 
                SET dishes = $1, portions = $2, notes = $3
                WHERE id = $4
                RETURNING *
            `, [JSON.stringify(dishes || []), portions || 50, notes || '', slotResult.rows[0].id]);
            finalSlot = updateSlot.rows[0];
        }

        await pool.query('COMMIT');
        res.json(finalSlot);
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Save menu slot error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Publish a menu week
router.post('/publish', async (req, res) => {
    try {
        const { messId, weekStartDate } = req.body;

        const result = await pool.query(`
            UPDATE menu_weeks 
            SET status = 'published', published_at = NOW()
            WHERE mess_id = $1 AND week_start_date = $2
            RETURNING *
        `, [messId, weekStartDate]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Menu week not found' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Publish menu error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Unpublish a menu week (back to draft — allows editing again)
router.post('/unpublish', async (req, res) => {
    try {
        const { messId, weekStartDate } = req.body;

        const result = await pool.query(`
            UPDATE menu_weeks 
            SET status = 'draft', published_at = NULL
            WHERE mess_id = $1 AND week_start_date = $2
            RETURNING *
        `, [messId, weekStartDate]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Menu week not found' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Unpublish menu error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete a menu week and all its slots
router.delete('/week', async (req, res) => {
    try {
        const { messId, weekStartDate } = req.query;

        if (!messId || !weekStartDate) {
            return res.status(400).json({ error: 'messId and weekStartDate required' });
        }

        // Find the week
        const weekResult = await pool.query(
            'SELECT id FROM menu_weeks WHERE mess_id = $1 AND week_start_date = $2',
            [messId, weekStartDate]
        );

        if (weekResult.rows.length === 0) {
            return res.status(404).json({ error: 'Menu week not found' });
        }

        const weekId = weekResult.rows[0].id;

        await pool.query('BEGIN');
        // Delete related tasks first
        await pool.query('DELETE FROM task_credits WHERE task_id IN (SELECT id FROM tasks WHERE linked_menu_slot_id IN (SELECT id FROM menu_slots WHERE menu_week_id = $1))', [weekId]);
        await pool.query('DELETE FROM tasks WHERE linked_menu_slot_id IN (SELECT id FROM menu_slots WHERE menu_week_id = $1)', [weekId]);
        // Delete slots then the week
        await pool.query('DELETE FROM menu_slots WHERE menu_week_id = $1', [weekId]);
        await pool.query('DELETE FROM menu_weeks WHERE id = $1', [weekId]);
        await pool.query('COMMIT');

        res.json({ message: 'Menu week deleted' });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Delete menu error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
