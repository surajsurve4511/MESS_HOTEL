import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/pos
// Fetch today's POS orders for a mess
router.get('/', async (req, res) => {
    try {
        const { messId } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        const result = await pool.query(`
            SELECT 
                po.*, 
                p.name as recorded_by_name,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', poi.id,
                            'dish_id', poi.dish_id,
                            'dish_name', d.name,
                            'qty', poi.qty,
                            'unit_price', poi.unit_price,
                            'subtotal', poi.subtotal
                        )
                    ) FILTER (WHERE poi.id IS NOT NULL), 
                    '[]'
                ) as items
            FROM pos_orders po
            LEFT JOIN profiles p ON po.recorded_by = p.id
            LEFT JOIN pos_order_items poi ON po.id = poi.order_id
            LEFT JOIN dishes d ON poi.dish_id = d.id
            WHERE po.mess_id = $1 AND DATE(po.created_at) = CURRENT_DATE
            GROUP BY po.id, p.name
            ORDER BY po.created_at DESC
        `, [messId]);

        res.json(result.rows);
    } catch (err) {
        console.error('Fetch POS orders error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/pos
// Create a new POS order + Auto Inventory Deduction (The Recipe Engine in action)
router.post('/', async (req, res) => {
    try {
        const profileId = req.user.id;
        const { messId, customerName, customerPhone, paymentMethod, items } = req.body;

        if (!messId || !items || items.length === 0) {
            return res.status(400).json({ error: 'Invalid POS order request' });
        }

        await pool.query('BEGIN');

        // Calculate total amount from items to prevent forged totals
        let totalAmount = 0;
        for (const item of items) {
            totalAmount += (item.qty * item.unitPrice);
        }

        // 1. Create the Order
        const orderResult = await pool.query(`
            INSERT INTO pos_orders (mess_id, recorded_by, customer_name, customer_phone, total_amount, payment_method, status)
            VALUES ($1, $2, $3, $4, $5, $6, 'preparing')
            RETURNING id, created_at
        `, [messId, profileId, customerName || 'Walk-in', customerPhone || '', totalAmount, paymentMethod || 'cash']);
        
        const orderId = orderResult.rows[0].id;
        const createdAt = orderResult.rows[0].created_at;

        // 2. Add Order Items & Trigger Inventory Deduction Workflow
        for (const item of items) {
            const subtotal = item.qty * item.unitPrice;
            await pool.query(`
                INSERT INTO pos_order_items (order_id, dish_id, qty, unit_price, subtotal)
                VALUES ($1, $2, $3, $4, $5)
            `, [orderId, item.dishId, item.qty, item.unitPrice, subtotal]);

            // ** THE RECIPE ENGINE AUTOMATED DEDUCTION **
            // Find what ingredients this dish uses
            const recipeResult = await pool.query(`
                SELECT ingredient_id, qty_per_portion 
                FROM dish_ingredients 
                WHERE dish_id = $1
            `, [item.dishId]);

            const recipe = recipeResult.rows;

            // Deduct each ingredient from the mess's local inventory
            for (const ing of recipe) {
                const totalDeduction = ing.qty_per_portion * item.qty;
                
                if (totalDeduction > 0) {
                    // Update current stock
                    await pool.query(`
                        UPDATE mess_inventory 
                        SET current_stock = current_stock - $1,
                            last_updated = NOW()
                        WHERE mess_id = $2 AND ingredient_id = $3
                    `, [totalDeduction, messId, ing.ingredient_id]);

                    // Audit trail logging
                    await pool.query(`
                        INSERT INTO inventory_txns (source, location_id, ingredient_id, type, qty, reference_id, done_by)
                        VALUES ('mess', $1, $2, 'out', $3, $4, $5)
                    `, [messId, ing.ingredient_id, totalDeduction, orderId, profileId]);
                }
            }
        }

        await pool.query('COMMIT');
        res.status(201).json({ message: 'Order processed successfully', orderId, totalAmount, createdAt });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('POS order creation error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
