import express from 'express';
import { verifyPublicLocationProduct } from '../../platform/subscriptions/products.js';
import supabaseAdmin from '../../platform/data/supabase.js';
import { locationWriteFailure } from '../../platform/locations/locationWriteFailure.js';

const router = express.Router();

// POST /api/public/demo-login — Automated login for Guest Demo Mode
router.post('/demo-login', (_req, res) => res.status(410).json({ error: 'Demo login removed. Create your own Supabase account.' }));

// GET /api/public/menu/:messId — Public QR menu (no auth)
router.get('/menu/:messId', async (req, res) => {
    try {
        const { messId } = req.params;

        const { data: mess } = await supabaseAdmin
            .from('messes')
            .select('org_id, name, address')
            .eq('id', messId)
            .single();

        if (!mess) return res.status(404).json({ error: 'Mess not found' });

        const { data: dishes } = await supabaseAdmin
            .from('dishes')
            .select('id, name, category, est_cost_per_portion, image_url, is_veg, prep_time_mins, notes, ar_model_url, ar_ios_model_url')
            .eq('org_id', mess.org_id)
            .order('category')
            .order('name');

        res.json({
            messInfo: mess,
            dishes: (dishes || []).map(d => ({ ...d, price: d.est_cost_per_portion })),
        });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('Fetch public menu error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/public/order — Customer QR order (no auth)
router.post('/order', async (req, res) => {
    try {
        const { messId, customerName, customerPhone, tableNumber, items } = req.body;

        if (!messId || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'Invalid order request' });
        }
        if (items.length > 20) {
            return res.status(400).json({ error: 'Maximum 20 items per order' });
        }

        const { data: mess, error: messError } = await supabaseAdmin
            .from('messes')
            .select('org_id')
            .eq('id', messId)
            .single();
        if (messError || !mess) return res.status(404).json({ error: 'Mess not found' });

        const now = new Date().toISOString();
        if (!await verifyPublicLocationProduct(messId, 'restaurant')) return res.status(402).json({ error: 'Restaurant ordering is unavailable', code: 'PRODUCT_INACTIVE' });

        // Verify dish prices from DB
        let totalAmount = 0;
        const verifiedItems = [];
        for (const item of items) {
            if (!item?.dishId || !Number.isInteger(item.qty) || item.qty <= 0 || item.qty > 50) {
                return res.status(400).json({ error: 'Invalid item: qty must be 1-50' });
            }

            const { data: dish } = await supabaseAdmin
                .from('dishes')
                .select('id, name, est_cost_per_portion')
                .eq('id', item.dishId)
                .eq('org_id', mess.org_id)
                .single();

            if (!dish) return res.status(400).json({ error: 'Dish not found' });

            const verifiedPrice = Number(dish.est_cost_per_portion ?? 0);
            if (!Number.isFinite(verifiedPrice) || verifiedPrice < 0) {
                return res.status(400).json({ error: 'Dish price is unavailable' });
            }
            const subtotal = item.qty * verifiedPrice;
            totalAmount += subtotal;
            verifiedItems.push({ dishId: item.dishId, qty: item.qty, price: verifiedPrice, subtotal });
        }

        const orderName = tableNumber ? `${customerName} (Table ${tableNumber})` : customerName;

        const { data: order, error: orderError } = await supabaseAdmin
            .from('pos_orders')
            .insert({
                mess_id: messId,
                customer_name: orderName || 'QR Guest',
                customer_phone: customerPhone || '',
                total_amount: totalAmount,
                payment_method: 'pending',
                status: 'preparing',
            })
            .select('id, created_at')
            .single();

        if (orderError) throw orderError;

        // Insert items + auto-deduction
        for (const item of verifiedItems) {
            const { error: itemError } = await supabaseAdmin.from('pos_order_items').insert({
                order_id: order.id, dish_id: item.dishId,
                qty: item.qty, unit_price: item.price, subtotal: item.subtotal,
            });
            if (itemError) throw itemError;

            const { data: recipe } = await supabaseAdmin
                .from('dish_ingredients')
                .select('ingredient_id, qty_per_portion')
                .eq('dish_id', item.dishId);

            for (const ing of (recipe || [])) {
                const totalDeduction = ing.qty_per_portion * item.qty;
                if (totalDeduction > 0) {
                    const { data: invRecord } = await supabaseAdmin
                        .from('mess_inventory')
                        .select('id, current_stock')
                        .eq('mess_id', messId)
                        .eq('ingredient_id', ing.ingredient_id)
                        .single();

                    if (invRecord) {
                        const newStock = Math.max(parseFloat(invRecord.current_stock) - totalDeduction, 0);
                        await supabaseAdmin.from('mess_inventory')
                            .update({ current_stock: newStock, last_updated: now })
                            .eq('id', invRecord.id);
                    }

                    await supabaseAdmin.from('inventory_txns').insert({
                        source: 'mess', location_id: messId,
                        ingredient_id: ing.ingredient_id,
                        type: 'out', qty: totalDeduction, reference_id: order.id,
                    });
                }
            }
        }

        res.status(201).json({ message: 'Order sent to kitchen successfully', orderId: order.id, totalAmount });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        console.error('QR order creation error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
