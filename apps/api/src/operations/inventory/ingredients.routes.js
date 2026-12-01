import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { requireProductOwner } from '../../platform/subscriptions/products.js';

const router = express.Router();

// Get all ingredients for the organization
router.get('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data, error } = await supabaseAdmin
            .from('ingredients')
            .select('*')
            .eq('org_id', orgId)
            .order('name');

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        console.error('Fetch ingredients error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Create a new ingredient
router.post('/', requireProductOwner, async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, unit, category, is_central } = req.body;

        const { data, error } = await supabaseAdmin
            .from('ingredients')
            .insert({ org_id: orgId, name, unit, category, is_central })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        console.error('Create ingredient error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update an ingredient
router.put('/:id', requireProductOwner, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, unit, category, is_central } = req.body;

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (unit !== undefined) return res.status(409).json({ error: 'Create a new ingredient to change its stock unit; recorded stock units cannot be changed.' });
        if (category !== undefined) updateData.category = category;
        if (is_central !== undefined) updateData.is_central = is_central;

        const { data, error } = await supabaseAdmin
            .from('ingredients')
            .update(updateData)
            .eq('id', id)
            .eq('org_id', req.user.org_id)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Ingredient not found' });
        res.json(data);
    } catch (err) {
        console.error('Update ingredient error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete an ingredient
router.delete('/:id', requireProductOwner, async (req, res) => {
    try {
        const { id } = req.params;

        const { data, error } = await supabaseAdmin
            .from('ingredients')
            .delete()
            .eq('id', id)
            .eq('org_id', req.user.org_id)
            .select('name')
            .single();

        if (error?.code === '23503') return res.status(409).json({ error: 'Ingredient is used by recipes or stock history and cannot be deleted.' });
        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Ingredient not found' });
        res.json({ message: `Ingredient "${data.name}" deleted` });
    } catch (err) {
        console.error('Delete ingredient error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
