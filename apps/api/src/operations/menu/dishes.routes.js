import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { logger } from '../../platform/observability/logger.js';
import { requireDishAccess } from '../../lib/authz.js';
import { arAssetFields } from '../../lib/arAssets.js';

const router = express.Router();

// Get all dishes for the organization with recipe
router.get('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;

        const { data: dishes, error } = await supabaseAdmin
            .from('dishes')
            .select('*, dish_ingredients(id, ingredient_id, qty_per_portion, unit, ingredients(name))')
            .eq('org_id', orgId)
            .order('name');

        if (error) throw error;

        // Flatten recipe format
        const result = (dishes || []).map(d => ({
            ...d,
            recipe: (d.dish_ingredients || []).map(di => ({
                id: di.id,
                ingredient_id: di.ingredient_id,
                name: di.ingredients?.name,
                qty_per_portion: di.qty_per_portion,
                unit: di.unit,
            })),
            dish_ingredients: undefined,
        }));

        res.json({ data: result, error: null });
    } catch (err) {
        logger.error({ err }, 'Fetch dishes error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const recipeItemSchema = z.object({
    ingredient_id: z.string().uuid('Invalid ingredient ID'),
    qty_per_portion: z.number().positive('Quantity must be positive'),
    unit: z.string().min(1, 'Unit is required'),
});

// Ingredient IDs are tenant-owned resources, even though recipe rows lack org_id.
const recipeSchema = z.array(recipeItemSchema).refine(
    items => new Set(items.map(item => item.ingredient_id)).size === items.length,
    { message: 'Each ingredient may appear only once in a recipe' },
);

/** Fail before any writes when a recipe references unavailable or foreign ingredients. */
async function requireRecipeIngredients(req, res, recipe) {
    if (!recipe?.length) return true;
    const ids = recipe.map(item => item.ingredient_id);
    const { data, error } = await supabaseAdmin.from('ingredients').select('id')
        .eq('org_id', req.user.org_id).in('id', ids);
    if (error || !Array.isArray(data)) {
        res.status(503).json({ error: 'Recipe ingredients could not be verified', data: null });
        return false;
    }
    const available = new Set(data.map(item => item.id));
    if (ids.some(id => !available.has(id))) {
        res.status(400).json({ error: 'Recipe contains unavailable ingredients', data: null });
        return false;
    }
    return true;
}

const createDishSchema = {
    body: z.object({
        name: z.string().min(1, 'Name is required'),
        category: z.string().min(1, 'Category is required'),
        is_veg: z.boolean().optional(),
        prep_time_mins: z.number().int().nonnegative().optional(),
        est_cost_per_portion: z.number().nonnegative().optional(),
        notes: z.string().optional(),
        image_url: z.string().url('Invalid URL format').optional().or(z.literal('')),
        ...arAssetFields,
        recipe: recipeSchema.optional(),
    }),
};

// Create a new dish
router.post('/', validate(createDishSchema), async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, category, is_veg, prep_time_mins, est_cost_per_portion, notes, image_url, recipe,
            ar_model_url, ar_ios_model_url } = req.body;

        if (!await requireRecipeIngredients(req, res, recipe)) return;

        // Insert the dish
        const { data: dish, error: dishError } = await supabaseAdmin
            .from('dishes')
            .insert({
                org_id: orgId, name, category, is_veg,
                prep_time_mins, est_cost_per_portion, notes,
                image_url: image_url || null,
                ar_model_url: ar_model_url ?? null,
                ar_ios_model_url: ar_ios_model_url ?? null,
            })
            .select()
            .single();

        if (dishError) throw dishError;

        // Insert ingredients if provided
        if (recipe && Array.isArray(recipe) && recipe.length > 0) {
            const ingredientRows = recipe.map(item => ({
                dish_id: dish.id,
                ingredient_id: item.ingredient_id,
                qty_per_portion: item.qty_per_portion,
                unit: item.unit,
            }));
            const { error: recipeError } = await supabaseAdmin.from('dish_ingredients').insert(ingredientRows);
            if (recipeError) throw recipeError;
        }

        // Fetch complete dish with recipe
        const { data: fullDish, error: readError } = await supabaseAdmin
            .from('dishes')
            .select('*, dish_ingredients(id, ingredient_id, qty_per_portion, unit, ingredients(name))')
            .eq('id', dish.id)
            .eq('org_id', orgId)
            .single();

        if (readError || !fullDish) throw readError || new Error('Created dish unavailable');

        res.status(201).json({
            data: {
                ...fullDish,
                recipe: (fullDish?.dish_ingredients || []).map(di => ({
                    id: di.id, ingredient_id: di.ingredient_id,
                    name: di.ingredients?.name, qty_per_portion: di.qty_per_portion, unit: di.unit,
                })),
                dish_ingredients: undefined,
            },
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Create dish error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const updateDishSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required').optional(),
        category: z.string().min(1, 'Category is required').optional(),
        prep_time_mins: z.number().int().nonnegative().optional(),
        est_cost_per_portion: z.number().nonnegative().optional(),
        notes: z.string().optional(),
        image_url: z.string().url('Invalid URL format').optional().or(z.literal('')),
        ...arAssetFields,
        recipe: recipeSchema.optional(),
    }),
};

