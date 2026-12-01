import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/workers — List workers for a mess with profile info and today's punch status
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        const userId = req.user.id;

        // Get the user's org to find the mess
        let messFilter = '';
        const params = [userId];
        let paramIdx = 2;

        if (messId) {
            messFilter = `AND w.mess_id = $${paramIdx++}`;
            params.push(messId);
        }

        const result = await pool.query(`
            SELECT w.*, 
                   p.name AS worker_name,
                   p.phone AS worker_phone,
                   p.email AS worker_email,
                   r.name AS role_name,
                   wa.check_in AS today_check_in,
                   wa.check_out AS today_check_out,
                   wa.status AS today_status
            FROM workers w
            JOIN profiles p ON p.id = w.profile_id
            LEFT JOIN roles r ON r.id = w.role_id
            LEFT JOIN worker_attendance wa ON wa.worker_id = w.id AND wa.date = CURRENT_DATE
            WHERE w.mess_id IN (
                SELECT m.id FROM messes m 
                JOIN profiles pr ON pr.org_id = m.org_id 
                WHERE pr.id = $1
            )
            ${messFilter}
            AND w.status = 'active'
            ORDER BY w.shift_start ASC NULLS LAST, p.name ASC
        `, params);

        res.json(result.rows);
    } catch (err) {
        console.error('List workers error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/workers — Add a new worker
router.post('/', async (req, res) => {
    try {
        const { messId, name, phone, workerType, shiftStart, shiftEnd, salaryMonthly } = req.body;
        const userId = req.user.id;

        if (!messId || !name) {
            return res.status(400).json({ error: 'messId and name required' });
        }

        await pool.query('BEGIN');

        // Get the org_id from the mess
        const messResult = await pool.query('SELECT org_id FROM messes WHERE id = $1', [messId]);
        if (messResult.rows.length === 0) {
            await pool.query('ROLLBACK');
            return res.status(404).json({ error: 'Mess not found' });
        }
        const orgId = messResult.rows[0].org_id;

        // Create a profile for the worker
        const profileResult = await pool.query(`
            INSERT INTO profiles (org_id, name, phone, email)
            VALUES ($1, $2, $3, NULL)
            RETURNING id
        `, [orgId, name, phone || null]);

        const profileId = profileResult.rows[0].id;

        // Find or create a role for the worker type
        let roleId = null;
        if (workerType) {
            const roleResult = await pool.query(
                'SELECT id FROM roles WHERE org_id = $1 AND name = $2',
                [orgId, workerType]
            );
            if (roleResult.rows.length > 0) {
                roleId = roleResult.rows[0].id;
            } else {
                const newRole = await pool.query(
                    `INSERT INTO roles (org_id, name, permissions, is_system) VALUES ($1, $2, '{}', false) RETURNING id`,
                    [orgId, workerType]
                );
                roleId = newRole.rows[0].id;
            }
        }

        // Create the worker record
        const workerResult = await pool.query(`
            INSERT INTO workers (mess_id, profile_id, role_id, shift_start, shift_end, salary_monthly)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
        `, [messId, profileId, roleId, shiftStart || null, shiftEnd || null, salaryMonthly || 0]);

        await pool.query('COMMIT');

        res.status(201).json({
            ...workerResult.rows[0],
            worker_name: name,
            worker_phone: phone,
            role_name: workerType,
        });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Create worker error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/workers/:id — Edit worker details
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, phone, shiftStart, shiftEnd, salaryMonthly, workerType } = req.body;

        // Update the worker record
        const workerResult = await pool.query(`
            UPDATE workers 
            SET shift_start = COALESCE($1, shift_start),
                shift_end = COALESCE($2, shift_end),
                salary_monthly = COALESCE($3, salary_monthly)
            WHERE id = $4
            RETURNING *
        `, [shiftStart, shiftEnd, salaryMonthly, id]);

        if (workerResult.rows.length === 0) {
            return res.status(404).json({ error: 'Worker not found' });
        }

        // Update the profile too
        if (name || phone) {
            await pool.query(`
                UPDATE profiles 
                SET name = COALESCE($1, name), phone = COALESCE($2, phone)
                WHERE id = $3
            `, [name, phone, workerResult.rows[0].profile_id]);
        }

        res.json(workerResult.rows[0]);
    } catch (err) {
        console.error('Edit worker error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/workers/:id/punch-in — Punch in + auto-assign today's meal tasks
router.post('/:id/punch-in', async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        // Get worker info
        const workerResult = await pool.query(
            'SELECT w.*, p.name AS worker_name FROM workers w JOIN profiles p ON p.id = w.profile_id WHERE w.id = $1',
            [id]
        );
        if (workerResult.rows.length === 0) {
            return res.status(404).json({ error: 'Worker not found' });
        }
        const worker = workerResult.rows[0];

        await pool.query('BEGIN');

        // Create or update attendance record for today
        const existingAttendance = await pool.query(
            'SELECT id FROM worker_attendance WHERE worker_id = $1 AND date = CURRENT_DATE',
            [id]
        );

        let attendanceId;
        if (existingAttendance.rows.length > 0) {
            // Re-punch-in (e.g. after a break)
            await pool.query(
                `UPDATE worker_attendance SET check_in = NOW(), check_out = NULL, status = 'present', marked_by = $1 WHERE id = $2 RETURNING id`,
                [userId, existingAttendance.rows[0].id]
            );
            attendanceId = existingAttendance.rows[0].id;
        } else {
            const attResult = await pool.query(`
                INSERT INTO worker_attendance (worker_id, mess_id, date, status, check_in, marked_by)
                VALUES ($1, $2, CURRENT_DATE, 'present', NOW(), $3)
                RETURNING id
            `, [id, worker.mess_id, userId]);
            attendanceId = attResult.rows[0].id;
        }

        // === AUTO-TASK ASSIGNMENT ===
        // Find today's menu slots that overlap with this worker's shift
        const today = new Date();
        const dayOfWeek = today.getDay() === 0 ? 7 : today.getDay(); // 1=Mon, 7=Sun

        // Get the current week's menu
        const mondayDate = new Date(today);
        mondayDate.setDate(today.getDate() - (today.getDay() === 0 ? 6 : today.getDay() - 1));
        const weekStartDate = mondayDate.toISOString().split('T')[0];

        const menuWeekResult = await pool.query(
            'SELECT id FROM menu_weeks WHERE mess_id = $1 AND week_start_date = $2',
            [worker.mess_id, weekStartDate]
        );

        let assignedTasks = 0;

        if (menuWeekResult.rows.length > 0) {
            const menuWeekId = menuWeekResult.rows[0].id;

            // Find unassigned open tasks for today's meals at this mess
            const unassignedTasks = await pool.query(`
                SELECT t.id, t.title 
                FROM tasks t
                WHERE t.mess_id = $1
                  AND t.status IN ('open', 'assigned')
                  AND t.assigned_to IS NULL
                  AND t.linked_menu_slot_id IN (
                      SELECT ms.id FROM menu_slots ms 
                      WHERE ms.menu_week_id = $2 AND ms.day_of_week = $3
                  )
                ORDER BY t.due_at ASC
            `, [worker.mess_id, menuWeekId, dayOfWeek]);

            // Assign all unassigned today's tasks to this worker
            for (const task of unassignedTasks.rows) {
                await pool.query(
                    `UPDATE tasks SET assigned_to = $1, status = 'in_progress' WHERE id = $2`,
                    [worker.profile_id, task.id]
                );
                assignedTasks++;
            }
        }

        await pool.query('COMMIT');

        res.json({
            message: `${worker.worker_name} punched in`,
            attendanceId,
            assignedTasks,
            punchInTime: new Date().toISOString(),
        });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Punch in error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/workers/:id/punch-out — Punch out
router.post('/:id/punch-out', async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        // Get worker name
        const workerResult = await pool.query(
            'SELECT w.*, p.name AS worker_name FROM workers w JOIN profiles p ON p.id = w.profile_id WHERE w.id = $1',
            [id]
        );
        if (workerResult.rows.length === 0) {
            return res.status(404).json({ error: 'Worker not found' });
        }
        const worker = workerResult.rows[0];

        // Update attendance with checkout time
        const attResult = await pool.query(`
            UPDATE worker_attendance 
            SET check_out = NOW(), marked_by = $1
            WHERE worker_id = $2 AND date = CURRENT_DATE AND check_out IS NULL
            RETURNING *
        `, [userId, id]);

        if (attResult.rows.length === 0) {
            return res.status(400).json({ error: 'No active punch-in found for today' });
        }

        // Unassign any tasks still in_progress for this worker and put them back to open
        // so the next cook who punches in picks them up
        const unfinished = await pool.query(`
            UPDATE tasks 
            SET assigned_to = NULL, status = 'open'
            WHERE assigned_to = $1 
              AND status = 'in_progress'
              AND DATE(due_at) = CURRENT_DATE
              AND mess_id = $2
            RETURNING id
        `, [worker.profile_id, worker.mess_id]);

        res.json({
            message: `${worker.worker_name} punched out`,
            punchOutTime: new Date().toISOString(),
            tasksReassigned: unfinished.rows.length,
        });
    } catch (err) {
        console.error('Punch out error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/workers/my-tasks — Get tasks for the currently logged-in worker
router.get('/my-tasks', async (req, res) => {
    try {
        const userId = req.user.id;

        const result = await pool.query(`
            SELECT t.*, 
                   p.name AS assigned_to_name
            FROM tasks t
            LEFT JOIN profiles p ON p.id = t.assigned_to
            WHERE t.assigned_to = $1
            ORDER BY 
                CASE t.status WHEN 'in_progress' THEN 1 WHEN 'open' THEN 2 WHEN 'assigned' THEN 3 WHEN 'done' THEN 4 END,
                t.due_at ASC NULLS LAST
        `, [userId]);

        res.json(result.rows);
    } catch (err) {
        console.error('My tasks error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/workers/attendance-today — Get today's attendance summary for a mess
router.get('/attendance-today', async (req, res) => {
    try {
        const { messId } = req.query;

        const result = await pool.query(`
            SELECT w.id AS worker_id,
                   p.name AS worker_name,
                   r.name AS role_name,
                   wa.check_in,
                   wa.check_out,
                   wa.status,
                   CASE WHEN wa.check_in IS NOT NULL AND wa.check_out IS NULL THEN true ELSE false END AS is_clocked_in
            FROM workers w
            JOIN profiles p ON p.id = w.profile_id
            LEFT JOIN roles r ON r.id = w.role_id
            LEFT JOIN worker_attendance wa ON wa.worker_id = w.id AND wa.date = CURRENT_DATE
            WHERE w.mess_id = $1 AND w.status = 'active'
            ORDER BY wa.check_in DESC NULLS LAST, p.name ASC
        `, [messId]);

        const summary = {
            total: result.rows.length,
            clockedIn: result.rows.filter(r => r.is_clocked_in).length,
            absent: result.rows.filter(r => !r.check_in).length,
            clockedOut: result.rows.filter(r => r.check_in && r.check_out).length,
            workers: result.rows,
        };

        res.json(summary);
    } catch (err) {
        console.error('Attendance today error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/workers/credits — Monthly credit summary for all workers in a mess
router.get('/credits', async (req, res) => {
    try {
        const { messId, month } = req.query;
        // month format: YYYY-MM-01 or left empty for current month
        const monthDate = month || new Date().toISOString().slice(0, 7) + '-01';

        const result = await pool.query(`
            SELECT w.id AS worker_id,
                   p.name AS worker_name,
                   r.name AS role_name,
                   w.salary_monthly,
                   COALESCE(SUM(tc.credits), 0)::INT AS total_credits,
                   COUNT(tc.id)::INT AS tasks_completed,
                   COALESCE(
                       json_agg(
                           json_build_object('task_type', tc.task_type, 'credits', tc.credits, 'earned_at', tc.earned_at)
                       ) FILTER (WHERE tc.id IS NOT NULL), '[]'
                   ) AS credit_log
            FROM workers w
            JOIN profiles p ON p.id = w.profile_id
            LEFT JOIN roles r ON r.id = w.role_id
            LEFT JOIN task_credits tc ON tc.worker_id = w.id AND tc.month = $2
            WHERE w.mess_id = $1 AND w.status = 'active'
            GROUP BY w.id, p.name, r.name, w.salary_monthly
            ORDER BY total_credits DESC, p.name ASC
        `, [messId, monthDate]);

        // Calculate credit-based bonuses (optional: ₹10 per credit as bonus)
        const BONUS_PER_CREDIT = 10;
        const workers = result.rows.map(w => ({
            ...w,
            credit_bonus: w.total_credits * BONUS_PER_CREDIT,
            estimated_payout: (w.salary_monthly || 0) + (w.total_credits * BONUS_PER_CREDIT),
        }));

        res.json({
            month: monthDate,
            bonusPerCredit: BONUS_PER_CREDIT,
            workers,
        });
    } catch (err) {
        console.error('Credits error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
