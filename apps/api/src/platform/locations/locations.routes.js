/** Real location configuration and deletion protection; Codex, 2026-10-02. */
import { Router } from 'express';
import supabaseAdmin from '../data/supabase.js';
import { z } from 'zod';
import { validate } from '../security/validate.js';
import { accessibleLocations, requireLocationSetup, requireLocationOwner, locationGrants } from './locationAccess.js';
import { closureParams, getClosureChecklist } from './closureChecklist.js';
import {locationArchive} from './locationArchive.js';
import {requireRecentMfa} from '../security/recentMfa.js';
import { closingInput, beginClosing } from './locationClosing.js';

/** A failed count is unknown, never a zero-person location. */
function verifiedCount(result) {
    if (result.error || !Number.isSafeInteger(result.count) || result.count < 0) throw new Error('Location counts unavailable');
    return result.count;
}

const router = Router();
router.use(requireLocationSetup);

const locationFields = {
    name: z.string().trim().min(1).max(160),
    address: z.string().trim().max(1000).optional(),
    capacity: z.number().int().min(1).max(100000),
    timezone: z.enum(['Asia/Kolkata', 'UTC']),
};
const createSchema = { body: z.object(locationFields) };
const updateSchema = { body: z.object(locationFields).partial().extend({ is_active: z.boolean().optional() }) };

// Closing is audited and serialized; archival remains blocked independently of counts.
router.get('/:id/closure-checklist', requireLocationOwner, validate(closureParams), getClosureChecklist);
router.post('/:id/closing', requireLocationOwner, validate(closingInput), beginClosing);
router.get('/:id/closeout', requireLocationOwner, validate(closureParams), (req,res)=>locationArchive(req,res,'read'));
router.post('/:id/resolve-access', requireLocationOwner, requireRecentMfa, validate(closingInput), (req,res)=>locationArchive(req,res,'access'));
router.post('/:id/archive', requireLocationOwner, requireRecentMfa, validate(closingInput), (req,res)=>locationArchive(req,res));
router.post('/:id/restore', requireLocationOwner, requireRecentMfa, validate(closingInput), (req,res)=>locationArchive(req,res,'restore'));

// GET /api/messes
router.get('/', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data: messes, error } = await supabaseAdmin
            .from('messes')
            .select('*')
            .eq('org_id', orgId)
            .order('is_active', { ascending: false })
            .order('name');

        if (error) throw error;

        // Count subscribers and workers for each mess
        const visible = accessibleLocations(messes || [], req.locationOrganization, req.user.id, await locationGrants(req));
        const enriched = await Promise.all(
            visible.map(async (m) => {
                const [subCount, workerCount] = await Promise.all([
                    supabaseAdmin.from('subscribers').select('id', { count: 'exact', head: true }).eq('mess_id', m.id).eq('status', 'active').then(verifiedCount),
                    supabaseAdmin.from('workers').select('id', { count: 'exact', head: true }).eq('mess_id', m.id).eq('status', 'active').then(verifiedCount),
                ]);
                return { ...m, subscriber_count: subCount, worker_count: workerCount };
            })
        );

        res.json(enriched);
    } catch (err) {
        console.error('Messes list error:', err);
        res.status(500).json({ error: 'Failed to fetch messes' });
    }
});

// GET /api/messes/:id
router.get('/:id', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data, error } = await supabaseAdmin
            .from('messes')
            .select('*')
            .eq('id', req.params.id)
            .eq('org_id', orgId)
            .maybeSingle();

        if (error) return res.status(503).json({ error: 'Location could not be loaded' });
        if (!data || accessibleLocations([data], req.locationOrganization, req.user.id, await locationGrants(req)).length === 0) return res.status(404).json({ error: 'Location not found' });
        res.json(data);
    } catch (err) {
        console.error('Mess detail error:', err);
        res.status(500).json({ error: 'Failed to fetch mess' });
    }
});

// POST /api/messes
router.post('/', requireLocationOwner, validate(createSchema), async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, address, capacity, timezone } = req.body;
        const { data, error } = await supabaseAdmin
            .from('messes')
            .insert({
                org_id: orgId, name, address,
                capacity: capacity || 100,
                timezone: timezone || 'Asia/Kolkata',
            })
            .select()
            .single();

        if (error) {
            if (error.message?.includes('LOCATION_CAPACITY_EXCEEDED')) {
                return res.status(409).json({ error: 'Location limit reached for your active subscription plan. Upgrade to add more locations.', code: 'LOCATION_CAPACITY_EXCEEDED' });
            }
            throw error;
        }
        res.status(201).json(data);
    } catch (err) {
        console.error('Mess create error:', err);
        res.status(500).json({ error: 'Failed to create mess' });
    }
});

