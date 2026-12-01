import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';
import { requireMessAccess } from '../../lib/authz.js';
import { locationWriteFailure } from '../../platform/locations/locationWriteFailure.js';

const router = express.Router();

const getPosSchema = {
    query: z.object({
        messId: z.string().uuid('Invalid messId format'),
    }),
};

// GET /api/pos — Fetch today's POS orders for a mess
router.get('/', validate(getPosSchema), async (req, res) => {
    try {
        const { messId } = req.query;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const today = new Date().toISOString().split('T')[0];

        const { data: orders, error } = await supabaseAdmin
            .from('pos_orders')
            .select('*, profiles!recorded_by(name), pos_order_items(id, dish_id, qty, unit_price, subtotal, dishes(name))')
            .eq('mess_id', messId)
            .gte('created_at', today)
            .order('created_at', { ascending: false });

        if (error) throw error;

        const result = (orders || []).map(o => ({
            ...o,
            recorded_by_name: o.profiles?.name || null,
            items: (o.pos_order_items || []).map(i => ({
                id: i.id, dish_id: i.dish_id, dish_name: i.dishes?.name,
                qty: i.qty, unit_price: i.unit_price, subtotal: i.subtotal,
            })),
            profiles: undefined, pos_order_items: undefined,
        }));

        res.json({ data: result, error: null });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'Fetch POS orders error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const createPosSchema = {
    body: z.object({
        messId: z.string().uuid('Invalid messId format'),
        customerName: z.string().optional().nullable(),
        customerPhone: z.string().optional().nullable(),
        paymentMethod: z.enum(['cash', 'card', 'upi', 'bank_transfer']).optional().nullable(),
        items: z.array(z.object({
            dishId: z.string().uuid('Invalid dishId format'),
            qty: z.number().int().min(1).max(500),
            unitPrice: z.number().positive().optional(),
        })).min(1, 'Order must contain at least one item'),
    }),
};

// POST /api/pos — Create POS order + auto inventory deduction
router.post('/', validate(createPosSchema), async (req, res) => {
    try {
        const profileId = req.user.id;
        const { messId, customerName, customerPhone, paymentMethod, items } = req.body;

        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const now = new Date().toISOString();

        // Verify dish prices from DB
        let totalAmount = 0;
        const verifiedItems = [];
        for (const item of items) {
            const { data: dish } = await supabaseAdmin
                .from('dishes')
                .select('id, name, est_cost_per_portion')
                .eq('id', item.dishId)
                .eq('org_id', req.user.org_id)
                .single();

            if (!dish) return res.status(400).json({ error: `Dish not found or access denied: ${item.dishId}`, data: null });

            const verifiedPrice = parseFloat(dish.est_cost_per_portion) || 0;
            const unitPrice = item.unitPrice && parseFloat(item.unitPrice) >= verifiedPrice
                ? parseFloat(item.unitPrice) : verifiedPrice;
            const subtotal = item.qty * unitPrice;
            totalAmount += subtotal;
            verifiedItems.push({ ...item, unitPrice, subtotal, dishName: dish.name });
        }

        // Create order
        const { data: order, error: orderError } = await supabaseAdmin
            .from('pos_orders')
            .insert({
                mess_id: messId, recorded_by: profileId,
                customer_name: customerName || 'Walk-in',
                customer_phone: customerPhone || '',
                total_amount: totalAmount,
                payment_method: paymentMethod || 'cash',
                status: 'preparing',
            })
            .select('id, created_at')
            .single();

        if (orderError) throw orderError;

        // Add items & deduct inventory
        for (const item of verifiedItems) {
            const { error: itemError } = await supabaseAdmin.from('pos_order_items').insert({
                order_id: order.id, dish_id: item.dishId,
                qty: item.qty, unit_price: item.unitPrice, subtotal: item.subtotal,
            });
            if (itemError) throw itemError;

            // Recipe Engine: auto-deduct ingredients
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
                        type: 'out', qty: totalDeduction,
                        reference_id: order.id, done_by: profileId,
                    });
                }
            }
        }

        logger.info({ orderId: order.id, totalAmount }, 'POS order processed');
        res.status(201).json({ data: { message: 'Order processed successfully', orderId: order.id, totalAmount, createdAt: order.created_at }, error: null });
    } catch (err) {
        if (locationWriteFailure(err, res)) return;
        logger.error({ err }, 'POS order creation error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

export default router;
