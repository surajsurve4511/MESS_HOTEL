/** Restaurant ingredient catalogue and location stock, with atomic stock RPC writes. Codex, 2026-10-14. */
import { Router } from 'express';
import { z } from 'zod';
import db from '../../platform/data/supabase.js';
import { requireMessAccess } from '../../lib/authz.js';
import { requireRole } from '../../platform/security/security.js';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';

const router = Router();
const uuid = z.string().uuid();
const location = z.object({ messId: uuid }).strict();
router.use(requireRole('admin', 'manager', 'owner'));

/** Return stock only after verifying current authority at the selected location. */
router.get('/', validate({ query: location }), async (req, res) => {
    try {
        if (!await requireMessAccess(req, res, req.query.messId)) return;
        const [ingredients, inventory] = await Promise.all([
            db.from('ingredients').select('id,name,unit,category').eq('org_id', req.user.org_id).order('name'),
            db.from('mess_inventory').select('ingredient_id,current_stock,reorder_threshold,last_updated').eq('mess_id', req.query.messId),
        ]);
        if (ingredients.error || inventory.error) throw Error('INVENTORY_READ_FAILED');
        const stock = new Map((inventory.data ?? []).map(item => [item.ingredient_id, item]));
        res.json({ items: (ingredients.data ?? []).map(item => ({ ...item,
            current_stock: stock.get(item.id)?.current_stock ?? null,
            last_updated: stock.get(item.id)?.last_updated ?? null,
        })) });
    } catch (error) {
        logger.error({ err: error }, 'Restaurant inventory unavailable');
        res.status(503).json({ error: 'Inventory could not be loaded. Please retry.' });
    }
});

const ingredient = location.extend({ id: uuid, name: z.string().trim().min(1).max(100),
    unit: z.enum(['kg', 'g', 'L', 'ml', 'piece']), category: z.string().trim().min(1).max(50) });
/** Stable client ingredient IDs prevent ambiguous-response retries from creating another ingredient. */
router.post('/ingredients', validate({ body: ingredient }), async (req, res) => {
    try {
        const { messId, ...input } = req.body;
        if (!await requireMessAccess(req, res, messId)) return;
        const record = { ...input, org_id: req.user.org_id, is_central: false };
        const inserted = await db.from('ingredients').insert(record).select('id,name,unit,category').single();
        if (!inserted.error) return res.status(201).json(inserted.data);
        if (inserted.error.code !== '23505') throw Error('INGREDIENT_WRITE_FAILED');
        const prior = await db.from('ingredients').select('id,name,unit,category').eq('id', input.id).eq('org_id', req.user.org_id).maybeSingle();
        if (prior.error) throw Error('INGREDIENT_READ_FAILED');
        if (prior.data && ['name','unit','category'].every(key => prior.data[key] === input[key])) return res.json(prior.data);
        res.status(409).json({ error: 'This ingredient request already has different details.' });
    } catch (error) {
        logger.error({ err: error }, 'Restaurant ingredient creation failed');
        res.status(503).json({ error: 'Ingredient creation could not be verified. Retry the same request.' });
    }
});

const movement = location.extend({ ingredientId: uuid, requestId: uuid,
    qty: z.number().finite().positive().max(1000000).refine(value => Math.abs(value * 1000 - Math.round(value * 1000)) < 0.0000001, 'Use at most three decimal places'),
    type: z.enum(['in', 'out', 'waste']) });
/** One server-only transaction owns the stock change and its durable retry receipt. */
router.post('/movements', validate({ body: movement }), async (req, res) => {
    try {
        const { messId, ingredientId, requestId, qty, type } = req.body;
        if (!await requireMessAccess(req, res, messId)) return;
        const result = await db.rpc('restaurant_inventory_apply', { p_mess: messId, p_actor: req.user.id,
            p_ingredient: ingredientId, p_request: requestId, p_qty: qty, p_type: type });
        if (!result.error) return res.json(result.data);
        const message = result.error.message ?? '';
        if (message.includes('INVENTORY_INSUFFICIENT')) return res.status(409).json({ error: 'Not enough stock for this movement.', code: 'INVENTORY_INSUFFICIENT', outcome: 'not_recorded' });
        if (message.includes('INVENTORY_REQUEST_CONFLICT')) return res.status(409).json({ error: 'This request already has different details.' });
        if (message.includes('INVENTORY_DENIED')) return res.status(403).json({ error: 'Inventory changes are not permitted at this location.' });
        if (message.includes('INVENTORY_INGREDIENT_MISMATCH')) return res.status(404).json({ error: 'Ingredient not found in this business.' });
        if (result.error.code === 'PGRST202' || message.includes('INVENTORY_LOCATION_CLOSED')) return res.status(503).json({ error: 'Stock changes are unavailable until the inventory database setup is complete and the location is open.' });
        throw Error('INVENTORY_WRITE_UNVERIFIED');
    } catch (error) {
        logger.error({ err: error }, 'Restaurant stock movement unverified');
        res.status(503).json({ error: 'Stock change could not be verified. Retry the same request.' });
    }
});
export default router;