// PUT /api/messes/:id
router.put('/:id', requireLocationOwner, validate(updateSchema), async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { name, address, capacity, timezone, is_active } = req.body;

        // Verify ownership
        const { data: ownerCheck, error: ownershipError } = await supabaseAdmin
            .from('messes')
            .select('id, is_active, lifecycle_state')
            .eq('id', req.params.id)
            .eq('org_id', orgId)
            .maybeSingle();

        if (ownershipError) return res.status(503).json({ error: 'Location ownership could not be verified' });
        if (!ownerCheck) return res.status(403).json({ error: 'Access denied' });
        if (ownerCheck.lifecycle_state === 'archived') {
            return res.status(409).json({ error: 'Archived locations cannot be modified', code: 'LOCATION_ARCHIVED' });
        }

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (address !== undefined) updateData.address = address;
        if (capacity !== undefined) updateData.capacity = capacity;
        if (timezone !== undefined) updateData.timezone = timezone;
        if (is_active !== undefined) updateData.is_active = is_active;

        const { data, error } = await supabaseAdmin
            .from('messes')
            .update(updateData)
            .eq('id', req.params.id)
            .eq('org_id', orgId)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Mess not found' });
        res.json(data);
    } catch (err) {
        console.error('Mess update error:', err);
        res.status(500).json({ error: 'Failed to update mess' });
    }
});

// DELETE /api/messes/:id
router.delete('/:id', requireLocationOwner, async (req, res) => {
    try {
        const orgId = req.user.org_id;

        // Verify ownership and fetch status
        const { data: mess, error: fetchErr } = await supabaseAdmin
            .from('messes')
            .select('id, name, org_id, lifecycle_state')
            .eq('id', req.params.id)
            .eq('org_id', orgId)
            .maybeSingle();

        if (fetchErr) return res.status(503).json({ error: 'Location ownership could not be verified' });
        if (!mess) return res.status(404).json({ error: 'Location not found' });

        // Check for obligations that prohibit permanent deletion
        const [subs, invs, restOrders, posOrders, workers, rooms] = await Promise.all([
            supabaseAdmin.from('subscribers').select('id', { count: 'exact', head: true }).eq('mess_id', req.params.id),
            supabaseAdmin.from('invoices').select('id', { count: 'exact', head: true }).eq('mess_id', req.params.id),
            supabaseAdmin.from('restaurant_orders').select('id', { count: 'exact', head: true }).eq('mess_id', req.params.id),
            supabaseAdmin.from('pos_orders').select('id', { count: 'exact', head: true }).eq('mess_id', req.params.id),
            supabaseAdmin.from('workers').select('id', { count: 'exact', head: true }).eq('mess_id', req.params.id),
            supabaseAdmin.from('hotel_rooms').select('id', { count: 'exact', head: true }).eq('mess_id', req.params.id),
        ]);

        const totalObligations = (subs.count || 0) + (invs.count || 0) + (restOrders.count || 0) + (posOrders.count || 0) + (workers.count || 0) + (rooms.count || 0);

        if (totalObligations > 0) {
            const details = [];
            if (subs.count) details.push(`${subs.count} subscriber(s)`);
            if (invs.count) details.push(`${invs.count} invoice(s)`);
            if (restOrders.count) details.push(`${restOrders.count} restaurant order(s)`);
            if (posOrders.count) details.push(`${posOrders.count} POS order(s)`);
            if (workers.count) details.push(`${workers.count} worker(s)`);
            if (rooms.count) details.push(`${rooms.count} room(s)`);

            return res.status(409).json({
                error: `Cannot delete location with existing records: ${details.join(', ')}. Please mark the location as Inactive instead to preserve history.`,
                code: 'LOCATION_HAS_OBLIGATIONS',
                details,
            });
        }

        // Clean up empty setup records that may reference this mess
        await Promise.all([
            supabaseAdmin.from('user_mess_roles').delete().eq('mess_id', req.params.id),
            supabaseAdmin.from('restaurant_tables').delete().eq('mess_id', req.params.id),
        ]);

        const { error: delError } = await supabaseAdmin
            .from('messes')
            .delete()
            .eq('id', req.params.id)
            .eq('org_id', orgId);

        if (delError) throw delError;

        res.json({ message: 'Location deleted successfully', deletedId: req.params.id });
    } catch (err) {
        console.error('Mess delete error:', err);
        res.status(500).json({ error: 'Failed to delete mess' });
    }
});

export default router;
