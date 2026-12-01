import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { parsePagination, buildPaginationMeta } from '../../platform/security/pagination.js';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';
import { requireMessAccess } from '../../lib/authz.js';

const router = express.Router();

const getInventorySchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
    }),
};

// GET /api/inventory?messId — Stock dashboard
router.get('/', validate(getInventorySchema), async (req, res) => {
    try {
        const { messId } = req.query;
        const orgId = req.user.org_id;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        // Get all ingredients for the org
        const { data: ingredients, error: ingredientError } = await supabaseAdmin
            .from('ingredients')
            .select('id, name, unit, category, is_central')
            .eq('org_id', orgId)
            .order('category')
            .order('name');

        if (ingredientError) throw ingredientError;

        // Get mess inventory
        const { data: inventory, error: inventoryError } = await supabaseAdmin
            .from('mess_inventory')
            .select('id, ingredient_id, current_stock, reorder_threshold, last_updated')
            .eq('mess_id', messId);

        if (inventoryError) throw inventoryError;

        const inventoryMap = {};
        for (const inv of (inventory || [])) {
            inventoryMap[inv.ingredient_id] = inv;
        }

        const items = (ingredients || []).map(i => {
            const inv = inventoryMap[i.id];
            const currentStock = parseFloat(inv?.current_stock || 0);
            const reorderThreshold = parseFloat(inv?.reorder_threshold ?? 5);
            return {
                ...i,
                current_stock: currentStock,
                reorder_threshold: reorderThreshold,
                stock_last_updated: inv?.last_updated || null,
                inventory_record_id: inv?.id || null,
                status: currentStock <= 0 ? 'out' : currentStock <= reorderThreshold ? 'low' : 'ok',
            };
        });

        res.json({ data: items, error: null });
    } catch (err) {
        logger.error({ err }, 'Fetch inventory error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const stockInSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        ingredientId: z.string().uuid('Invalid ingredientId format'),
        qty: z.number().nonnegative('Quantity cannot be negative'),
        notes: z.string().optional(),
    }),
};

// POST /api/inventory/stock-in
router.post('/stock-in', validate(stockInSchema), (_req, res) => res.status(410).json({ error: 'Use the restaurant inventory movement endpoint for atomic stock changes.' }));

const stockOutSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        ingredientId: z.string().uuid('Invalid ingredientId format'),
        qty: z.number().positive('Quantity must be positive'),
        type: z.enum(['out', 'waste', 'adjustment']).optional(),
        notes: z.string().optional(),
    }),
};

// POST /api/inventory/stock-out
router.post('/stock-out', validate(stockOutSchema), (_req, res) => res.status(410).json({ error: 'Use the restaurant inventory movement endpoint for atomic stock changes.' }));

const shoppingListSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
        weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid weekStart date format'),
    }),
};

// GET /api/inventory/shopping-list?messId&weekStart
router.get('/shopping-list', validate(shoppingListSchema), async (req, res) => {
    try {
        const { messId, weekStart } = req.query;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data: menuWeek, error: weekError } = await supabaseAdmin
            .from('menu_weeks')
            .select('id, status')
            .eq('mess_id', messId)
            .eq('week_start_date', weekStart)
            .maybeSingle();

        if (weekError) throw weekError;

        if (!menuWeek) return res.json({ weekStatus: null, items: [] });

        const { data: slots, error: slotsError } = await supabaseAdmin
            .from('menu_slots')
            .select('*')
            .eq('menu_week_id', menuWeek.id);

        if (slotsError) throw slotsError;

        // Aggregate dish portions
        const dishPortions = {};
        for (const slot of (slots || [])) {
            const dishes = typeof slot.dishes === 'string' ? JSON.parse(slot.dishes) : (slot.dishes || []);
            const portions = slot.portions ?? 50;
            for (const dish of dishes) {
                const dishId = dish.id || dish;
                dishPortions[dishId] = (dishPortions[dishId] || 0) + portions;
            }
        }

        if (Object.keys(dishPortions).length === 0) {
            return res.json({ weekStatus: menuWeek.status, items: [] });
        }

        const dishIds = Object.keys(dishPortions);

        // Get recipe ingredients
        const { data: recipeRows, error: recipeError } = await supabaseAdmin
            .from('dish_ingredients')
            .select('dish_id, ingredient_id, qty_per_portion, unit, dishes!inner(id), ingredients!inner(name, unit, category)')
            .in('dish_id', dishIds)
            .eq('dishes.org_id', req.user.org_id)
            .eq('ingredients.org_id', req.user.org_id);

        if (recipeError) throw recipeError;

        const ingredientNeeds = {};
        for (const row of (recipeRows || [])) {
            const totalPortions = dishPortions[row.dish_id] || 0;
            const needed = parseFloat(row.qty_per_portion) * totalPortions;
            if (!ingredientNeeds[row.ingredient_id]) {
                ingredientNeeds[row.ingredient_id] = {
                    ingredient_id: row.ingredient_id,
                    name: row.ingredients?.name, unit: row.ingredients?.unit || row.unit,
                    category: row.ingredients?.category, total_needed: 0,
                };
            }
            ingredientNeeds[row.ingredient_id].total_needed += needed;
        }

        // Get current stock
        const ingredientIds = Object.keys(ingredientNeeds);
        let stockMap = {};
        if (ingredientIds.length > 0) {
            const { data: stockRows, error: stockError } = await supabaseAdmin
                .from('mess_inventory')
                .select('ingredient_id, current_stock')
                .eq('mess_id', messId)
                .in('ingredient_id', ingredientIds);
            if (stockError) throw stockError;
            for (const s of (stockRows || [])) {
                stockMap[s.ingredient_id] = parseFloat(s.current_stock);
            }
        }

        const items = Object.values(ingredientNeeds).map(item => {
            const inStock = stockMap[item.ingredient_id] || 0;
            const toBuy = Math.max(0, item.total_needed - inStock);
            return {
                ...item,
                total_needed: Math.round(item.total_needed * 100) / 100,
                in_stock: inStock,
                to_buy: Math.round(toBuy * 100) / 100,
            };
        }).filter(item => item.to_buy > 0 || item.total_needed > 0);

        items.sort((a, b) => (b.to_buy > 0 ? 1 : 0) - (a.to_buy > 0 ? 1 : 0) || a.name.localeCompare(b.name));

        res.json({ data: { weekStatus: menuWeek.status, items }, error: null });
    } catch (err) {
        logger.error({ err }, 'Shopping list error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const getTransactionsSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
        page: z.string().optional(),
        pageSize: z.string().optional(),
    }),
};

// GET /api/inventory/transactions?messId
router.get('/transactions', validate(getTransactionsSchema), async (req, res) => {
    try {
        const { messId } = req.query;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { limit, offset, page, pageSize } = parsePagination(req.query, { pageSize: 50 });

        const { data: txns, count, error } = await supabaseAdmin
            .from('inventory_txns')
            .select('*, ingredients(name, unit), profiles!done_by(name)', { count: 'exact' })
            .eq('location_id', messId)
            .eq('source', 'mess')
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        const result = (txns || []).map(t => ({
            ...t,
            ingredient_name: t.ingredients?.name, ingredient_unit: t.ingredients?.unit,
            done_by_name: t.profiles?.name,
            ingredients: undefined, profiles: undefined,
        }));

        res.json({
            data: result,
            pagination: buildPaginationMeta(count || 0, page, pageSize),
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Fetch txns error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

export default router;
