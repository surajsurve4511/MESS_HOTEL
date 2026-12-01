import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/attendance?messId&date — Daily attendance grid
router.get('/', async (req, res) => {
    try {
        const { messId, date } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        const targetDate = date || new Date().toISOString().split('T')[0];

        // Get all active subscribers for this mess
        const subscribers = await pool.query(`
            SELECT s.id AS subscriber_id, s.plan_id, s.status,
                   p.name, p.phone,
                   sp.name AS plan_name, sp.meals_included
            FROM subscribers s
            JOIN profiles p ON s.profile_id = p.id
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE s.mess_id = $1 AND s.status = 'active'
            ORDER BY p.name
        `, [messId]);

        // Get existing attendance records for the date
        const attendance = await pool.query(`
            SELECT * FROM subscriber_attendance
            WHERE mess_id = $1 AND date = $2
        `, [messId, targetDate]);

        // Build a lookup: { subscriberId_mealType: record }
        const attendanceMap = {};
        for (const rec of attendance.rows) {
            attendanceMap[`${rec.subscriber_id}_${rec.meal_type}`] = rec;
        }

        // Build the grid
        const grid = subscribers.rows.map(sub => {
            const meals = sub.meals_included || ['breakfast', 'lunch', 'dinner'];
            const mealStatuses = {};
            for (const meal of ['breakfast', 'lunch', 'snacks', 'dinner']) {
                const key = `${sub.subscriber_id}_${meal}`;
                const rec = attendanceMap[key];
                mealStatuses[meal] = {
                    included: meals.includes(meal),
                    status: rec?.status || null, // null = not marked yet
                    id: rec?.id || null,
                };
            }
            return {
                subscriber_id: sub.subscriber_id,
                name: sub.name,
                phone: sub.phone,
                plan_name: sub.plan_name,
                meals: mealStatuses,
            };
        });

        // Summary
        const totalActive = subscribers.rows.length;
        const markedCount = attendance.rows.filter(r => r.status === 'present').length;
        const absentCount = attendance.rows.filter(r => r.status === 'absent').length;

        res.json({
            date: targetDate,
            totalSubscribers: totalActive,
            presentCount: markedCount,
            absentCount: absentCount,
            grid,
        });
    } catch (err) {
        console.error('Attendance grid error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/attendance/mark — Mark single subscriber for a meal
router.post('/mark', async (req, res) => {
    try {
        const { messId, subscriberId, mealType, date, status } = req.body;
        const userId = req.user.id;

        if (!messId || !subscriberId || !mealType || !status) {
            return res.status(400).json({ error: 'messId, subscriberId, mealType, status required' });
        }

        const targetDate = date || new Date().toISOString().split('T')[0];

        // Upsert attendance
        const existing = await pool.query(
            'SELECT id FROM subscriber_attendance WHERE subscriber_id = $1 AND date = $2 AND meal_type = $3',
            [subscriberId, targetDate, mealType]
        );

        if (existing.rows.length > 0) {
            await pool.query(`
                UPDATE subscriber_attendance SET status = $1, marked_by = $2, marked_at = NOW()
                WHERE id = $3
            `, [status, userId, existing.rows[0].id]);
        } else {
            await pool.query(`
                INSERT INTO subscriber_attendance (mess_id, subscriber_id, date, meal_type, status, marked_by, marked_at)
                VALUES ($1, $2, $3, $4, $5, $6, NOW())
            `, [messId, subscriberId, targetDate, mealType, status, userId]);
        }

        res.json({ message: `Marked ${status}` });
    } catch (err) {
        console.error('Mark attendance error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/attendance/bulk-mark — Bulk mark all subscribers for a meal
router.post('/bulk-mark', async (req, res) => {
    try {
        const { messId, mealType, date, status } = req.body;
        const userId = req.user.id;

        if (!messId || !mealType || !status) {
            return res.status(400).json({ error: 'messId, mealType, status required' });
        }

        const targetDate = date || new Date().toISOString().split('T')[0];

        // Get all active subscribers whose plan includes this meal
        const subs = await pool.query(`
            SELECT s.id AS subscriber_id
            FROM subscribers s
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE s.mess_id = $1 AND s.status = 'active'
              AND (sp.meals_included IS NULL OR sp.meals_included @> $2::jsonb)
        `, [messId, JSON.stringify([mealType])]);

        let count = 0;
        for (const sub of subs.rows) {
            const existing = await pool.query(
                'SELECT id FROM subscriber_attendance WHERE subscriber_id = $1 AND date = $2 AND meal_type = $3',
                [sub.subscriber_id, targetDate, mealType]
            );

            if (existing.rows.length > 0) {
                await pool.query('UPDATE subscriber_attendance SET status = $1, marked_by = $2, marked_at = NOW() WHERE id = $3',
                    [status, userId, existing.rows[0].id]);
            } else {
                await pool.query(`
                    INSERT INTO subscriber_attendance (mess_id, subscriber_id, date, meal_type, status, marked_by, marked_at)
                    VALUES ($1, $2, $3, $4, $5, $6, NOW())
                `, [messId, sub.subscriber_id, targetDate, mealType, status, userId]);
            }
            count++;
        }

        res.json({ message: `Marked ${count} subscribers as ${status} for ${mealType}` });
    } catch (err) {
        console.error('Bulk mark error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
