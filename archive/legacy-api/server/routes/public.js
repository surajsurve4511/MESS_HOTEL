import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/public/menu/:messId
// Fetch dishes for the public QR menu (No auth required)
router.get('/menu/:messId', async (req, res) => {
    try {
        const { messId } = req.params;

        // Verify mess exists and get its org_id
        const messResult = await pool.query('SELECT org_id, name, address FROM messes WHERE id = $1', [messId]);
        if (messResult.rows.length === 0) {
            return res.status(404).json({ error: 'Mess not found' });
        }
        
        const mess = messResult.rows[0];

        // Fetch dishes for this org
        const dishesResult = await pool.query(`
            SELECT id, name, category, est_cost_per_portion as price, image_url, is_veg, prep_time_mins, notes
            FROM dishes
            WHERE org_id = $1
            ORDER BY category, name ASC
        `, [mess.org_id]);

        res.json({
            messInfo: mess,
            dishes: dishesResult.rows
        });
    } catch (err) {
        console.error('Fetch public menu error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/public/order
// Customers submit their cart from the QR menu
router.post('/order', async (req, res) => {
    try {
        const { messId, customerName, customerPhone, tableNumber, items } = req.body;

        if (!messId || !items || items.length === 0) {
            return res.status(400).json({ error: 'Invalid order request' });
        }

        await pool.query('BEGIN');

        let totalAmount = 0;
        for (const item of items) {
            totalAmount += (item.qty * item.price);
        }

        const orderName = tableNumber ? `${customerName} (Table ${tableNumber})` : customerName;

        // Insert into POS orders, but status = 'preparing', payment_method = 'pending'
        const orderResult = await pool.query(`
            INSERT INTO pos_orders (mess_id, customer_name, customer_phone, total_amount, payment_method, status)
            VALUES ($1, $2, $3, $4, 'pending', 'preparing')
            RETURNING id, created_at
        `, [messId, orderName || 'QR Guest', customerPhone || '', totalAmount]);
        
        const orderId = orderResult.rows[0].id;

        // Insert items and trigger auto-deduction Recipe Engine
        for (const item of items) {
            const subtotal = item.qty * item.price;
            await pool.query(`
                INSERT INTO pos_order_items (order_id, dish_id, qty, unit_price, subtotal)
                VALUES ($1, $2, $3, $4, $5)
            `, [orderId, item.dishId, item.qty, item.price, subtotal]);

            // Deduction
            const recipeResult = await pool.query(`
                SELECT ingredient_id, qty_per_portion 
                FROM dish_ingredients 
                WHERE dish_id = $1
            `, [item.dishId]);

            const recipe = recipeResult.rows;

            for (const ing of recipe) {
                const totalDeduction = ing.qty_per_portion * item.qty;
                if (totalDeduction > 0) {
                    await pool.query(`
                        UPDATE mess_inventory 
                        SET current_stock = current_stock - $1, last_updated = NOW()
                        WHERE mess_id = $2 AND ingredient_id = $3
                    `, [totalDeduction, messId, ing.ingredient_id]);

                    await pool.query(`
                        INSERT INTO inventory_txns (source, location_id, ingredient_id, type, qty, reference_id)
                        VALUES ('mess', $1, $2, 'out', $3, $4)
                    `, [messId, ing.ingredient_id, totalDeduction, orderId]);
                }
            }
        }

        await pool.query('COMMIT');
        res.status(201).json({ message: 'Order sent to kitchen successfully', orderId, totalAmount });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('QR order creation error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
