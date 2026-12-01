import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/tasks — List tasks for the authenticated user's org (filterable by mess, status, assignee)
router.get('/', async (req, res) => {
    try {
        const { messId, status, assignedTo } = req.query;
        const userId = req.user.id;

        let query = `
            SELECT t.*, 
                   p.name AS assigned_to_name
            FROM tasks t
            LEFT JOIN profiles p ON p.id = t.assigned_to
            WHERE t.created_by = $1 OR t.assigned_to = $1
        `;
        const params = [userId];
        let paramIdx = 2;

        if (messId) {
            query += ` AND t.mess_id = $${paramIdx++}`;
            params.push(messId);
        }
        if (status) {
            query += ` AND t.status = $${paramIdx++}`;
            params.push(status);
        }
        if (assignedTo) {
            query += ` AND t.assigned_to = $${paramIdx++}`;
            params.push(assignedTo);
        }

        query += ` ORDER BY 
            CASE t.priority 
                WHEN 'critical' THEN 1 
                WHEN 'high' THEN 2 
                WHEN 'normal' THEN 3 
                WHEN 'low' THEN 4 
            END,
            t.due_at ASC NULLS LAST,
            t.created_at DESC
        `;

        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (err) {
        console.error('List tasks error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/tasks/board — Get tasks grouped by status for kanban board
router.get('/board', async (req, res) => {
    try {
        const { messId } = req.query;
        const userId = req.user.id;

        let query = `
            SELECT t.*, 
                   p.name AS assigned_to_name
            FROM tasks t
            LEFT JOIN profiles p ON p.id = t.assigned_to
            WHERE (t.created_by = $1 OR t.assigned_to = $1 OR t.mess_id IN (
                SELECT m.id FROM messes m 
                JOIN profiles pr ON pr.org_id = m.org_id 
                WHERE pr.id = $1
            ))
        `;
        const params = [userId];
        let paramIdx = 2;

        if (messId) {
            query += ` AND t.mess_id = $${paramIdx++}`;
            params.push(messId);
        }

        query += ` ORDER BY t.created_at DESC`;

        const result = await pool.query(query, params);

        // Group by status for Kanban
        const board = {
            open: result.rows.filter(t => t.status === 'open'),
            assigned: result.rows.filter(t => t.status === 'assigned'),
            in_progress: result.rows.filter(t => t.status === 'in_progress'),
            done: result.rows.filter(t => t.status === 'done'),
        };

        res.json(board);
    } catch (err) {
        console.error('Task board error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/tasks — Create a manual task
router.post('/', async (req, res) => {
    try {
        const { messId, type, title, description, assignedTo, priority, dueAt } = req.body;
        const userId = req.user.id;

        if (!messId || !title) {
            return res.status(400).json({ error: 'messId and title are required' });
        }

        const result = await pool.query(`
            INSERT INTO tasks (mess_id, type, title, description, assigned_to, priority, status, due_at, created_by)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            RETURNING *
        `, [
            messId,
            type || 'manual',
            title,
            description || '',
            assignedTo || null,
            priority || 'normal',
            assignedTo ? 'assigned' : 'open',
            dueAt || null,
            userId,
        ]);

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Create task error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/tasks/:id — Delete a task
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;

        // Delete related credits first
        await pool.query('DELETE FROM task_credits WHERE task_id = $1', [id]);

        const result = await pool.query('DELETE FROM tasks WHERE id = $1 RETURNING id', [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Task not found' });
        }

        res.json({ message: 'Task deleted', id });
    } catch (err) {
        console.error('Delete task error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Credit points per task type
const TASK_CREDITS = {
    meal_prep: 5,
    meal_serve: 3,
    cleanup: 2,
    manual: 2,
};

// PUT /api/tasks/:id/status — Update task status (for worker "Start" / "Done" flow)
router.put('/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const validStatuses = ['open', 'assigned', 'in_progress', 'done', 'overdue'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: `Invalid status. Valid: ${validStatuses.join(', ')}` });
        }

        const completedAt = status === 'done' ? 'NOW()' : 'NULL';

        const result = await pool.query(`
            UPDATE tasks 
            SET status = $1, completed_at = ${completedAt}
            WHERE id = $2
            RETURNING *
        `, [status, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Task not found' });
        }

        const task = result.rows[0];

        // === AUTO-CREDIT on task completion ===
        if (status === 'done' && task.assigned_to) {
            const credits = TASK_CREDITS[task.type] || TASK_CREDITS.manual;

            // Find the worker record for this profile
            const workerResult = await pool.query(
                'SELECT id FROM workers WHERE profile_id = $1 AND mess_id = $2 LIMIT 1',
                [task.assigned_to, task.mess_id]
            );

            if (workerResult.rows.length > 0) {
                await pool.query(`
                    INSERT INTO task_credits (worker_id, task_id, credits, task_type, month)
                    VALUES ($1, $2, $3, $4, date_trunc('month', CURRENT_DATE))
                `, [workerResult.rows[0].id, task.id, credits, task.type || 'manual']);
            }
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update task status error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/tasks/:id/assign — Assign task to a worker
router.put('/:id/assign', async (req, res) => {
    try {
        const { id } = req.params;
        const { assignedTo } = req.body;

        const result = await pool.query(`
            UPDATE tasks 
            SET assigned_to = $1, status = 'assigned'
            WHERE id = $2
            RETURNING *
        `, [assignedTo, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Task not found' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Assign task error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/tasks/:id — Edit a task's details (MUST be after specific sub-routes)
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, priority, dueAt } = req.body;

        const result = await pool.query(`
            UPDATE tasks 
            SET title = COALESCE($1, title),
                description = COALESCE($2, description),
                priority = COALESCE($3, priority),
                due_at = $4
            WHERE id = $5
            RETURNING *
        `, [title, description, priority, dueAt || null, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Task not found' });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error('Edit task error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/tasks/generate-from-menu — Auto-generate tasks from a published menu week
router.post('/generate-from-menu', async (req, res) => {
    try {
        const { messId, menuWeekId } = req.body;
        const userId = req.user.id;

        if (!messId || !menuWeekId) {
            return res.status(400).json({ error: 'messId and menuWeekId required' });
        }

        // Fetch weekly menu slots
        const slotsResult = await pool.query(
            'SELECT * FROM menu_slots WHERE menu_week_id = $1 ORDER BY day_of_week, meal_type',
            [menuWeekId]
        );

        if (slotsResult.rows.length === 0) {
            return res.json({ generated: 0, message: 'No menu slots found' });
        }

        // Fetch the menu week to get start date
        const weekResult = await pool.query('SELECT * FROM menu_weeks WHERE id = $1', [menuWeekId]);
        const weekStartDate = weekResult.rows[0]?.week_start_date;

        const mealLabels = { breakfast: 'Breakfast', lunch: 'Lunch', snacks: 'Snacks', dinner: 'Dinner' };
        const mealTimes = { breakfast: '07:30', lunch: '12:00', snacks: '16:30', dinner: '19:30' };
        const dayNames = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

        const tasks = [];

        for (const slot of slotsResult.rows) {
            const dishes = slot.dishes || [];
            if (dishes.length === 0) continue;

            const dayName = dayNames[slot.day_of_week] || `Day ${slot.day_of_week}`;
            const mealLabel = mealLabels[slot.meal_type] || slot.meal_type;
            const dishNames = dishes.map(d => d.name).join(', ');

            // Calculate due date/time
            const dueDate = new Date(weekStartDate);
            dueDate.setDate(dueDate.getDate() + (slot.day_of_week - 1));
            const [h, m] = (mealTimes[slot.meal_type] || '12:00').split(':');
            dueDate.setHours(parseInt(h), parseInt(m), 0, 0);

            // 1. Prep Task
            tasks.push({
                mess_id: messId,
                type: 'meal_prep',
                title: `Prepare ${mealLabel} — ${dayName}`,
                description: `Cook: ${dishNames}\nPortions: ${slot.portions}\nMeal: ${mealLabel}, ${dayName}`,
                priority: 'high',
                due_at: dueDate.toISOString(),
                linked_menu_slot_id: slot.id,
                created_by: userId,
            });

            // 2. Serve Task
            tasks.push({
                mess_id: messId,
                type: 'meal_serve',
                title: `Serve ${mealLabel} — ${dayName}`,
                description: `Serve ${slot.portions} portions of ${dishNames}`,
                priority: 'normal',
                due_at: dueDate.toISOString(),
                linked_menu_slot_id: slot.id,
                created_by: userId,
            });
        }

        // Bulk insert tasks
        let generated = 0;
        for (const task of tasks) {
            await pool.query(`
                INSERT INTO tasks (mess_id, type, title, description, priority, status, due_at, linked_menu_slot_id, created_by)
                VALUES ($1, $2, $3, $4, $5, 'open', $6, $7, $8)
            `, [task.mess_id, task.type, task.title, task.description, task.priority, task.due_at, task.linked_menu_slot_id, task.created_by]);
            generated++;
        }

        res.json({ generated, message: `Created ${generated} tasks from the published menu` });
    } catch (err) {
        console.error('Generate tasks error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
