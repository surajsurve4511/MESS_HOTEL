/** Worker operations with current persisted location authority. Codex, 2026-10-08. */
import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';
import { requireMessAccess, getScopedMessIds } from '../../lib/authz.js';

const router = express.Router();

// GET /api/workers
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        const todayStr = new Date().toISOString().split('T')[0];

        // Get org messes
        const messIds = await getScopedMessIds(req, res, messId);
        if (!messIds) return;
        if (messIds.length === 0) return res.json([]);

        const { data: workers, error } = await supabaseAdmin
            .from('workers')
            .select('*, profiles!profile_id(name, phone, email), roles(name)')
            .in('mess_id', messIds)
            .eq('status', 'active')
            .order('shift_start', { nullsFirst: false });

        if (error) throw error;

        // Get today's attendance for these workers
        const workerIds = (workers || []).map(w => w.id);
        let attendanceMap = {};
        if (workerIds.length > 0) {
            const { data: attendance } = await supabaseAdmin
                .from('worker_attendance')
                .select('worker_id, check_in, check_out, status')
                .in('worker_id', workerIds)
                .eq('date', todayStr);
            for (const a of (attendance || [])) {
                attendanceMap[a.worker_id] = a;
            }
        }

        const result = (workers || []).map(w => ({
            ...w,
            worker_name: w.profiles?.name,
            worker_phone: w.profiles?.phone,
            worker_email: w.profiles?.email,
            role_name: w.roles?.name,
            today_check_in: attendanceMap[w.id]?.check_in || null,
            today_check_out: attendanceMap[w.id]?.check_out || null,
            today_status: attendanceMap[w.id]?.status || null,
            profiles: undefined, roles: undefined,
        }));

        res.json(result);
    } catch (err) {
        logger.error({ err }, 'List workers error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const createWorkerSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        name: z.string().min(1, 'Name is required'),
        phone: z.string().optional().nullable(),
        workerType: z.string().optional().nullable(),
        shiftStart: z.string().regex(/^([0-1]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, 'Invalid shift start format (HH:MM)').optional().nullable(),
        shiftEnd: z.string().regex(/^([0-1]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, 'Invalid shift end format (HH:MM)').optional().nullable(),
        salaryMonthly: z.number().nonnegative().optional(),
    }),
};

// POST /api/workers — Add worker
router.post('/', validate(createWorkerSchema), async (req, res) => {
    try {
        const { messId, name, phone, workerType, shiftStart, shiftEnd, salaryMonthly } = req.body;
        if (!messId || !name) return res.status(400).json({ error: 'messId and name required' });

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;
        const orgId = mess.org_id;

        // Create profile
        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .insert({ org_id: orgId, name, phone: phone || null, email: null })
            .select('id')
            .single();
        if (profileError) throw profileError;

        // Find or create role
        let roleId = null;
        if (workerType) {
            const { data: existingRole } = await supabaseAdmin
                .from('roles')
                .select('id')
                .eq('org_id', orgId)
                .eq('name', workerType)
                .single();

            if (existingRole) {
                roleId = existingRole.id;
            } else {
                const { data: newRole } = await supabaseAdmin
                    .from('roles')
                    .insert({ org_id: orgId, name: workerType, permissions: {}, is_system: false })
                    .select('id')
                    .single();
                roleId = newRole?.id || null;
            }
        }

        const { data: worker, error: workerError } = await supabaseAdmin
            .from('workers')
            .insert({
                mess_id: messId, profile_id: profile.id, role_id: roleId,
                shift_start: shiftStart || null, shift_end: shiftEnd || null,
                salary_monthly: salaryMonthly || 0,
            })
            .select()
            .single();
        if (workerError) throw workerError;

        res.status(201).json({ data: { ...worker, worker_name: name, worker_phone: phone, role_name: workerType }, error: null });
    } catch (err) {
        logger.error({ err }, 'Create worker error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const updateWorkerSchema = {
    params: z.object({
        id: z.string().uuid('Invalid worker ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required').optional(),
        phone: z.string().optional().nullable(),
        shiftStart: z.string().regex(/^([0-1]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, 'Invalid shift start format (HH:MM)').optional().nullable(),
        shiftEnd: z.string().regex(/^([0-1]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, 'Invalid shift end format (HH:MM)').optional().nullable(),
        salaryMonthly: z.number().nonnegative().optional(),
    }),
};

// PUT /api/workers/:id
router.put('/:id', validate(updateWorkerSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;
        const { name, phone, shiftStart, shiftEnd, salaryMonthly } = req.body;

        const { data: worker } = await supabaseAdmin
            .from('workers')
            .select('id, mess_id, profile_id, messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!worker || worker.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, worker.mess_id)) return;

        const updateData = {};
        if (shiftStart !== undefined) updateData.shift_start = shiftStart;
        if (shiftEnd !== undefined) updateData.shift_end = shiftEnd;
        if (salaryMonthly !== undefined) updateData.salary_monthly = salaryMonthly;

        const { data: updated, error } = await supabaseAdmin
            .from('workers')
            .update(updateData)
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;

        // Update profile
        if (name || phone) {
            const profileUpdate = {};
            if (name) profileUpdate.name = name;
            if (phone) profileUpdate.phone = phone;
            await supabaseAdmin.from('profiles').update(profileUpdate).eq('id', worker.profile_id);
        }

        res.json({ data: updated, error: null });
    } catch (err) {
        logger.error({ err }, 'Edit worker error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const punchSchema = {
    params: z.object({
        id: z.string().uuid('Invalid worker ID format'),
    }),
};

// POST /api/workers/:id/punch-in
router.post('/:id/punch-in', validate(punchSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const orgId = req.user.org_id;
        const todayStr = new Date().toISOString().split('T')[0];
        const now = new Date().toISOString();

        const { data: worker } = await supabaseAdmin
            .from('workers')
            .select('*, profiles!profile_id(name), messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!worker) return res.status(404).json({ error: 'Worker not found' });
        if (worker.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, worker.mess_id)) return;

        const workerName = worker.profiles?.name || 'Worker';

        // Upsert attendance
        const { data: existing } = await supabaseAdmin
            .from('worker_attendance')
            .select('id')
            .eq('worker_id', id)
            .eq('date', todayStr)
            .single();

        if (existing) {
            await supabaseAdmin.from('worker_attendance')
                .update({ check_in: now, check_out: null, status: 'present', marked_by: userId })
                .eq('id', existing.id);
        } else {
            await supabaseAdmin.from('worker_attendance')
                .insert({ worker_id: id, mess_id: worker.mess_id, date: todayStr, status: 'present', check_in: now, marked_by: userId });
        }

        // Auto-assign unassigned today's tasks
        const dayOfWeek = new Date().getDay() === 0 ? 7 : new Date().getDay();
        const monday = new Date();
        monday.setDate(monday.getDate() - (monday.getDay() === 0 ? 6 : monday.getDay() - 1));
        const weekStartDate = monday.toISOString().split('T')[0];

        let assignedTasks = 0;

        const { data: menuWeek } = await supabaseAdmin
            .from('menu_weeks')
            .select('id')
            .eq('mess_id', worker.mess_id)
            .eq('week_start_date', weekStartDate)
            .single();

        if (menuWeek) {
            const { data: menuSlots } = await supabaseAdmin
                .from('menu_slots')
                .select('id')
                .eq('menu_week_id', menuWeek.id)
                .eq('day_of_week', dayOfWeek);
            const slotIds = (menuSlots || []).map(s => s.id);

            if (slotIds.length > 0) {
                const { data: unassigned } = await supabaseAdmin
                    .from('tasks')
                    .select('id')
                    .eq('mess_id', worker.mess_id)
                    .in('status', ['open', 'assigned'])
                    .is('assigned_to', null)
                    .in('linked_menu_slot_id', slotIds)
                    .order('due_at');

                for (const task of (unassigned || [])) {
                    await supabaseAdmin.from('tasks')
                        .update({ assigned_to: worker.profile_id, status: 'in_progress' })
                        .eq('id', task.id);
                    assignedTasks++;
                }
            }
        }

        res.json({ data: { message: `${workerName} punched in`, assignedTasks, punchInTime: now }, error: null });
    } catch (err) {
        logger.error({ err }, 'Punch in error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// POST /api/workers/:id/punch-out
router.post('/:id/punch-out', validate(punchSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const orgId = req.user.org_id;
        const todayStr = new Date().toISOString().split('T')[0];
        const now = new Date().toISOString();

        const { data: worker } = await supabaseAdmin
            .from('workers')
            .select('*, profiles!profile_id(name), messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!worker) return res.status(404).json({ error: 'Worker not found' });
        if (worker.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, worker.mess_id)) return;

        const { data: att, error: attError } = await supabaseAdmin
            .from('worker_attendance')
            .update({ check_out: now, marked_by: userId })
            .eq('worker_id', id)
            .eq('date', todayStr)
            .is('check_out', null)
            .select()
            .single();

        if (attError || !att) return res.status(400).json({ error: 'No active punch-in found for today' });

        // Unassign in-progress tasks
        const { data: unfinished } = await supabaseAdmin
            .from('tasks')
            .update({ assigned_to: null, status: 'open' })
            .eq('assigned_to', worker.profile_id)
            .eq('status', 'in_progress')
            .eq('mess_id', worker.mess_id)
            .gte('due_at', todayStr)
            .lt('due_at', new Date(Date.now() + 86400000).toISOString().split('T')[0])
            .select('id');

        res.json({
            data: {
                message: `${worker.profiles?.name || 'Worker'} punched out`,
                punchOutTime: now,
                tasksReassigned: (unfinished || []).length,
            },
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Punch out error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// GET /api/workers/my-tasks
router.get('/my-tasks', async (req, res) => {
    try {
        const userId = req.user.id;
        const messIds = await getScopedMessIds(req, res);
        if (!messIds) return;
        if (!messIds.length) return res.json({ data: [], error: null });
        const { data, error } = await supabaseAdmin
            .from('tasks')
            .select('*, profiles!assigned_to(name)')
            .eq('assigned_to', userId)
            .in('mess_id', messIds)
            .order('due_at', { nullsFirst: false });

        if (error) throw error;
        const result = (data || []).map(t => ({
            ...t, assigned_to_name: t.profiles?.name || null, profiles: undefined,
        }));
        res.json({ data: result, error: null });
    } catch (err) {
        logger.error({ err }, 'My tasks error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// GET /api/workers/attendance-today
router.get('/attendance-today', async (req, res) => {
    try {
        const { messId } = req.query;
        const todayStr = new Date().toISOString().split('T')[0];

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: workers } = await supabaseAdmin
            .from('workers')
            .select('id, profiles!profile_id(name), roles(name)')
            .eq('mess_id', messId)
            .eq('status', 'active');

        const workerIds = (workers || []).map(w => w.id);
        let attendanceMap = {};
        if (workerIds.length > 0) {
            const { data: att } = await supabaseAdmin
                .from('worker_attendance')
                .select('worker_id, check_in, check_out, status')
                .in('worker_id', workerIds)
                .eq('date', todayStr);
            for (const a of (att || [])) attendanceMap[a.worker_id] = a;
        }

        const rows = (workers || []).map(w => {
            const a = attendanceMap[w.id];
            return {
                worker_id: w.id, worker_name: w.profiles?.name, role_name: w.roles?.name,
                check_in: a?.check_in || null, check_out: a?.check_out || null,
                status: a?.status || null,
                is_clocked_in: !!(a?.check_in && !a?.check_out),
            };
        });

        res.json({
            data: {
                total: rows.length,
                clockedIn: rows.filter(r => r.is_clocked_in).length,
                absent: rows.filter(r => !r.check_in).length,
                workers: rows,
            },
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Attendance today error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// GET /api/workers/credits
router.get('/credits', async (req, res) => {
    try {
        const { messId, month } = req.query;
        const monthDate = month || new Date().toISOString().slice(0, 7) + '-01';

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: workers } = await supabaseAdmin
            .from('workers')
            .select('id, salary_monthly, profiles!profile_id(name), roles(name)')
            .eq('mess_id', messId)
            .eq('status', 'active');

        const workerIds = (workers || []).map(w => w.id);
        let creditsMap = {};
        if (workerIds.length > 0) {
            const { data: credits } = await supabaseAdmin
                .from('task_credits')
                .select('worker_id, credits, task_type, earned_at')
                .in('worker_id', workerIds)
                .eq('month', monthDate);
            for (const c of (credits || [])) {
                if (!creditsMap[c.worker_id]) creditsMap[c.worker_id] = [];
                creditsMap[c.worker_id].push(c);
            }
        }

        const BONUS_PER_CREDIT = 10;
        const result = (workers || []).map(w => {
            const creditLog = creditsMap[w.id] || [];
            const totalCredits = creditLog.reduce((s, c) => s + c.credits, 0);
            return {
                worker_id: w.id, worker_name: w.profiles?.name, role_name: w.roles?.name,
                salary_monthly: w.salary_monthly, total_credits: totalCredits,
                tasks_completed: creditLog.length, credit_log: creditLog,
                credit_bonus: totalCredits * BONUS_PER_CREDIT,
                estimated_payout: (w.salary_monthly || 0) + totalCredits * BONUS_PER_CREDIT,
            };
        });

        res.json({ data: { month: monthDate, bonusPerCredit: BONUS_PER_CREDIT, workers: result }, error: null });
    } catch (err) {
        logger.error({ err }, 'Credits error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const deleteWorkerSchema = {
    params: z.object({
        id: z.string().uuid('Invalid worker ID format'),
    }),
};

// DELETE /api/workers/:id
router.delete('/:id', validate(deleteWorkerSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;

        const { data: worker } = await supabaseAdmin
            .from('workers')
            .select('id, mess_id, profile_id, profiles!profile_id(name), messes!inner(org_id)')
            .eq('id', id)
            .single();

        if (!worker || worker.messes?.org_id !== orgId) return res.status(403).json({ error: 'Access denied' });
        if (!await requireMessAccess(req, res, worker.mess_id)) return;
        const workerName = worker.profiles?.name || 'Worker';

        await supabaseAdmin.from('task_credits').delete().eq('worker_id', id);
        await supabaseAdmin.from('worker_attendance').delete().eq('worker_id', id);
        await supabaseAdmin.from('worker_salary_records').delete().eq('worker_id', id);
        await supabaseAdmin.from('tasks').update({ assigned_to: null, status: 'open' })
            .eq('assigned_to', worker.profile_id).eq('mess_id', worker.mess_id);
        await supabaseAdmin.from('workers').delete().eq('id', id);

        // Cleanup orphan profile
        const { data: subUsage } = await supabaseAdmin
            .from('subscribers')
            .select('id')
            .eq('profile_id', worker.profile_id)
            .limit(1);

        if (!subUsage || subUsage.length === 0) {
            const { data: prof } = await supabaseAdmin
                .from('profiles')
                .select('id, password_hash')
                .eq('id', worker.profile_id)
                .single();
            if (prof && !prof.password_hash) {
                await supabaseAdmin.from('profiles').delete().eq('id', worker.profile_id);
            }
        }

        res.json({ data: { message: `Worker "${workerName}" removed` }, error: null });
    } catch (err) {
        logger.error({ err }, 'Delete worker error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

export default router;
