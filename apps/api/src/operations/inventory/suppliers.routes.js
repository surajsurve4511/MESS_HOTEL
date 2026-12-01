import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';

const router = express.Router();

// GET /api/suppliers
router.get('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data, error } = await supabaseAdmin
            .from('suppliers')
            .select('*')
            .eq('org_id', orgId)
            .order('name');

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        console.error('Fetch suppliers error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/suppliers
router.post('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, phone, type, items_supplied, payment_terms } = req.body;

        if (!name) return res.status(400).json({ error: 'Supplier name is required' });

        const { data, error } = await supabaseAdmin
            .from('suppliers')
            .insert({
                org_id: orgId, name, phone: phone || null,
                type: type || 'local', items_supplied: items_supplied || '',
                payment_terms: payment_terms || '',
            })
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (err) {
        console.error('Create supplier error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT /api/suppliers/:id
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, phone, type, items_supplied, payment_terms } = req.body;

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (phone !== undefined) updateData.phone = phone;
        if (type !== undefined) updateData.type = type;
        if (items_supplied !== undefined) updateData.items_supplied = items_supplied;
        if (payment_terms !== undefined) updateData.payment_terms = payment_terms;

        const { data, error } = await supabaseAdmin
            .from('suppliers')
            .update(updateData)
            .eq('id', id)
            .eq('org_id', req.user.org_id)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Supplier not found' });
        res.json(data);
    } catch (err) {
        console.error('Update supplier error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE /api/suppliers/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { data, error } = await supabaseAdmin
            .from('suppliers')
            .delete()
            .eq('id', id)
            .eq('org_id', req.user.org_id)
            .select('name')
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Supplier not found' });
        res.json({ message: `Supplier "${data.name}" deleted` });
    } catch (err) {
        console.error('Delete supplier error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