// Update a dish
router.put('/:id', validate(updateDishSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;
        const { name, category, prep_time_mins, est_cost_per_portion, notes, image_url, recipe,
            ar_model_url, ar_ios_model_url } = req.body;

        // Verify dish belongs to user's org
        const { data: ownerCheck } = await supabaseAdmin
            .from('dishes')
            .select('id')
            .eq('id', id)
            .eq('org_id', orgId)
            .single();

        if (!ownerCheck) return res.status(403).json({ error: 'Access denied' });

        if (!await requireRecipeIngredients(req, res, recipe)) return;

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (category !== undefined) updateData.category = category;
        if (prep_time_mins !== undefined) updateData.prep_time_mins = prep_time_mins;
        if (est_cost_per_portion !== undefined) updateData.est_cost_per_portion = est_cost_per_portion;
        if (notes !== undefined) updateData.notes = notes;
        if (image_url !== undefined) updateData.image_url = image_url || null;
        if (ar_model_url !== undefined) updateData.ar_model_url = ar_model_url;
        if (ar_ios_model_url !== undefined) updateData.ar_ios_model_url = ar_ios_model_url;

        const { error: updateError } = await supabaseAdmin
            .from('dishes')
            .update(updateData)
            .eq('id', id)
            .eq('org_id', orgId);

        if (updateError) throw updateError;

        // Sync recipe if provided
        if (recipe && Array.isArray(recipe)) {
            const { error: recipeDeleteError } = await supabaseAdmin.from('dish_ingredients').delete().eq('dish_id', id);
            if (recipeDeleteError) throw recipeDeleteError;
            const validRecipe = recipe.filter(item => item.ingredient_id && item.qty_per_portion > 0);
            if (validRecipe.length > 0) {
                const ingredientRows = validRecipe.map(item => ({
                    dish_id: id,
                    ingredient_id: item.ingredient_id,
                    qty_per_portion: item.qty_per_portion,
                    unit: item.unit || 'kg',
                }));
                const { error: recipeError } = await supabaseAdmin.from('dish_ingredients').insert(ingredientRows);
                if (recipeError) throw recipeError;
            }
        }

        // Fetch updated dish
        const { data: fullDish, error } = await supabaseAdmin
            .from('dishes')
            .select('*, dish_ingredients(id, ingredient_id, qty_per_portion, unit, ingredients(name))')
            .eq('id', id)
            .eq('org_id', orgId)
            .single();

        if (error || !fullDish) return res.status(404).json({ error: 'Dish not found' });

        res.json({
            data: {
                ...fullDish,
                recipe: (fullDish.dish_ingredients || []).map(di => ({
                    id: di.id, ingredient_id: di.ingredient_id,
                    name: di.ingredients?.name, qty_per_portion: di.qty_per_portion, unit: di.unit,
                })),
                dish_ingredients: undefined,
            },
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Update dish error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const deleteDishSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
};

// Delete a dish
router.delete('/:id', validate(deleteDishSchema), async (req, res) => {
    try {
        const { id } = req.params;
        const orgId = req.user.org_id;

        const { data: ownerCheck } = await supabaseAdmin
            .from('dishes')
            .select('id')
            .eq('id', id)
            .eq('org_id', orgId)
            .single();

        if (!ownerCheck) return res.status(403).json({ error: 'Access denied' });

        // Let the existing FK cascade remove recipe rows in the same statement.
        // Pre-deleting them would lose the recipe if a dish dependency blocks deletion.

        const { data, error } = await supabaseAdmin
            .from('dishes')
            .delete()
            .eq('id', id)
            .eq('org_id', orgId)
            .select('id, name')
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Dish not found' });
        res.json({ data: { message: `Dish "${data.name}" deleted` }, error: null });
    } catch (err) {
        logger.error({ err }, 'Delete dish error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// ══════════════════════════════════════════
// DISH VARIANTS CRUD
// ══════════════════════════════════════════

const getDishVariantsSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
};

// GET /api/dishes/:id/variants
router.get('/:id/variants', validate(getDishVariantsSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { data, error } = await supabaseAdmin
            .from('dish_variants')
            .select('*')
            .eq('dish_id', req.params.id)
            .order('sort_order');
        if (error) throw error;
        res.json({ data: data || [], error: null });
    } catch (err) {
        logger.error({ err }, 'Fetch variants error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const createVariantSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required'),
        price: z.number().nonnegative('Price must be positive'),
        is_default: z.boolean().optional(),
        sort_order: z.number().int().optional(),
    }),
};

// POST /api/dishes/:id/variants
router.post('/:id/variants', validate(createVariantSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { name, price, is_default, sort_order } = req.body;
        const { data, error } = await supabaseAdmin
            .from('dish_variants')
            .insert({ dish_id: req.params.id, name, price, is_default: is_default || false, sort_order: sort_order || 0 })
            .select()
            .single();
        if (error) throw error;
        res.status(201).json({ data, error: null });
    } catch (err) {
        logger.error({ err }, 'Create variant error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const updateVariantSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
        vid: z.string().uuid('Invalid variant ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required').optional(),
        price: z.number().nonnegative('Price must be positive').optional(),
        is_default: z.boolean().optional(),
        sort_order: z.number().int().optional(),
    }),
};

// PUT /api/dishes/:id/variants/:vid
router.put('/:id/variants/:vid', validate(updateVariantSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { name, price, is_default, sort_order } = req.body;
        const { data, error } = await supabaseAdmin
            .from('dish_variants')
            .update({ name, price, is_default, sort_order })
            .eq('id', req.params.vid)
            .eq('dish_id', req.params.id)
            .select()
            .single();
        if (error) throw error;
        res.json({ data, error: null });
    } catch (err) {
        logger.error({ err }, 'Update variant error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const deleteVariantSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
        vid: z.string().uuid('Invalid variant ID format'),
    }),
};

// DELETE /api/dishes/:id/variants/:vid
router.delete('/:id/variants/:vid', validate(deleteVariantSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { error } = await supabaseAdmin
            .from('dish_variants')
            .delete()
            .eq('id', req.params.vid)
            .eq('dish_id', req.params.id);
        if (error) throw error;
        res.json({ data: { message: 'Variant deleted' }, error: null });
    } catch (err) {
        logger.error({ err }, 'Delete variant error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// ══════════════════════════════════════════
// MODIFIER GROUPS CRUD
// ══════════════════════════════════════════

const getModifiersSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
};

// GET /api/dishes/:id/modifiers — groups linked to this dish
router.get('/:id/modifiers', validate(getModifiersSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { data: links, error: lErr } = await supabaseAdmin
            .from('dish_modifier_groups')
            .select('group_id')
            .eq('dish_id', req.params.id);
        if (lErr) throw lErr;

        const groupIds = (links || []).map(l => l.group_id);
        if (groupIds.length === 0) return res.json([]);

        const { data: groups, error: gErr } = await supabaseAdmin
            .from('modifier_groups')
            .select('*, modifier_options(*)')
            .in('id', groupIds);
        if (gErr) throw gErr;

        res.json({
            data: (groups || []).map(g => ({
                ...g,
                options: (g.modifier_options || []).sort((a, b) => a.sort_order - b.sort_order),
                modifier_options: undefined,
            })),
            error: null
        });
    } catch (err) {
        logger.error({ err }, 'Fetch dish modifiers error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const createModifierGroupSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
    body: z.object({
        name: z.string().min(1, 'Name is required'),
        selection_type: z.enum(['single', 'multiple']).optional(),
        min_select: z.number().int().nonnegative().optional(),
        max_select: z.number().int().positive().optional(),
        is_required: z.boolean().optional(),
        options: z.array(z.object({
            name: z.string().min(1, 'Option name is required'),
            price_add: z.number().nonnegative().optional(),
            is_default: z.boolean().optional(),
        })).optional(),
    }),
};

// POST /api/dishes/:id/modifiers — create a new group AND link it to this dish
router.post('/:id/modifiers', validate(createModifierGroupSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const orgId = req.user.org_id;
        const { name, selection_type, min_select, max_select, is_required, options } = req.body;

        const { data: group, error: gErr } = await supabaseAdmin
            .from('modifier_groups')
            .insert({ org_id: orgId, name, selection_type: selection_type || 'single', min_select: min_select || 0, max_select: max_select || 1, is_required: is_required || false })
            .select()
            .single();
        if (gErr) throw gErr;

        // Link to dish
        await supabaseAdmin.from('dish_modifier_groups').insert({ dish_id: req.params.id, group_id: group.id });

        // Insert options
        if (options && Array.isArray(options) && options.length > 0) {
            const rows = options.map((o, i) => ({
                group_id: group.id, name: o.name, price_add: o.price_add || 0, is_default: o.is_default || false, sort_order: i,
            }));
            await supabaseAdmin.from('modifier_options').insert(rows);
        }

        // Return complete group
        const { data: full } = await supabaseAdmin
            .from('modifier_groups')
            .select('*, modifier_options(*)')
            .eq('id', group.id)
            .single();

        res.status(201).json({ data: { ...full, options: full?.modifier_options || [], modifier_options: undefined }, error: null });
    } catch (err) {
        logger.error({ err }, 'Create modifier group error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const linkModifierGroupSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
    }),
    body: z.object({
        group_id: z.string().uuid('Invalid group ID format'),
    }),
};

// POST /api/dishes/:id/modifiers/link — link an existing group to this dish
router.post('/:id/modifiers/link', validate(linkModifierGroupSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { group_id } = req.body;
        const { error } = await supabaseAdmin
            .from('dish_modifier_groups')
            .insert({ dish_id: req.params.id, group_id });
        if (error) throw error;
        res.json({ data: { message: 'Group linked' }, error: null });
    } catch (err) {
        logger.error({ err }, 'Link modifier group error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const unlinkModifierGroupSchema = {
    params: z.object({
        id: z.string().uuid('Invalid dish ID format'),
        gid: z.string().uuid('Invalid group ID format'),
    }),
};

// DELETE /api/dishes/:id/modifiers/:gid — unlink group from dish
router.delete('/:id/modifiers/:gid', validate(unlinkModifierGroupSchema), async (req, res) => {
    try {
        const dish = await requireDishAccess(req, res, req.params.id);
        if (!dish) return;

        const { error } = await supabaseAdmin
            .from('dish_modifier_groups')
            .delete()
            .eq('dish_id', req.params.id)
            .eq('group_id', req.params.gid);
        if (error) throw error;
        res.json({ data: { message: 'Group unlinked' }, error: null });
    } catch (err) {
        logger.error({ err }, 'Unlink modifier group error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

const createModifierOptionSchema = {
    body: z.object({
        group_id: z.string().uuid('Invalid group ID format'),
        name: z.string().min(1, 'Option name is required'),
        price_add: z.number().nonnegative().optional(),
        is_default: z.boolean().optional(),
        sort_order: z.number().int().optional(),
    }),
};

// POST /api/dishes/modifier-options — add option to a group
router.post('/modifier-options', validate(createModifierOptionSchema), async (req, res) => {
    try {
        const { group_id, name, price_add, is_default, sort_order } = req.body;

        // Verify group_id belongs to the org
        const { data: group } = await supabaseAdmin
            .from('modifier_groups')
            .select('id')
            .eq('id', group_id)
            .eq('org_id', req.user.org_id)
            .single();

        if (!group) {
            return res.status(403).json({ error: 'Access denied: Modifier group does not belong to your organization.' });
        }

        const { data, error } = await supabaseAdmin
            .from('modifier_options')
            .insert({ group_id, name, price_add: price_add || 0, is_default: is_default || false, sort_order: sort_order || 0 })
            .select()
            .single();
        if (error) throw error;
        res.status(201).json({ data, error: null });
    } catch (err) {
        logger.error({ err }, 'Create modifier option error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

// GET /api/dishes/all-modifier-groups — org-level list for linking
router.get('/all-modifier-groups', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data, error } = await supabaseAdmin
            .from('modifier_groups')
            .select('id, name, selection_type, is_required')
            .eq('org_id', orgId)
            .order('name');
        if (error) throw error;
        res.json({ data: data || [], error: null });
    } catch (err) {
        logger.error({ err }, 'Fetch all modifier groups error');
        res.status(500).json({ error: 'Server error', data: null });
    }
});

export default router;
