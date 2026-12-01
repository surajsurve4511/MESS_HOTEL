/** Owner-only closure discovery; never grants archival permission. Codex, 2026-10-02. */
import { z } from 'zod';
import supabaseAdmin from '../data/supabase.js';
import { logger } from '../observability/logger.js';
import { closureChecklistSchema } from '@hospitalityos/contracts/locations';

export const closureParams = { params: z.object({ id: z.string().uuid() }) };

/** Load a point-in-time checklist through a schema-scoped RPC; missing checks fail closed. */
export async function getClosureChecklist(req, res) {
    try {
        const { data, error } = await supabaseAdmin.rpc('location_closure_checklist', {
            p_org: req.user.org_id, p_actor: req.user.id, p_mess: req.params.id,
        });
        const parsed = closureChecklistSchema.safeParse(data);
        if (!error && parsed.success && parsed.data.locationId === req.params.id) return res.json(parsed.data);
        const code = ['OWNER_REQUIRED', 'LOCATION_NOT_FOUND'].find(code => error?.message === code);
        if (code) return res.status(code === 'OWNER_REQUIRED' ? 403 : 404).json({ error: code === 'OWNER_REQUIRED' ? 'Owner access required' : 'Location not found', code });
        logger.warn({ event: 'LOCATION_CHECKLIST_UNAVAILABLE', code: error?.code ?? 'INVALID_RESPONSE' }, 'Closure checklist unavailable');
        return res.status(503).json({ error: 'The full location checklist could not be loaded. No status was changed.', code: 'CHECKLIST_UNAVAILABLE' });
    } catch {
        return res.status(503).json({ error: 'Location checklist unavailable. No status was changed.', code: 'CHECKLIST_UNAVAILABLE' });
    }
}
