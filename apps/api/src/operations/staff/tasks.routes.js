/** Task operations with current persisted location authority. Codex, 2026-10-08. */
import express from 'express';
import { canonicalMenuSlots, buildMenuTasks } from './menuTasks.js';
import supabaseAdmin from '../../platform/data/supabase.js';

import { requireMessAccess, getScopedMessIds } from '../../lib/authz.js';
import { logger } from '../../platform/observability/logger.js';
import { requireTaskAssignee } from './staffScope.js';

const router = express.Router();

// GET /api/tasks/board — Get tasks grouped by status for kanban board
router.get('/board', async (req, res) => {
    try {
        const { messId } = req.query;
        const messIds = await getScopedMessIds(req, res, messId);
        if (!messIds) return;
        if (!messIds.length) return res.json({ open: [], assigned: [], in_progress: [], done: [] });
        const query = supabaseAdmin.from('tasks')
            .select('*, profiles!assigned_to(name)')
            .in('mess_id', messIds)
            .order('created_at', { ascending: false });

        const { data: tasks, error } = await query;
        if (error) throw error;

        const enriched = (tasks || []).map(t => ({
            ...t,
            assigned_to_name: t.profiles?.name || null,
            profiles: undefined,
        }));

        const board = {
            open: enriched.filter(t => t.status === 'open'),
            assigned: enriched.filter(t => t.status === 'assigned'),
            in_progress: enriched.filter(t => t.status === 'in_progress'),
            done: enriched.filter(t => t.status === 'done'),
        };

        res.json(board);
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Task board unavailable');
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

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        if (!await requireTaskAssignee(req, res, messId, assignedTo)) return;

        const { data, error } = await supabaseAdmin
            .from('tasks')
            .insert({
                mess_id: messId, type: type || 'manual', title,
                description: description || '',
                assigned_to: assignedTo || null,
                priority: priority || 'normal',
                status: assignedTo ? 'assigned' : 'open',
                due_at: dueAt || null,
                created_by: userId,
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Create task unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/tasks/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;

        // Verify task belongs to user's org
        const { data: task } = await supabaseAdmin
            .from('tasks')
            .select('id, mess_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!task || task.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, task.mess_id)) return;

        await supabaseAdmin.from('task_credits').delete().eq('task_id', id);
        await supabaseAdmin.from('tasks').delete().eq('id', id);

        res.json({ message: 'Task deleted', id });
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Delete task unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

// Credit points per task type
const TASK_CREDITS = { meal_prep: 5, meal_serve: 3, cleanup: 2, manual: 2 };

// PUT /api/tasks/:id/status
router.put('/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const orgId = req.user.org_id;

        const { data: task } = await supabaseAdmin
            .from('tasks')
            .select('id, mess_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!task || task.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, task.mess_id)) return;

        const validStatuses = ['open', 'assigned', 'in_progress', 'done', 'overdue'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: `Invalid status. Valid: ${validStatuses.join(', ')}` });
        }

        const updateData = { status };
        if (status === 'done') updateData.completed_at = new Date().toISOString();
        else updateData.completed_at = null;

        const { data: updated, error } = await supabaseAdmin
            .from('tasks')
            .update(updateData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        // Auto-credit on task completion
        if (status === 'done' && updated.assigned_to) {
            const credits = TASK_CREDITS[updated.type] || TASK_CREDITS.manual;

            const { data: worker } = await supabaseAdmin
                .from('workers')
                .select('id')
                .eq('profile_id', updated.assigned_to)
                .eq('mess_id', updated.mess_id)
                .limit(1)
                .single();

            if (worker) {
                const monthStart = new Date();
                monthStart.setDate(1);
                monthStart.setHours(0, 0, 0, 0);

                await supabaseAdmin.from('task_credits').insert({
                    worker_id: worker.id, task_id: updated.id,
                    credits, task_type: updated.type || 'manual',
                    month: monthStart.toISOString().split('T')[0],
                });
            }
        }

        res.json(updated);
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Update task status unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/tasks/:id/assign
router.put('/:id/assign', async (req, res) => {
    try {
        const { id } = req.params;
        const { assignedTo } = req.body;
        const orgId = req.user.org_id;

        const { data: task } = await supabaseAdmin
            .from('tasks')
            .select('id, mess_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!task || task.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, task.mess_id)) return;

        if (!await requireTaskAssignee(req, res, task.mess_id, assignedTo)) return;

        const { data, error } = await supabaseAdmin
            .from('tasks')
            .update({ assigned_to: assignedTo ?? null, status: assignedTo ? 'assigned' : 'open' })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        res.json(data);
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Assign task unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/tasks/:id — Edit task details
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, priority, dueAt } = req.body;
        const orgId = req.user.org_id;

        const { data: task } = await supabaseAdmin
            .from('tasks')
            .select('id, mess_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!task || task.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, task.mess_id)) return;

        const updateData = {};
        if (title !== undefined) updateData.title = title;
        if (description !== undefined) updateData.description = description;
        if (priority !== undefined) updateData.priority = priority;
        updateData.due_at = dueAt || null;

        const { data, error } = await supabaseAdmin
            .from('tasks')
            .update(updateData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        res.json(data);
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Edit task unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/tasks/generate-from-menu
router.post('/generate-from-menu', async (req, res) => {
    try {
        const { messId, menuWeekId } = req.body;
        const userId = req.user.id;

        if (!messId || !menuWeekId) return res.status(400).json({ error: 'messId and menuWeekId required' });

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: menuWeek, error: weekError } = await supabaseAdmin.from('menu_weeks')
            .select('week_start_date,status').eq('id', menuWeekId).eq('mess_id', messId).maybeSingle();
        if (weekError) throw weekError;
        if (!menuWeek) return res.status(403).json({ error: 'Menu is unavailable at this location.', code: 'LOCATION_ACCESS_DENIED' });

        const { data: slots, error: slotsError } = await supabaseAdmin
            .from('menu_slots').select('*').eq('menu_week_id', menuWeekId)
            .order('day_of_week').order('meal_type');
        if (slotsError) throw slotsError;
        if (!slots || slots.length === 0) return res.json({ generated: 0, message: 'No menu slots found' });

        if (menuWeek.status !== 'published') return res.status(409).json({ error: 'Publish the menu before generating tasks' });
        const normalized = canonicalMenuSlots(slots);
        const dishIds = [...new Set(normalized.flatMap(slot => slot.dishes))];
        const { data: dishes, error: dishError } = dishIds.length
            ? await supabaseAdmin.from('dishes').select('id,name').eq('org_id', req.user.org_id).in('id', dishIds)
            : { data: [], error: null };
        if (dishError) throw dishError;
        const tasksToInsert = buildMenuTasks({ org: req.user.org_id, actor: userId, messId,
            startDate: menuWeek.week_start_date, timezone: mess.timezone ?? 'Asia/Kolkata', slots: normalized, dishes: dishes ?? [] });
        // Preserve pre-existing generated tasks, including legacy random-ID records.
        const slotIds = normalized.map(slot => slot.id);
        const { data: existing, error: existingError } = await supabaseAdmin.from('tasks').select('linked_menu_slot_id,type')
            .eq('mess_id', messId).in('linked_menu_slot_id', slotIds).in('type', ['meal_prep','meal_serve']);
        if (existingError) throw existingError;
        const existingKeys = new Set((existing ?? []).map(task => `${task.linked_menu_slot_id}:${task.type}`));
        const fresh = tasksToInsert.filter(task => !existingKeys.has(`${task.linked_menu_slot_id}:${task.type}`));
        const { data: inserted, error: insertError } = fresh.length
            ? await supabaseAdmin.from('tasks').upsert(fresh, { onConflict: 'id', ignoreDuplicates: true }).select('id')
            : { data: [], error: null };
        if (insertError) throw insertError;
        res.json({ generated: (inserted ?? []).length, message: 'Published menu tasks reconciled. Existing tasks were retained.' });
    } catch (err) {
        logger.error({ event: 'STAFF_TASK_UNAVAILABLE' }, 'Generate tasks unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
