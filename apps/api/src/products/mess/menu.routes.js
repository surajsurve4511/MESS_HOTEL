import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';
import { requireMessAccess } from '../../lib/authz.js';

const router = express.Router();

const getMenuSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid start date format'),
    }),
};

// Get menu for a specific mess and week
router.get('/', validate(getMenuSchema), async (req, res) => {
    try {
        const { messId, startDate } = req.query;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: week, error: weekError } = await supabaseAdmin
            .from('menu_weeks')
            .select('*')
            .eq('mess_id', messId)
            .eq('week_start_date', startDate)
            .maybeSingle();

        if (weekError) throw weekError;

        if (!week) {
            return res.json({ id: null, status: 'draft', slots: [] });
        }

        const { data: slots, error: slotsError } = await supabaseAdmin
            .from('menu_slots')
            .select('*')
            .eq('menu_week_id', week.id)
            .order('day_of_week')
            .order('meal_type');

        if (slotsError) throw slotsError;

        res.json({ data: { ...week, slots: slots || [] }, error: null });
    } catch (err) {
        logger.error({ err }, 'Fetch menu error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const saveMenuSlotSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid weekStartDate format'),
        dayOfWeek: z.number().int().min(1).max(7),
        mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snacks']),
        dishes: z.array(z.string().uuid('Invalid dish ID format')).refine(
            ids => new Set(ids).size === ids.length, { message: 'Each dish may appear only once in a slot' },
        ).optional(),
        portions: z.number().int().nonnegative().optional(),
        notes: z.string().optional(),
    }),
};

// Create or update a menu slot
router.post('/slots', validate(saveMenuSlotSchema), async (req, res) => {
    try {
        const { messId, weekStartDate, dayOfWeek, mealType, dishes, portions, notes } = req.body;
        const userId = req.user.id;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        if (dishes?.length) {
            const { data: ownedDishes, error } = await supabaseAdmin.from('dishes').select('id')
                .eq('org_id', req.user.org_id).in('id', dishes);
            if (error || !Array.isArray(ownedDishes)) return res.status(503).json({ error: 'Menu dishes could not be verified', data: null });
            const ownedIds = new Set(ownedDishes.map(dish => dish.id));
            if (dishes.some(id => !ownedIds.has(id))) return res.status(400).json({ error: 'Menu contains unavailable dishes', data: null });
        }

        // Find or create the menu_week
        let { data: week, error: lookupError } = await supabaseAdmin
            .from('menu_weeks')
            .select('id, status')
            .eq('mess_id', messId)
            .eq('week_start_date', weekStartDate)
            .maybeSingle();

        if (lookupError) throw lookupError;

        if (!week) {
            const { data: newWeek, error: weekError } = await supabaseAdmin
                .from('menu_weeks')
                .insert({ mess_id: messId, week_start_date: weekStartDate, status: 'draft', created_by: userId })
                .select('id, status')
                .single();
            if (weekError) throw weekError;
            week = newWeek;
        } else if (week.status === 'published') {
            return res.status(400).json({ error: 'Cannot edit a published menu. Please unpublish first.' });
        }

        // Find or create the menu_slot
        const { data: existingSlot, error: slotError } = await supabaseAdmin
            .from('menu_slots')
            .select('id')
            .eq('menu_week_id', week.id)
            .eq('day_of_week', dayOfWeek)
            .eq('meal_type', mealType)
            .maybeSingle();

        if (slotError) throw slotError;

        let finalSlot;
        if (!existingSlot) {
            const { data, error } = await supabaseAdmin
                .from('menu_slots')
                .insert({
                    menu_week_id: week.id, day_of_week: dayOfWeek, meal_type: mealType,
                    dishes: dishes || [], portions: portions ?? 50, notes: notes || '',
                })
                .select()
                .single();
            if (error) throw error;
            finalSlot = data;
        } else {
            const { data, error } = await supabaseAdmin
                .from('menu_slots')
                .update({ dishes: dishes || [], portions: portions ?? 50, notes: notes || '' })
                .eq('id', existingSlot.id)
                .eq('menu_week_id', week.id)
                .select()
                .single();
            if (error) throw error;
            finalSlot = data;
        }

        res.json({ data: finalSlot, error: null });
    } catch (err) {
        logger.error({ err }, 'Save menu slot error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const publishMenuSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid weekStartDate format'),
    }),
};

router.post('/publish', validate(publishMenuSchema), async (req, res) => {
    try {
        const { messId, weekStartDate } = req.body;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('menu_weeks')
            .update({ status: 'published', published_at: new Date().toISOString() })
            .eq('mess_id', messId)
            .eq('week_start_date', weekStartDate)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Menu week not found', data: null });
        res.json({ data, error: null });
    } catch (err) {
        logger.error({ err }, 'Publish menu error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const unpublishMenuSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid weekStartDate format'),
    }),
};

router.post('/unpublish', validate(unpublishMenuSchema), async (req, res) => {
    try {
        const { messId, weekStartDate } = req.body;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin
            .from('menu_weeks')
            .update({ status: 'draft', published_at: null })
            .eq('mess_id', messId)
            .eq('week_start_date', weekStartDate)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Menu week not found', data: null });
        res.json({ data, error: null });
    } catch (err) {
        logger.error({ err }, 'Unpublish menu error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const deleteMenuWeekSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
        weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid weekStartDate format'),
    }),
};

// Menu/task/credit history must not be erased by a multi-request cleanup.
router.delete('/week', validate(deleteMenuWeekSchema), (_req, res) => res.status(409).json({
    error: 'Menu deletion is disabled to preserve linked task and credit history. Edit a draft or retain the published record.',
    code: 'MENU_DELETION_DISABLED',
}));

export default router;
