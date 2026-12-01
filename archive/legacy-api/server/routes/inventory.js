import express from 'express';
import pool from '../db.js';

const router = express.Router();

// ============================================================
// GET /api/inventory?messId=...  — Stock dashboard
// Returns all ingredients with their mess-level stock info
// ============================================================
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        const orgId = req.user.org_id;

        if (!messId) {
            return res.status(400).json({ error: 'messId is required' });
        }

        const result = await pool.query(`
            SELECT 
                i.id, i.name, i.unit, i.category, i.is_central,
                COALESCE(mi.current_stock, 0) AS current_stock,
                COALESCE(mi.reorder_threshold, 5) AS reorder_threshold,
                mi.last_updated AS stock_last_updated,
                mi.id AS inventory_record_id
            FROM ingredients i
            LEFT JOIN mess_inventory mi ON i.id = mi.ingredient_id AND mi.mess_id = $1
            WHERE i.org_id = $2
            ORDER BY i.category, i.name
        `, [messId, orgId]);

        // Add status badges
        const items = result.rows.map(row => ({
            ...row,
            current_stock: parseFloat(row.current_stock),
            reorder_threshold: parseFloat(row.reorder_threshold),
            status: parseFloat(row.current_stock) <= 0
                ? 'out'
                : parseFloat(row.current_stock) <= parseFloat(row.reorder_threshold)
                    ? 'low'
                    : 'ok',
        }));

        res.json(items);
    } catch (err) {
        console.error('Fetch inventory error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// ============================================================
// POST /api/inventory/stock-in  — Record incoming stock
// ============================================================
router.post('/stock-in', async (req, res) => {
    try {
        const { messId, ingredientId, qty, notes } = req.body;
        const userId = req.user.id;

        if (!messId || !ingredientId || !qty || qty <= 0) {
            return res.status(400).json({ error: 'messId, ingredientId, and positive qty required' });
        }

        await pool.query('BEGIN');

        // Upsert mess_inventory
        const existing = await pool.query(
            'SELECT id, current_stock FROM mess_inventory WHERE mess_id = $1 AND ingredient_id = $2',
            [messId, ingredientId]
        );

        if (existing.rows.length === 0) {
            await pool.query(`
                INSERT INTO mess_inventory (mess_id, ingredient_id, current_stock, last_updated)
                VALUES ($1, $2, $3, NOW())
            `, [messId, ingredientId, qty]);
        } else {
            await pool.query(`
                UPDATE mess_inventory SET current_stock = current_stock + $1, last_updated = NOW()
                WHERE mess_id = $2 AND ingredient_id = $3
            `, [qty, messId, ingredientId]);
        }

        // Record transaction
        await pool.query(`
            INSERT INTO inventory_txns (source, location_id, ingredient_id, type, qty, done_by, created_at)
            VALUES ('mess', $1, $2, 'in', $3, $4, NOW())
        `, [messId, ingredientId, qty, userId]);

        await pool.query('COMMIT');
        res.json({ message: 'Stock added successfully' });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Stock-in error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// ============================================================
// POST /api/inventory/stock-out  — Manual deduction / waste
// ============================================================
router.post('/stock-out', async (req, res) => {
    try {
        const { messId, ingredientId, qty, type, notes } = req.body;
        const userId = req.user.id;
        const txnType = type || 'out'; // out / waste / adjustment

        if (!messId || !ingredientId || !qty || qty <= 0) {
            return res.status(400).json({ error: 'messId, ingredientId, and positive qty required' });
        }

        await pool.query('BEGIN');

        // Deduct from mess_inventory
        const existing = await pool.query(
            'SELECT id, current_stock FROM mess_inventory WHERE mess_id = $1 AND ingredient_id = $2',
            [messId, ingredientId]
        );

        if (existing.rows.length === 0) {
            await pool.query('ROLLBACK');
            return res.status(400).json({ error: 'No stock record for this ingredient in this mess' });
        }

        await pool.query(`
            UPDATE mess_inventory SET current_stock = GREATEST(current_stock - $1, 0), last_updated = NOW()
            WHERE mess_id = $2 AND ingredient_id = $3
        `, [qty, messId, ingredientId]);

        // Record transaction
        await pool.query(`
            INSERT INTO inventory_txns (source, location_id, ingredient_id, type, qty, done_by, created_at)
            VALUES ('mess', $1, $2, $3, $4, $5, NOW())
        `, [messId, ingredientId, txnType, qty, userId]);

        await pool.query('COMMIT');
        res.json({ message: `Stock ${txnType} recorded` });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Stock-out error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// ============================================================
// GET /api/inventory/shopping-list?messId=...&weekStart=...
// Auto-generate a shopping list from published menu
// Recipe: (dish portions × recipe qty_per_portion) − current stock = needed
// ============================================================
router.get('/shopping-list', async (req, res) => {
    try {
        const { messId, weekStart } = req.query;
        const orgId = req.user.org_id;

        if (!messId || !weekStart) {
            return res.status(400).json({ error: 'messId and weekStart required' });
        }

        // 1. Get the published/draft menu week
        const weekResult = await pool.query(
            'SELECT id, status FROM menu_weeks WHERE mess_id = $1 AND week_start_date = $2',
            [messId, weekStart]
        );

        if (weekResult.rows.length === 0) {
            return res.json({ weekStatus: null, items: [] });
        }

        const menuWeek = weekResult.rows[0];

        // 2. Get all menu slots and their dishes
        const slotsResult = await pool.query(
            'SELECT * FROM menu_slots WHERE menu_week_id = $1',
            [menuWeek.id]
        );

        // 3. Aggregate (dish_id → total portions needed)
        const dishPortions = {};
        for (const slot of slotsResult.rows) {
            const dishes = typeof slot.dishes === 'string' ? JSON.parse(slot.dishes) : (slot.dishes || []);
            const portions = slot.portions || 50;
            for (const dish of dishes) {
                const dishId = dish.id || dish;
                dishPortions[dishId] = (dishPortions[dishId] || 0) + portions;
            }
        }

        if (Object.keys(dishPortions).length === 0) {
            return res.json({ weekStatus: menuWeek.status, items: [] });
        }

        const dishIds = Object.keys(dishPortions);

        // 4. Get recipe ingredients for those dishes
        const recipeResult = await pool.query(`
            SELECT di.dish_id, di.ingredient_id, di.qty_per_portion, di.unit,
                   i.name AS ingredient_name, i.unit AS ingredient_unit, i.category AS ingredient_category
            FROM dish_ingredients di
            JOIN ingredients i ON di.ingredient_id = i.id
            WHERE di.dish_id = ANY($1)
        `, [dishIds]);

        // 5. Calculate needed qty per ingredient
        const ingredientNeeds = {};
        for (const row of recipeResult.rows) {
            const totalPortions = dishPortions[row.dish_id] || 0;
            const needed = parseFloat(row.qty_per_portion) * totalPortions;
            if (!ingredientNeeds[row.ingredient_id]) {
                ingredientNeeds[row.ingredient_id] = {
                    ingredient_id: row.ingredient_id,
                    name: row.ingredient_name,
                    unit: row.ingredient_unit || row.unit,
                    category: row.ingredient_category,
                    total_needed: 0,
                };
            }
            ingredientNeeds[row.ingredient_id].total_needed += needed;
        }

        // 6. Get current stock levels
        const ingredientIds = Object.keys(ingredientNeeds);
        let stockMap = {};
        if (ingredientIds.length > 0) {
            const stockResult = await pool.query(`
                SELECT ingredient_id, current_stock FROM mess_inventory
                WHERE mess_id = $1 AND ingredient_id = ANY($2)
            `, [messId, ingredientIds]);
            for (const s of stockResult.rows) {
                stockMap[s.ingredient_id] = parseFloat(s.current_stock);
            }
        }

        // 7. Build shopping list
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

        // Sort: items to buy first, then alphabetical
        items.sort((a, b) => (b.to_buy > 0 ? 1 : 0) - (a.to_buy > 0 ? 1 : 0) || a.name.localeCompare(b.name));

        res.json({ weekStatus: menuWeek.status, items });
    } catch (err) {
        console.error('Shopping list error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// ============================================================
// GET /api/inventory/transactions?messId=...
// Transaction audit log
// ============================================================
router.get('/transactions', async (req, res) => {
    try {
        const { messId, limit } = req.query;

        if (!messId) {
            return res.status(400).json({ error: 'messId required' });
        }

        const result = await pool.query(`
            SELECT t.*, i.name AS ingredient_name, i.unit AS ingredient_unit,
                   p.name AS done_by_name
            FROM inventory_txns t
            JOIN ingredients i ON t.ingredient_id = i.id
            LEFT JOIN profiles p ON t.done_by = p.id
            WHERE t.location_id = $1 AND t.source = 'mess'
            ORDER BY t.created_at DESC
            LIMIT $2
        `, [messId, parseInt(limit) || 100]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch txns error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
